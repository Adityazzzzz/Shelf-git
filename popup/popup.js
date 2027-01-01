/* global chrome, ShelfGitCore */
(function () {
  'use strict';

  let state = {
    settings: {},
    annotations: {},
    deployHealth: {},
    hasBackup: false,
    cached: null
  };

  function sendMessage(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(resp || { ok: false, error: 'No response' });
      });
    });
  }

  function showToast(text, isError = false) {
    const toast = document.getElementById('toast');
    toast.textContent = text;
    toast.className = `toast ${isError ? 'is-error' : ''}`;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.classList.add('is-hidden');
    }, 3200);
  }

  function switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('is-active', panel.id === `tab-${tabId}`);
    });
  }

  async function detectActiveTabUsername() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.url) return '';
      const url = new URL(tab.url);
      if (url.hostname !== 'github.com') return '';
      const parts = url.pathname.split('/').filter(Boolean);
      const reserved = new Set([
        'settings', 'explore', 'marketplace', 'notifications', 'pulls',
        'issues', 'codespaces', 'sponsors', 'topics', 'trending', 'search', 'orgs'
      ]);
      if (parts.length >= 1 && !reserved.has(parts[0].toLowerCase())) {
        return parts[0];
      }
    } catch {
      return '';
    }
    return '';
  }

  async function notifyActiveGitHubTab(forceRefresh = false) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id && tab.url && tab.url.startsWith('https://github.com/')) {
        chrome.tabs.sendMessage(tab.id, {
          type: 'REPOLENS_REFRESH_FROM_POPUP',
          forceRefresh
        });
      }
    } catch {
      // Ignore
    }
  }

  async function openGitHubReposTab() {
    const u =
      state.settings.username ||
      document.getElementById('qcUsernameInput').value ||
      (await detectActiveTabUsername());
    const targetUrl = u
      ? `https://github.com/${encodeURIComponent(u)}?tab=repositories`
      : 'https://github.com/';
    chrome.tabs.create({ url: targetUrl });
  }

  async function loadPopupState() {
    const resp = await sendMessage({ type: 'GET_POPUP_STATE' });
    if (!resp.ok) {
      showToast(resp.error || 'Failed to load state', true);
      return;
    }
    state = resp;

    if (!state.settings.username) {
      const detected = await detectActiveTabUsername();
      if (detected) {
        document.getElementById('qcUsernameInput').value = detected;
        document.getElementById('settingsUsername').value = detected;
      }
    } else {
      document.getElementById('settingsUsername').value = state.settings.username;
    }

    document.getElementById('settingsToken').value = state.settings.token || '';
    document.getElementById('settingsHideNoise').checked = Boolean(
      state.settings.hideNoiseByDefault
    );
    document.getElementById('settingsAutoCheck').checked =
      state.settings.autoCheckDeploys !== false;

    renderDashboard();
  }

  async function syncUser(username, forceRefresh = true) {
    const clean = (username || '').trim();
    if (!clean) {
      showToast('Enter a GitHub username first.', true);
      return;
    }

    const syncIcon = document.getElementById('syncIcon');
    syncIcon.classList.add('spin');

    await sendMessage({ type: 'SAVE_SETTINGS', settings: { username: clean } });
    const resp = await sendMessage({
      type: 'GET_REPOS',
      username: clean,
      forceRefresh
    });

    syncIcon.classList.remove('spin');

    if (!resp.ok) {
      showToast(resp.error || 'Sync failed', true);
      return;
    }

    state.cached = resp.data;
    state.annotations = resp.annotations || {};
    state.deployHealth = resp.deployHealth || {};
    state.hasBackup = Boolean(resp.hasBackup);
    state.settings.username = clean;
    state.settings.hasToken = Boolean(resp.settings && resp.settings.hasToken);
    document.getElementById('settingsUsername').value = clean;

    renderDashboard();
    showToast(`Synced ${resp.data.repos.length} repos for @${clean}`);
    notifyActiveGitHubTab(true);
  }

  function renderDashboard() {
    const repos = (state.cached && state.cached.repos) || [];
    const hasRepos = repos.length > 0;

    document
      .getElementById('quickConnect')
      .classList.toggle('is-hidden', Boolean(state.settings.username && hasRepos));

    const subtitle = document.getElementById('userSubtitle');
    if (state.settings.username && hasRepos) {
      const modeTag = state.settings.hasToken ? 'Token active' : 'Public mode';
      subtitle.textContent = `@${state.settings.username} · ${modeTag}`;
    } else if (state.settings.username) {
      subtitle.textContent = `@${state.settings.username} · Ready`;
    } else {
      subtitle.textContent = 'Not connected';
    }

    const summary = ShelfGitCore.computeSummary(
      repos,
      state.annotations,
      state.deployHealth
    );

    const taggedCount = hasRepos ? summary.taggedReposCount : 0;
    const customTagsCount = Array.isArray(state.settings.customTags)
      ? state.settings.customTags.length
      : summary.collections.length;
    document.getElementById('statTotal').textContent = hasRepos ? String(summary.total) : '—';
    document.getElementById('statTagged').textContent = hasRepos
      ? `${taggedCount}/${summary.total}`
      : '—';
    document.getElementById('statLive').textContent = hasRepos
      ? `${summary.liveCount}/${summary.deployedCount}`
      : '—';
    document.getElementById('statForks').textContent = hasRepos
      ? String(summary.untouchedForksCount)
      : '—';

    if (state.cached && state.cached.mode) {
      document.getElementById('statMode').textContent =
        state.cached.mode === 'graphql-viewer' || state.cached.mode === 'rest-viewer'
          ? 'Public + Private'
          : 'Public only';
    }

    document.getElementById('statImportantSub').textContent = `${customTagsCount} tags created`;
    document.getElementById('statDeploySub').textContent =
      summary.wentDownCount > 0
        ? `${summary.wentDownCount} went down`
        : `${summary.deadDeployCount} down`;

    document
      .getElementById('restoreBackupBtn')
      .classList.toggle('is-hidden', !state.hasBackup);

    const deepCount = repos.filter((r) => ShelfGitCore.computeWorkLevel(r) >= 3).length;
    document.getElementById('deepBuildLabel').textContent = hasRepos
      ? `${deepCount} deep builds`
      : 'Work intensity';

    const yearBars = document.getElementById('yearBars');
    yearBars.textContent = '';
    if (summary.years.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-note';
      empty.textContent = 'Sync a GitHub account to view timeline.';
      yearBars.appendChild(empty);
    } else {
      const maxCount = Math.max(...summary.years.map((y) => y.count), 1);
      for (const item of summary.years.slice(0, 4)) {
        const row = document.createElement('button');
        row.className = 'year-row';
        row.type = 'button';

        const fill = document.createElement('div');
        fill.className = 'year-fill';
        fill.style.width = `${Math.max(10, Math.round((item.count / maxCount) * 100))}%`;

        const lbl = document.createElement('span');
        lbl.className = 'year-label';
        lbl.textContent = item.year;

        const cnt = document.createElement('span');
        cnt.className = 'year-count';
        cnt.textContent = `${item.count} repos`;

        row.appendChild(fill);
        row.appendChild(lbl);
        row.appendChild(cnt);
        row.addEventListener('click', openGitHubReposTab);
        yearBars.appendChild(row);
      }
    }
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('qcSyncBtn').addEventListener('click', () => {
    syncUser(document.getElementById('qcUsernameInput').value, true);
  });

  document.getElementById('syncBtn').addEventListener('click', () => {
    syncUser(
      state.settings.username || document.getElementById('qcUsernameInput').value,
      true
    );
  });

  document.getElementById('openGhBtn').addEventListener('click', openGitHubReposTab);
  document.getElementById('openReposBtn').addEventListener('click', openGitHubReposTab);

  document.getElementById('verifyDeploysBtn').addEventListener('click', async () => {
    const repos = (state.cached && state.cached.repos) || [];
    const urls = repos.map((r) => r.deployUrl).filter(Boolean);
    if (urls.length === 0) {
      showToast('No deployment URLs cached yet.', true);
      return;
    }
    const btn = document.getElementById('verifyDeploysBtn');
    btn.disabled = true;
    btn.textContent = 'Checking...';
    const resp = await sendMessage({ type: 'CHECK_DEPLOY_URLS', urls, force: true });
    btn.disabled = false;
    btn.textContent = 'Verify Deploys';
    if (resp.ok && resp.deployHealth) {
      state.deployHealth = resp.deployHealth;
      renderDashboard();
      showToast(`Checked ${urls.length} deployment URLs.`);
      notifyActiveGitHubTab(false);
    }
  });

  document.getElementById('toggleTokenVis').addEventListener('click', (e) => {
    const input = document.getElementById('settingsToken');
    const isPwd = input.type === 'password';
    input.type = isPwd ? 'text' : 'password';
    e.target.textContent = isPwd ? 'Hide' : 'Show';
  });

  document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
    const username = document.getElementById('settingsUsername').value.trim();
    const token = document.getElementById('settingsToken').value.trim();
    const hideNoiseByDefault = document.getElementById('settingsHideNoise').checked;
    const autoCheckDeploys = document.getElementById('settingsAutoCheck').checked;

    await sendMessage({
      type: 'SAVE_SETTINGS',
      settings: { username, token, hideNoiseByDefault, autoCheckDeploys }
    });

    state.settings.hasToken = Boolean(token);
    if (username) {
      await syncUser(username, true);
    } else {
      showToast('Settings saved.');
    }
  });

  document.getElementById('exportBtn').addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'shelf-git',
      customTags: state.settings.customTags || [],
      tagColors: state.settings.tagColors || {},
      annotations: state.annotations || {}
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shelf-git-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('importBtn').addEventListener('click', () => {
    document.getElementById('importFileInput').click();
  });

  document.getElementById('importFileInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const annotationsPayload =
        parsed && parsed.annotations && typeof parsed.annotations === 'object'
          ? parsed.annotations
          : parsed;
      const resp = await sendMessage({
        type: 'IMPORT_ANNOTATIONS',
        annotations: annotationsPayload
      });
      if (Array.isArray(parsed.customTags)) {
        const tagPatch = { customTags: parsed.customTags };
        if (parsed.tagColors && typeof parsed.tagColors === 'object') {
          tagPatch.tagColors = parsed.tagColors;
          state.settings.tagColors = parsed.tagColors;
        }
        await sendMessage({
          type: 'SAVE_SETTINGS',
          settings: tagPatch
        });
        state.settings.customTags = parsed.customTags;
      }
      if (resp.ok) {
        state.annotations = resp.annotations;
        renderDashboard();
        showToast('Backup restored.');
        notifyActiveGitHubTab(false);
      }
    } catch {
      showToast('Invalid JSON backup file.', true);
    }
  });

  document.getElementById('restoreBackupBtn').addEventListener('click', async () => {
    const resp = await sendMessage({ type: 'RESTORE_LAST_BACKUP' });
    if (resp.ok) {
      state.annotations = resp.annotations || {};
      state.settings.customTags = resp.customTags || [];
      state.settings.tagColors = resp.tagColors || {};
      renderDashboard();
      showToast('Snapshot restored.');
      notifyActiveGitHubTab(false);
    } else {
      showToast(resp.error || 'No snapshot available.', true);
    }
  });

  document.getElementById('clearCacheBtn').addEventListener('click', async () => {
    await sendMessage({ type: 'CLEAR_CACHE' });
    state.cached = null;
    renderDashboard();
    showToast('Cache cleared.');
  });

  let confirmingPopupReset = false;
  document.getElementById('resetTagsBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!confirmingPopupReset) {
      confirmingPopupReset = true;
      btn.textContent = 'Confirm?';
      setTimeout(() => {
        confirmingPopupReset = false;
        btn.textContent = 'Reset Tags';
      }, 3500);
      return;
    }
    confirmingPopupReset = false;
    btn.textContent = 'Reset Tags';
    const resp = await sendMessage({ type: 'RESET_ALL_ANNOTATIONS' });
    if (resp.ok) {
      state.annotations = {};
      state.settings.customTags = resp.customTags || [];
      state.settings.tagColors = resp.tagColors || {};
      state.hasBackup = Boolean(resp.hasBackup);
      renderDashboard();
      showToast('Tags reset (snapshot saved).');
      notifyActiveGitHubTab(false);
    }
  });

  loadPopupState();
})();
