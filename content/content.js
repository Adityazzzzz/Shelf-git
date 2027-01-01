/* global chrome, ShelfGitCore */
(function () {
  'use strict';

  const ROOT_ID = 'repolens-injected-root';
  let currentUsername = null;
  let allRepos = [];
  let annotations = {};
  let deployHealth = {};
  let settings = {};
  let hasBackup = false;
  let rateLimit = null;
  let fetchMode = 'rest';
  let loading = false;
  let errorMsg = '';

  let unifiedMode = true;

  let activeToolTab = null; // null | 'portfolio' | 'health' | 'cleanup'
  let portfolioFormat = 'readme';
  let portfolioTag = 'all';
  let copiedFeedback = false;

  let cleanupSelected = new Set();
  let confirmingCleanupArchive = false;

  let gemOffset = 0;
  let gemDismissed = false;
  let editingNoteRepo = null;
  let editingNoteDraft = null;
  let editingCollectionsRepo = null;
  let confirmingArchiveRepo = null;
  let confirmingResetAll = false;
  let moreMenuOpen = false;
  let creatingTag = false;
  let creatingTagColorId = null;
  let draggingTagName = null;
  let graphCollapsed = false;
  let currentPage = 1;
  let pageSize = 15;
  let lastFilterSignature = '';

  const uiState = {
    filter: 'all',
    year: 'all',
    language: 'all',
    status: 'all',
    collection: 'all',
    query: '',
    hideNoise: false,
    sort: 'signal'
  };

  const LANG_COLORS = {
    TypeScript: '#3178c6',
    JavaScript: '#f1e05a',
    Python: '#3572A5',
    Go: '#00ADD8',
    Rust: '#dea584',
    Java: '#b07219',
    Kotlin: '#A97BFF',
    HTML: '#e34c26',
    CSS: '#563d7c',
    Dart: '#00B4AB',
    Swift: '#F05138',
    Ruby: '#701516',
    PHP: '#4F5D95',
    C: '#555555',
    'C++': '#f34b7d'
  };

  const TAG_PALETTE = [
    { id: 'blue', label: 'Blue', hex: '#388bfd', rgb: '56, 139, 253' },
    { id: 'emerald', label: 'Emerald', hex: '#3fb950', rgb: '63, 185, 80' },
    { id: 'amber', label: 'Amber', hex: '#e3b341', rgb: '227, 179, 65' },
    { id: 'purple', label: 'Purple', hex: '#a371f7', rgb: '163, 113, 247' },
    { id: 'rose', label: 'Rose', hex: '#f778ba', rgb: '247, 120, 186' },
    { id: 'cyan', label: 'Cyan', hex: '#39c5cf', rgb: '57, 197, 207' },
    { id: 'orange', label: 'Orange', hex: '#f0883e', rgb: '240, 136, 62' },
    { id: 'coral', label: 'Coral', hex: '#f85149', rgb: '248, 81, 73' }
  ];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function svgIcon(pathD, size = 14) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const paths = Array.isArray(pathD) ? pathD : [pathD];
    for (const d of paths) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  const ICONS = {
    lens: ['M4 6h16', 'M4 12h16', 'M4 18h10', 'M18 15l3 3-3 3'],
    search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.35-4.35'],
    refresh: ['M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5', 'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16', 'M16 16h5v5'],
    external: ['M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6', 'M15 3h6v6', 'M10 14L21 3'],
    note: ['M12 20h9', 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z'],
    archive: ['M21 8v13H3V8', 'M1 3h22v5H1z', 'M10 12h4'],
    gitCommit: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 3v5', 'M12 16v5'],
    star: ['M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z'],
    radar: ['M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0'],
    chevronDown: ['M6 9l6 6 6-6'],
    plus: ['M12 5v14', 'M5 12h14'],
    info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 16v-4', 'M12 8h.01'],
    layers: ['M12 2L2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
    tag: ['M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z', 'M7 7h.01'],
    more: ['M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', 'M19 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', 'M5 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0']
  };

  function detectGitHubTheme() {
    const html = document.documentElement;
    const mode = html.getAttribute('data-color-mode') || 'auto';
    if (mode === 'light') return 'light';
    if (mode === 'dark') return 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark';
  }

  function detectRepoTabContext() {
    const url = new URL(window.location.href);
    const parts = url.pathname.split('/').filter(Boolean);
    const reserved = new Set([
      'settings', 'explore', 'marketplace', 'notifications', 'pulls',
      'issues', 'codespaces', 'sponsors', 'topics', 'trending', 'collections',
      'events', 'search', 'login', 'signup', 'organizations', 'new', 'orgs', 'apps'
    ]);
    if (parts.length === 1 && !reserved.has(parts[0].toLowerCase())) {
      if (url.searchParams.get('tab') === 'repositories') {
        return parts[0];
      }
    }
    return null;
  }

  function getSignedInUser() {
    const meta = document.querySelector('meta[name="user-login"]');
    return meta ? (meta.getAttribute('content') || '').trim() : '';
  }

  function findNativeElements() {
    const listContainer =
      document.querySelector('#user-repositories-list') ||
      document.querySelector('turbo-frame#user-repositories-frame') ||
      null;

    const filterInput = document.querySelector('#your-repos-filter');
    const filterBar = filterInput
      ? filterInput.closest('.border-bottom') || filterInput.closest('form')?.parentElement
      : null;

    return { listContainer, filterBar };
  }

  function formatRelativeDate(iso) {
    if (!iso) return '';
    const days = Math.floor((Date.now() - Date.parse(iso)) / (1000 * 60 * 60 * 24));
    if (days <= 0) return 'today';
    if (days === 1) return '1d ago';
    if (days < 30) return `${days}d ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months}mo ago`;
    const years = Math.floor(months / 12);
    return `${years}y ago`;
  }

  function extractHostLabel(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return 'Live URL';
    }
  }

  let observer = null;

  function isContextValid() {
    try {
      return typeof chrome !== 'undefined' && Boolean(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  function sendMessage(msg) {
    return new Promise((resolve) => {
      if (!isContextValid()) {
        if (observer) observer.disconnect();
        resolve({
          ok: false,
          invalidated: true,
          error: 'shelf-git was reloaded. Refresh this GitHub tab to reconnect.'
        });
        return;
      }
      try {
        chrome.runtime.sendMessage(msg, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(resp || { ok: false, error: 'Empty response' });
        });
      } catch (err) {
        if (observer) observer.disconnect();
        resolve({
          ok: false,
          invalidated: true,
          error:
            err && /context invalidated/i.test(err.message || '')
              ? 'shelf-git was reloaded. Refresh this GitHub tab to reconnect.'
              : String((err && err.message) || err)
        });
      }
    });
  }

  async function loadUserData(username, forceRefresh = false) {
    loading = true;
    errorMsg = '';
    render();

    const resp = await sendMessage({
      type: 'GET_REPOS',
      username,
      forceRefresh
    });

    loading = false;
    if (!resp.ok) {
      errorMsg = resp.error || 'Could not load repositories from GitHub.';
      render();
      return;
    }

    allRepos = resp.data.repos || [];
    rateLimit = resp.data.rateLimit || null;
    fetchMode = resp.data.mode || 'rest';
    annotations = resp.annotations || {};
    deployHealth = resp.deployHealth || {};
    settings = resp.settings || {};
    hasBackup = Boolean(resp.hasBackup);

    if (!forceRefresh && settings.hideNoiseByDefault) {
      uiState.hideNoise = true;
    }

    if (!settings.username) {
      sendMessage({ type: 'SAVE_SETTINGS', settings: { username } });
    }

    render();

    // Enrich missing README summaries/previews asynchronously without burning api.github.com quota
    const needReadme = allRepos
      .filter((r) => !r.readmeChecked && !r.readmeSummary && !r.readmePreview)
      .slice(0, 40)
      .map((r) => r.fullName);

    if (needReadme.length > 0) {
      const enrichResp = await sendMessage({
        type: 'ENRICH_READMES',
        username,
        fullNames: needReadme
      });
      if (enrichResp.ok && Array.isArray(enrichResp.repos)) {
        allRepos = enrichResp.repos;
        render();
      }
    }

    if (settings.autoCheckDeploys !== false) {
      const urls = allRepos.map((r) => r.deployUrl).filter(Boolean);
      if (urls.length > 0) {
        const healthResp = await sendMessage({
          type: 'CHECK_DEPLOY_URLS',
          urls,
          force: forceRefresh
        });
        if (healthResp.ok && healthResp.deployHealth) {
          deployHealth = healthResp.deployHealth;
          render();
        }
      }
    }
  }

  async function updateRepoAnnotation(fullName, patch, opts = {}) {
    const resp = await sendMessage({
      type: 'UPDATE_ANNOTATION',
      fullName,
      patch
    });
    if (resp && resp.ok && resp.annotations) {
      errorMsg = '';
      annotations = resp.annotations;
      if (opts.closeNote) {
        editingNoteRepo = null;
        editingNoteDraft = null;
      }
      render();
      return true;
    }
    errorMsg = (resp && resp.error) || 'Could not save changes. Refresh this GitHub tab and try again.';
    render();
    return false;
  }

  async function bulkUpdateAnnotations(updates) {
    const resp = await sendMessage({
      type: 'BULK_UPDATE_ANNOTATIONS',
      updates
    });
    if (resp && resp.ok && resp.annotations) {
      errorMsg = '';
      annotations = resp.annotations;
      render();
      return true;
    }
    errorMsg = (resp && resp.error) || 'Could not update annotations.';
    render();
    return false;
  }

  async function handleSetArchived(fullName, archived) {
    confirmingArchiveRepo = null;
    const resp = await sendMessage({ type: 'ARCHIVE_REPO', fullName, archived });
    if (!resp.ok) {
      errorMsg = resp.error || `Failed to ${archived ? 'archive' : 'unarchive'} repository.`;
      render();
      return;
    }
    allRepos = allRepos.map((r) =>
      r.fullName === fullName ? Object.assign({}, r, { isArchived: Boolean(archived) }) : r
    );
    render();
  }

  async function handleResetAll() {
    confirmingResetAll = false;
    const resp = await sendMessage({ type: 'RESET_ALL_ANNOTATIONS' });
    if (!resp.ok) {
      errorMsg = resp.error || 'Failed to reset tags.';
      render();
      return;
    }
    annotations = {};
    hasBackup = Boolean(resp.hasBackup);
    if (settings) {
      settings.customTags = resp.customTags || [];
      settings.tagColors = resp.tagColors || {};
    }
    uiState.filter = 'all';
    uiState.year = 'all';
    uiState.language = 'all';
    uiState.status = 'all';
    uiState.collection = 'all';
    uiState.query = '';
    uiState.hideNoise = false;
    gemOffset = 0;
    gemDismissed = false;
    editingNoteRepo = null;
    confirmingArchiveRepo = null;
    render();
  }

  async function handleRestoreBackup() {
    const resp = await sendMessage({ type: 'RESTORE_LAST_BACKUP' });
    if (!resp.ok) {
      errorMsg = resp.error || 'Could not restore backup.';
      render();
      return;
    }
    annotations = resp.annotations || {};
    if (settings) {
      settings.customTags = resp.customTags || [];
      settings.tagColors = resp.tagColors || {};
    }
    render();
  }

  function getAllAvailableTags() {
    const set = new Set(Array.isArray(settings.customTags) ? settings.customTags : []);
    for (const fullName of Object.keys(annotations)) {
      const cols = annotations[fullName] && annotations[fullName].collections;
      if (Array.isArray(cols)) {
        for (const c of cols) {
          if (c) set.add(c);
        }
      }
    }
    return Array.from(set);
  }

  function getTagColor(tagName) {
    const savedMap = (settings && settings.tagColors) || {};
    const savedId = savedMap[tagName];
    if (savedId) {
      const found = TAG_PALETTE.find((c) => c.id === savedId || c.hex === savedId);
      if (found) return found;
    }
    const allTags = getAllAvailableTags();
    const idx = allTags.indexOf(tagName);
    if (idx >= 0) {
      return TAG_PALETTE[idx % TAG_PALETTE.length];
    }
    let hash = 0;
    for (let i = 0; i < (tagName || '').length; i++) {
      hash = (hash * 31 + tagName.charCodeAt(i)) >>> 0;
    }
    return TAG_PALETTE[hash % TAG_PALETTE.length];
  }

  function pickNextTagColorId() {
    const allTags = getAllAvailableTags();
    const usedIds = new Set(allTags.map((t) => getTagColor(t).id));
    const unused = TAG_PALETTE.find((c) => !usedIds.has(c.id));
    return (unused || TAG_PALETTE[allTags.length % TAG_PALETTE.length]).id;
  }

  async function createCustomTag(rawName, colorId = null) {
    const name = (rawName || '').trim();
    if (!name) return;
    const current = Array.isArray(settings.customTags) ? settings.customTags.slice() : [];
    const nextColors = Object.assign({}, settings.tagColors || {});
    const chosenId = colorId || nextColors[name] || pickNextTagColorId();
    nextColors[name] = chosenId;
    settings.tagColors = nextColors;

    const patch = { tagColors: nextColors };
    if (!current.includes(name)) {
      current.push(name);
      settings.customTags = current;
      patch.customTags = current;
    }
    await sendMessage({ type: 'SAVE_SETTINGS', settings: patch });
    creatingTag = false;
    creatingTagColorId = null;
    render();
  }

  async function reorderCustomTags(draggedName, targetName, placeAfter = false) {
    if (!draggedName || !targetName || draggedName === targetName) return;
    const allTags = getAllAvailableTags();
    if (!allTags.includes(draggedName) || !allTags.includes(targetName)) return;

    const nextColors = Object.assign({}, settings.tagColors || {});
    for (const tag of allTags) {
      if (!nextColors[tag]) {
        nextColors[tag] = getTagColor(tag).id;
      }
    }

    const reordered = allTags.filter((t) => t !== draggedName);
    let insertIdx = reordered.indexOf(targetName);
    if (insertIdx === -1) return;
    if (placeAfter) insertIdx += 1;
    reordered.splice(insertIdx, 0, draggedName);

    settings.customTags = reordered;
    settings.tagColors = nextColors;
    render();
    await sendMessage({
      type: 'SAVE_SETTINGS',
      settings: { customTags: reordered, tagColors: nextColors }
    });
  }

  async function deleteCustomTag(name) {
    const current = Array.isArray(settings.customTags) ? settings.customTags : [];
    const next = current.filter((t) => t !== name);
    settings.customTags = next;
    const nextColors = Object.assign({}, settings.tagColors || {});
    delete nextColors[name];
    settings.tagColors = nextColors;
    await sendMessage({
      type: 'SAVE_SETTINGS',
      settings: { customTags: next, tagColors: nextColors }
    });

    const updates = [];
    for (const [fullName, ann] of Object.entries(annotations)) {
      if (Array.isArray(ann.collections) && ann.collections.includes(name)) {
        updates.push({
          fullName,
          patch: { collections: ann.collections.filter((c) => c !== name) }
        });
      }
    }
    if (updates.length > 0) {
      await bulkUpdateAnnotations(updates);
    }
    if (uiState.filter === `tag:${name}`) {
      uiState.filter = 'all';
    }
    render();
  }

  async function toggleRepoCollection(fullName, collectionName) {
    const clean = (collectionName || '').trim();
    if (!clean) return;
    const currentTags = Array.isArray(settings.customTags) ? settings.customTags : [];
    if (!currentTags.includes(clean)) {
      const nextTags = currentTags.concat(clean);
      const nextColors = Object.assign({}, settings.tagColors || {});
      if (!nextColors[clean]) {
        nextColors[clean] = pickNextTagColorId();
      }
      settings.customTags = nextTags;
      settings.tagColors = nextColors;
      sendMessage({
        type: 'SAVE_SETTINGS',
        settings: { customTags: nextTags, tagColors: nextColors }
      });
    }
    const ann = annotations[fullName] || {};
    const current = Array.isArray(ann.collections) ? ann.collections.slice() : [];
    const idx = current.indexOf(clean);
    if (idx === -1) current.push(clean);
    else current.splice(idx, 1);
    await updateRepoAnnotation(fullName, { collections: current });
  }

  function createInfoPopover({ title, desc, bullets = [], footer = '', alignDown = false, labelNode = null }) {
    const wrap = el('span', 'repolens-info-wrap');
    if (labelNode) wrap.appendChild(labelNode);

    const btn = el('button', 'repolens-info-btn');
    btn.type = 'button';
    btn.setAttribute('aria-label', title || 'More info');
    btn.appendChild(svgIcon(ICONS.info, 13));
    wrap.appendChild(btn);

    const pop = el('div', `repolens-popover ${alignDown ? 'is-down' : ''}`);
    pop.setAttribute('role', 'tooltip');
    if (title) pop.appendChild(el('div', 'repolens-popover-title', title));
    if (desc) pop.appendChild(el('div', 'repolens-popover-desc', desc));

    if (bullets.length > 0) {
      const ul = el('ul', 'repolens-popover-list');
      for (const b of bullets) {
        ul.appendChild(el('li', '', b));
      }
      pop.appendChild(ul);
    }

    if (footer) {
      pop.appendChild(el('div', 'repolens-popover-foot', footer));
    }

    wrap.appendChild(pop);
    return wrap;
  }

  function signalTierLabel(repo) {
    if (repo.classification === 'untouched_fork') return 'Untouched fork';
    if (repo.classification === 'active_fork') return 'Active fork';
    if (repo.signalScore >= 58) return 'Real build';
    if (repo.signalScore >= 34) return 'Side project';
    return 'Light / quick test';
  }

  function renderSelect(options, currentValue, onChange) {
    const wrap = el('div', 'repolens-select-wrap');
    const select = el('select', 'repolens-select');
    for (const item of options) {
      const [val, label, disabled] = item;
      const opt = el('option', '', label);
      opt.value = val;
      if (disabled) opt.disabled = true;
      select.appendChild(opt);
    }
    select.value = currentValue;
    select.addEventListener('change', (e) => onChange(e.target.value));
    wrap.appendChild(select);
    const caret = el('span', 'repolens-select-caret');
    caret.appendChild(svgIcon(ICONS.chevronDown, 13));
    wrap.appendChild(caret);
    return wrap;
  }

  function renderDeployPill(repo) {
    if (!repo.deployUrl) return null;
    const health = deployHealth[repo.deployUrl];
    const host = extractHostLabel(repo.deployUrl);

    const link = el('a', 'repolens-deploy-pill');
    link.href = repo.deployUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = repo.deployUrl;

    let dotCls = 'repolens-dot repolens-dot-pending';
    let label = host;
    if (health && health.checked) {
      if (health.ok) {
        dotCls = 'repolens-dot repolens-dot-live';
      } else {
        dotCls = 'repolens-dot repolens-dot-down';
        label = health.wentDown
          ? `${host} · went down`
          : `${host} · ${health.status || 'down'}`;
      }
    }

    link.appendChild(el('span', dotCls));
    link.appendChild(document.createTextNode(label));
    link.appendChild(svgIcon(ICONS.external, 11));
    return link;
  }

  function renderTagPickerButton(repo) {
    const ann = annotations[repo.fullName] || {};
    const repoCols = Array.isArray(ann.collections) ? ann.collections : [];
    const isOpen = editingCollectionsRepo === repo.fullName;

    const wrap = el('div', 'repolens-tag-picker-wrap');
    const btn = el(
      'button',
      `repolens-tier-pill ${repoCols.length > 0 ? 'is-side' : ''}`,
      repoCols.length > 0 ? `Tags (${repoCols.length})` : '+ Tag'
    );
    btn.type = 'button';
    btn.title = 'Assign your tags to this repository';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      editingCollectionsRepo = isOpen ? null : repo.fullName;
      moreMenuOpen = false;
      render();
    });
    wrap.appendChild(btn);

    if (isOpen) {
      const pop = el('div', 'repolens-tag-picker');
      pop.addEventListener('click', (e) => e.stopPropagation());

      const userTags = getAllAvailableTags();
      if (userTags.length === 0) {
        pop.appendChild(
          el(
            'div',
            'repolens-tag-empty',
            'No tags created yet. Type one below or use + Create Tag in the top bar.'
          )
        );
      } else {
        for (const tagName of userTags) {
          const checked = repoCols.includes(tagName);
          const tagColor = getTagColor(tagName);
          const opt = el(
            'button',
            `repolens-tag-option ${checked ? 'is-checked' : ''}`
          );
          opt.type = 'button';
          const box = el('span', 'repolens-tag-check', checked ? '✓' : '');
          opt.appendChild(box);
          const dot = el('span', 'repolens-tag-dot');
          dot.style.background = tagColor.hex;
          opt.appendChild(dot);
          opt.appendChild(document.createTextNode(tagName));
          opt.addEventListener('click', () => toggleRepoCollection(repo.fullName, tagName));
          pop.appendChild(opt);
        }
      }

      const customIn = el('input', 'repolens-note-input');
      customIn.type = 'text';
      customIn.style.height = '28px';
      customIn.style.marginTop = '4px';
      customIn.placeholder = '+ Create & assign (Enter)';
      customIn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && customIn.value.trim()) {
          toggleRepoCollection(repo.fullName, customIn.value.trim());
          customIn.value = '';
        }
        if (e.key === 'Escape') {
          editingCollectionsRepo = null;
          render();
        }
      });
      pop.appendChild(customIn);
      wrap.appendChild(pop);
    }

    return wrap;
  }

  // Workspace Tools Drawer (Portfolio Export, Health Checklist, Cleanup Assistant)
  function renderToolsPanel() {
    if (!activeToolTab) return null;

    const panel = el('div', 'repolens-tools-panel');
    const nav = el('div', 'repolens-tools-nav');
    const tabs = el('div', 'repolens-tools-tabs');

    const toolDefs = [
      ['portfolio', 'Portfolio Export'],
      ['health', 'Health Checklist'],
      ['cleanup', 'Cleanup Assistant']
    ];

    for (const [key, label] of toolDefs) {
      const btn = el(
        'button',
        `repolens-btn ${activeToolTab === key ? 'repolens-btn-contrast' : ''}`,
        label
      );
      btn.type = 'button';
      btn.addEventListener('click', () => {
        activeToolTab = key;
        render();
      });
      tabs.appendChild(btn);
    }

    const closeBtn = el('button', 'repolens-btn repolens-btn-ghost', 'Close');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => {
      activeToolTab = null;
      render();
    });

    nav.appendChild(tabs);
    nav.appendChild(closeBtn);
    panel.appendChild(nav);

    if (activeToolTab === 'portfolio') {
      const availableTags = getAllAvailableTags();
      if (portfolioTag !== 'all' && !availableTags.includes(portfolioTag)) {
        portfolioTag = 'all';
      }
      const selected = allRepos.filter((r) => {
        const cols = (annotations[r.fullName] && annotations[r.fullName].collections) || [];
        if (portfolioTag === 'all') return cols.length > 0;
        return cols.includes(portfolioTag);
      });

      const ctrlRow = el('div', 'repolens-header-actions');
      const readmeBtn = el(
        'button',
        `repolens-btn ${portfolioFormat === 'readme' ? 'is-active' : ''}`,
        'Profile README Table'
      );
      readmeBtn.type = 'button';
      readmeBtn.addEventListener('click', () => {
        portfolioFormat = 'readme';
        render();
      });

      const resumeBtn = el(
        'button',
        `repolens-btn ${portfolioFormat === 'resume' ? 'is-active' : ''}`,
        'Resume Bullets'
      );
      resumeBtn.type = 'button';
      resumeBtn.addEventListener('click', () => {
        portfolioFormat = 'resume';
        render();
      });

      ctrlRow.appendChild(readmeBtn);
      ctrlRow.appendChild(resumeBtn);

      if (availableTags.length > 0) {
        const tagOpts = [
          ['all', 'All Tagged Repos'],
          ...availableTags.map((t) => [t, `Tag: ${t}`])
        ];
        ctrlRow.appendChild(
          renderSelect(tagOpts, portfolioTag, (val) => {
            portfolioTag = val;
            render();
          })
        );
      }
      panel.appendChild(ctrlRow);

      if (selected.length === 0) {
        panel.appendChild(
          el(
            'div',
            'repolens-empty',
            'Assign at least one tag to your repositories to generate your export.'
          )
        );
      } else {
        const md = ShelfGitCore.generatePortfolioExport(selected, annotations, portfolioFormat);
        const ta = el('textarea', 'repolens-textarea');
        ta.readOnly = true;
        ta.value = md;
        panel.appendChild(ta);

        const foot = el('div', 'repolens-header-actions');
        const copyBtn = el(
          'button',
          'repolens-btn repolens-btn-contrast',
          copiedFeedback ? 'Copied!' : 'Copy Markdown'
        );
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', async () => {
          await navigator.clipboard.writeText(md);
          copiedFeedback = true;
          render();
          setTimeout(() => {
            copiedFeedback = false;
            render();
          }, 1800);
        });

        const dlBtn = el('button', 'repolens-btn', 'Download .md');
        dlBtn.type = 'button';
        dlBtn.addEventListener('click', () => {
          const blob = new Blob([md], { type: 'text/markdown' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `shelf-git-${portfolioFormat}.md`;
          a.click();
          URL.revokeObjectURL(url);
        });

        foot.appendChild(copyBtn);
        foot.appendChild(dlBtn);
        panel.appendChild(foot);
      }
    } else if (activeToolTab === 'health') {
      const importantFirst = allRepos
        .filter((r) => {
          if (r.isArchived) return false;
          const ann = annotations[r.fullName] || {};
          const hasTags = Array.isArray(ann.collections) && ann.collections.length > 0;
          const t = ann.tier || 'unset';
          return hasTags || t === 'core' || t === 'side' || r.classification === 'flagship';
        })
        .map((r) => ({ repo: r, health: ShelfGitCore.evaluateRepoHealth(r, deployHealth) }))
        .filter((item) => item.health.issues.length > 0);

      if (importantFirst.length === 0) {
        panel.appendChild(
          el(
            'div',
            'repolens-empty',
            'All your tagged and flagship repos have descriptions, READMEs, topics, and live links!'
          )
        );
      } else {
        panel.appendChild(
          el(
            'div',
            'repolens-stats-inline',
            `${importantFirst.length} tagged / high-signal repos have missing polish items:`
          )
        );
        const list = el('div', 'repolens-tool-list');
        for (const { repo, health } of importantFirst.slice(0, 40)) {
          const row = el('div', 'repolens-tool-item');
          const left = el('div');
          const a = el('a', 'repolens-gem-link', repo.name);
          a.href = repo.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          left.appendChild(a);
          left.appendChild(
            el('div', 'repolens-gem-meta', health.issues.join(' · '))
          );
          row.appendChild(left);

          const fixLink = el('a', 'repolens-btn', 'Fix on GitHub ↗');
          fixLink.href = `${repo.url}/settings`;
          fixLink.target = '_blank';
          fixLink.rel = 'noopener noreferrer';
          row.appendChild(fixLink);
          list.appendChild(row);
        }
        panel.appendChild(list);
      }
    } else if (activeToolTab === 'cleanup') {
      const candidates = ShelfGitCore.getCleanupCandidates(allRepos, annotations, deployHealth);
      if (candidates.length === 0) {
        panel.appendChild(
          el('div', 'repolens-empty', 'No unarchived untouched forks or tiny cleanup candidates found.')
        );
      } else {
        const signedIn = getSignedInUser();
        const isOwnProfile =
          signedIn && signedIn.toLowerCase() === (currentUsername || '').toLowerCase();

        const bar = el('div', 'repolens-bulk-bar');
        bar.style.marginTop = '0';
        const left = el('div', 'repolens-bulk-left');
        left.appendChild(el('span', '', `${cleanupSelected.size} selected for cleanup`));
        const selAll = el('button', 'repolens-btn repolens-btn-ghost', 'Select All');
        selAll.type = 'button';
        selAll.addEventListener('click', () => {
          candidates.forEach((c) => cleanupSelected.add(c.fullName));
          render();
        });
        const clr = el('button', 'repolens-btn repolens-btn-ghost', 'Clear');
        clr.type = 'button';
        clr.addEventListener('click', () => {
          cleanupSelected.clear();
          confirmingCleanupArchive = false;
          render();
        });
        left.appendChild(selAll);
        left.appendChild(clr);
        bar.appendChild(left);

        const right = el('div', 'repolens-bulk-right');

        if (isOwnProfile && settings.hasToken) {
          if (confirmingCleanupArchive) {
            const yes = el(
              'button',
              'repolens-btn repolens-btn-danger',
              `Confirm GitHub Archive (${cleanupSelected.size})`
            );
            yes.type = 'button';
            yes.addEventListener('click', async () => {
              confirmingCleanupArchive = false;
              for (const fn of Array.from(cleanupSelected)) {
                await handleSetArchived(fn, true);
              }
              cleanupSelected.clear();
            });
            const no = el('button', 'repolens-btn repolens-btn-ghost', 'Cancel');
            no.type = 'button';
            no.addEventListener('click', () => {
              confirmingCleanupArchive = false;
              render();
            });
            right.appendChild(yes);
            right.appendChild(no);
          } else {
            const ghArch = el(
              'button',
              'repolens-btn repolens-btn-danger',
              'Archive on GitHub...'
            );
            ghArch.type = 'button';
            ghArch.disabled = cleanupSelected.size === 0;
            ghArch.addEventListener('click', () => {
              confirmingCleanupArchive = true;
              render();
            });
            right.appendChild(ghArch);
          }
        } else {
          right.appendChild(
            el(
              'span',
              'repolens-stats-inline',
              'Add a GitHub token with repo permission in shelf-git popup to archive on GitHub'
            )
          );
        }
        bar.appendChild(right);
        panel.appendChild(bar);

        const list = el('div', 'repolens-tool-list');
        for (const repo of candidates) {
          const row = el('div', 'repolens-tool-item');
          const lbl = el('label', 'repolens-bulk-left');
          lbl.style.cursor = 'pointer';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = cleanupSelected.has(repo.fullName);
          cb.addEventListener('change', () => {
            if (cb.checked) cleanupSelected.add(repo.fullName);
            else cleanupSelected.delete(repo.fullName);
            render();
          });
          lbl.appendChild(cb);
          lbl.appendChild(el('strong', '', repo.name));
          lbl.appendChild(
            el(
              'span',
              'repolens-stats-inline',
              `${signalTierLabel(repo)} · Signal ${repo.signalScore} · ${repo.createdYear}`
            )
          );
          row.appendChild(lbl);

          const openA = el('a', 'repolens-btn repolens-btn-ghost', 'Open ↗');
          openA.href = repo.url;
          openA.target = '_blank';
          openA.rel = 'noopener noreferrer';
          row.appendChild(openA);
          list.appendChild(row);
        }
        panel.appendChild(list);
      }
    }

    return panel;
  }

  function renderRepoRow(repo) {
    const ann = annotations[repo.fullName] || {};
    const rawCols = Array.isArray(ann.collections) ? ann.collections : [];
    const tagOrder = getAllAvailableTags();
    const repoCols = rawCols.slice().sort((a, b) => {
      const ia = tagOrder.indexOf(a);
      const ib = tagOrder.indexOf(b);
      if (ia === -1 && ib === -1) return 0;
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    const isCore = repoCols.length > 0;
    const rowCls = [
      'repolens-row',
      isCore ? 'is-core' : '',
      repo.classification === 'untouched_fork' ? 'is-untouched-fork' : ''
    ]
      .filter(Boolean)
      .join(' ');

    const row = el('article', rowCls);

    if (repoCols.length > 0) {
      const stripe = el('div', 'repolens-row-stripe');
      stripe.setAttribute('aria-hidden', 'true');
      for (const tagName of repoCols) {
        const seg = el('span', 'repolens-row-stripe-seg');
        seg.style.background = getTagColor(tagName).hex;
        stripe.appendChild(seg);
      }
      row.appendChild(stripe);
    }

    const main = el('div', 'repolens-row-main');

    const titleLine = el('div', 'repolens-row-title-line');
    const nameLink = el('a', 'repolens-repo-link', repo.name);
    nameLink.href = repo.url;
    titleLine.appendChild(nameLink);

    if (repo.isPrivate) titleLine.appendChild(el('span', 'repolens-tag-quiet', 'Private'));
    if (repo.isArchived) {
      titleLine.appendChild(el('span', 'repolens-tag-quiet', 'Archived'));
    } else if (repo.classification === 'untouched_fork') {
      titleLine.appendChild(el('span', 'repolens-tag-quiet', 'Fork'));
    } else if (repo.classification === 'active_fork') {
      titleLine.appendChild(el('span', 'repolens-tag-quiet', 'Active Fork'));
    }

    // Health indicator on Important repos
    if (isCore) {
      const health = ShelfGitCore.evaluateRepoHealth(repo, deployHealth);
      if (health.issues.length > 0) {
        const hBadge = el(
          'button',
          'repolens-tag-quiet repolens-tag-warn',
          `${health.passed}/${health.total} health`
        );
        hBadge.type = 'button';
        hBadge.style.background = 'transparent';
        hBadge.style.cursor = 'pointer';
        hBadge.title = health.issues.join(' · ');
        hBadge.addEventListener('click', () => {
          activeToolTab = 'health';
          render();
        });
        titleLine.appendChild(hBadge);
      }
    }

    main.appendChild(titleLine);

    if (repo.description) {
      main.appendChild(el('div', 'repolens-row-desc', repo.description));
    } else if (repo.readmeSummary) {
      main.appendChild(el('div', 'repolens-row-readme-cue', repo.readmeSummary));
    }

    const meta = el('div', 'repolens-row-meta');
    if (repo.language) {
      const langItem = el('span', 'repolens-meta-item');
      const dot = el('span', 'repolens-lang-dot');
      dot.style.background = repo.languageColor || LANG_COLORS[repo.language] || '#8b949e';
      langItem.appendChild(dot);
      langItem.appendChild(document.createTextNode(repo.language));
      meta.appendChild(langItem);
    }

    meta.appendChild(el('span', 'repolens-meta-item', `Built ${repo.createdYear}`));

    if (repo.activeCommitDays !== null) {
      meta.appendChild(el('span', 'repolens-meta-item', `${repo.activeCommitDays} active days`));
    } else if (repo.buildSpanDays >= 2) {
      meta.appendChild(el('span', 'repolens-meta-item', `${repo.buildSpanDays}d window`));
    }

    if (repo.commitCount !== null) {
      const cItem = el('span', 'repolens-meta-item');
      cItem.appendChild(svgIcon(ICONS.gitCommit, 12));
      cItem.appendChild(document.createTextNode(`${repo.commitCount} commits`));
      meta.appendChild(cItem);
    }

    if (repo.stars > 0) {
      const sItem = el('span', 'repolens-meta-item');
      sItem.appendChild(svgIcon(ICONS.star, 12));
      sItem.appendChild(document.createTextNode(String(repo.stars)));
      meta.appendChild(sItem);
    }

    if (repo.pushedAt) {
      meta.appendChild(el('span', 'repolens-meta-item', `Updated ${formatRelativeDate(repo.pushedAt)}`));
    }

    main.appendChild(meta);

    // Assigned tag pills (tinted translucent pill + colored dot, removable with x, clickable to filter)
    if (repoCols.length > 0) {
      const colBar = el('div', 'repolens-collections-inline');
      for (const c of repoCols) {
        const tagColor = getTagColor(c);
        const chip = el('button', 'repolens-col-chip is-selected');
        chip.type = 'button';
        chip.title = `Filter by "${c}"`;
        chip.style.setProperty('--rl-tag-rgb', tagColor.rgb);
        chip.style.setProperty('--rl-tag-hex', tagColor.hex);

        const dot = el('span', 'repolens-tag-dot');
        dot.style.background = tagColor.hex;
        chip.appendChild(dot);
        chip.appendChild(document.createTextNode(c));

        const xSpan = el('span', 'repolens-chip-x', '×');
        xSpan.title = `Remove "${c}" from ${repo.name}`;
        xSpan.addEventListener('click', (e) => {
          e.stopPropagation();
          toggleRepoCollection(repo.fullName, c);
        });
        chip.appendChild(xSpan);

        chip.addEventListener('click', () => {
          uiState.filter = uiState.filter === `tag:${c}` ? 'all' : `tag:${c}`;
          render();
        });
        colBar.appendChild(chip);
      }
      main.appendChild(colBar);
    }

    // Inline Note
    if (editingNoteRepo === repo.fullName) {
      const editor = el('div', 'repolens-note-editor');
      editor.addEventListener('click', (e) => e.stopPropagation());
      const input = el('input', 'repolens-note-input');
      input.type = 'text';
      input.placeholder = 'What did you build here? (e.g. Client SaaS MVP with Stripe)...';
      input.value = editingNoteDraft !== null ? editingNoteDraft : (ann.note || '');
      input.addEventListener('input', () => {
        editingNoteDraft = input.value;
      });

      const saveBtn = el('button', 'repolens-btn repolens-btn-contrast', 'Save');
      saveBtn.type = 'button';
      const cancelBtn = el('button', 'repolens-btn', 'Cancel');
      cancelBtn.type = 'button';

      const commitNote = async () => {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
        const nextNote = input.value.trim();
        const saved = await updateRepoAnnotation(
          repo.fullName,
          { note: nextNote },
          { closeNote: true }
        );
        if (!saved) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save';
        }
      };

      saveBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        commitNote();
      });
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        editingNoteRepo = null;
        editingNoteDraft = null;
        errorMsg = '';
        render();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitNote();
        }
        if (e.key === 'Escape') {
          editingNoteRepo = null;
          editingNoteDraft = null;
          errorMsg = '';
          render();
        }
      });

      editor.appendChild(input);
      editor.appendChild(saveBtn);
      editor.appendChild(cancelBtn);
      main.appendChild(editor);
      if (errorMsg) {
        const inlineErr = el('div', 'repolens-error', errorMsg);
        inlineErr.style.marginTop = '8px';
        main.appendChild(inlineErr);
      }
      queueMicrotask(() => input.focus());
    } else if ((ann.note || '').trim()) {
      const notePill = el('button', 'repolens-note-display');
      notePill.type = 'button';
      notePill.title = 'Click to edit note';
      notePill.appendChild(svgIcon(ICONS.note, 12));
      notePill.appendChild(document.createTextNode(ann.note));
      notePill.addEventListener('click', () => {
        editingNoteRepo = repo.fullName;
        editingNoteDraft = null;
        render();
      });
      main.appendChild(notePill);
    }

    row.appendChild(main);

    // Right Column
    const right = el('div', 'repolens-row-right');
    const rightTop = el('div', 'repolens-row-right-top');

    const deployPill = renderDeployPill(repo);
    if (deployPill) rightTop.appendChild(deployPill);
    rightTop.appendChild(renderTagPickerButton(repo));
    right.appendChild(rightTop);

    const rightBottom = el('div', 'repolens-row-right-bottom');
    const hoverGroup = el('div', 'repolens-hover-actions');

    const noteBtn = el('button', 'repolens-btn repolens-btn-ghost');
    noteBtn.type = 'button';
    noteBtn.title = 'Add or edit memory note';
    noteBtn.appendChild(svgIcon(ICONS.note, 12));
    noteBtn.appendChild(document.createTextNode((ann.note || '').trim() ? 'Edit Note' : 'Note'));
    noteBtn.addEventListener('click', () => {
      editingNoteRepo = repo.fullName;
      editingNoteDraft = null;
      render();
    });
    hoverGroup.appendChild(noteBtn);

    const signedIn = getSignedInUser();
    const canModifyArchive =
      settings.hasToken &&
      signedIn &&
      signedIn.toLowerCase() === (currentUsername || '').toLowerCase();

    if (canModifyArchive) {
      if (confirmingArchiveRepo === repo.fullName) {
        const nextArchived = !repo.isArchived;
        const yesBtn = el(
          'button',
          'repolens-btn repolens-btn-danger',
          nextArchived ? 'Confirm Archive' : 'Confirm Unarchive'
        );
        yesBtn.type = 'button';
        yesBtn.addEventListener('click', () => handleSetArchived(repo.fullName, nextArchived));
        const noBtn = el('button', 'repolens-btn repolens-btn-ghost', 'Cancel');
        noBtn.type = 'button';
        noBtn.addEventListener('click', () => {
          confirmingArchiveRepo = null;
          render();
        });
        rightBottom.appendChild(yesBtn);
        rightBottom.appendChild(noBtn);
      } else if (repo.isArchived) {
        const unarchBtn = el('button', 'repolens-btn repolens-btn-ghost');
        unarchBtn.type = 'button';
        unarchBtn.title = 'Unarchive this repository on GitHub';
        unarchBtn.appendChild(svgIcon(ICONS.archive, 12));
        unarchBtn.appendChild(document.createTextNode('Unarchive'));
        unarchBtn.addEventListener('click', () => {
          confirmingArchiveRepo = repo.fullName;
          render();
        });
        rightBottom.appendChild(unarchBtn);
      } else {
        const archBtn = el('button', 'repolens-btn repolens-btn-ghost');
        archBtn.type = 'button';
        archBtn.title = 'Archive repository on GitHub';
        archBtn.appendChild(svgIcon(ICONS.archive, 12));
        archBtn.appendChild(document.createTextNode('Archive'));
        archBtn.addEventListener('click', () => {
          confirmingArchiveRepo = repo.fullName;
          render();
        });
        hoverGroup.appendChild(archBtn);
      }
    }

    rightBottom.appendChild(hoverGroup);

    const signalLabel = el('span', 'repolens-signal-label', `Signal ${repo.signalScore}`);
    const reasons =
      repo.signalReasons && repo.signalReasons.length > 0
        ? repo.signalReasons
        : ['Based on fork status, deploy URL, active days, stars, and size'];

    const effortStrip = el('span', 'repolens-effort-strip');
    const buckets = ShelfGitCore.computeActivityBuckets(repo);
    for (const lvl of buckets) {
      const cell = el('span', 'repolens-effort-cell');
      cell.setAttribute('data-level', String(lvl));
      effortStrip.appendChild(cell);
    }

    const signalNode = el('span', '');
    signalNode.style.display = 'inline-flex';
    signalNode.style.alignItems = 'center';
    signalNode.style.gap = '4px';
    signalNode.appendChild(effortStrip);
    signalNode.appendChild(signalLabel);

    rightBottom.appendChild(
      createInfoPopover({
        labelNode: signalNode,
        title: `Signal ${repo.signalScore} / 100 · ${signalTierLabel(repo)}`,
        desc: 'Green blocks show how much real work went into this project.',
        bullets: reasons,
        footer: '60+ Real build · 34–59 Side · 0–33 Light/Fork'
      })
    );

    right.appendChild(rightBottom);
    row.appendChild(right);
    return row;
  }

  function renderWorkGraph(summary) {
    if (allRepos.length === 0) return null;

    if (graphCollapsed) {
      const mini = el('div', 'repolens-work-graph');
      mini.style.padding = '10px 16px';
      const head = el('div', 'repolens-wg-head');
      const title = el('div', 'repolens-wg-title');
      title.appendChild(el('span', 'repolens-wg-dot'));
      title.appendChild(document.createTextNode('Work Activity Graph'));
      head.appendChild(title);
      const showBtn = el('button', 'repolens-btn repolens-btn-ghost', 'Show Graph');
      showBtn.type = 'button';
      showBtn.addEventListener('click', () => {
        graphCollapsed = false;
        render();
      });
      head.appendChild(showBtn);
      mini.appendChild(head);
      return mini;
    }

    const card = el('div', 'repolens-work-graph');
    const head = el('div', 'repolens-wg-head');

    const title = el('div', 'repolens-wg-title');
    title.appendChild(el('span', 'repolens-wg-dot'));
    const deepCount = allRepos.filter((r) => ShelfGitCore.computeWorkLevel(r) >= 3).length;
    title.appendChild(
      document.createTextNode(`Work Intensity · ${deepCount} deep builds across ${allRepos.length} repos`)
    );
    head.appendChild(title);

    const headRight = el('div', 'repolens-header-actions');
    const legend = el('div', 'repolens-wg-legend');
    legend.appendChild(document.createTextNode('Less'));
    for (let lvl = 0; lvl <= 4; lvl++) {
      const sq = el('span', 'repolens-effort-cell');
      sq.setAttribute('data-level', String(lvl));
      legend.appendChild(sq);
    }
    legend.appendChild(document.createTextNode('More'));
    headRight.appendChild(legend);

    const hideBtn = el('button', 'repolens-btn repolens-btn-ghost', 'Hide');
    hideBtn.type = 'button';
    hideBtn.addEventListener('click', () => {
      graphCollapsed = true;
      render();
    });
    headRight.appendChild(hideBtn);
    head.appendChild(headRight);
    card.appendChild(head);

    const body = el('div', 'repolens-wg-body');

    // Left: Yearly Green Effort Stacked Bars
    const yearsCol = el('div', 'repolens-wg-years');
    const maxYr = Math.max(...summary.years.map((y) => y.count), 1);

    for (const yObj of summary.years.slice(0, 6)) {
      const yrRepos = allRepos.filter((r) => String(r.createdYear) === yObj.year);
      let deep = 0;
      let mid = 0;
      let light = 0;
      for (const r of yrRepos) {
        const lvl = ShelfGitCore.computeWorkLevel(r);
        if (lvl >= 3) deep += 1;
        else if (lvl === 2) mid += 1;
        else light += 1;
      }

      const row = el(
        'button',
        `repolens-wg-year-row ${uiState.year === yObj.year ? 'is-active' : ''}`
      );
      row.type = 'button';
      row.title = `${yObj.year}: ${deep} deep builds, ${mid} moderate, ${light} light/forks`;
      row.addEventListener('click', () => {
        uiState.year = uiState.year === yObj.year ? 'all' : yObj.year;
        render();
      });

      row.appendChild(el('span', 'repolens-wg-year-lbl', yObj.year));

      const track = el('div', 'repolens-wg-bar-track');
      const totalWidth = Math.max(8, Math.round((yObj.count / maxYr) * 100));
      const deepPct = yObj.count ? (deep / yObj.count) * totalWidth : 0;
      const midPct = yObj.count ? (mid / yObj.count) * totalWidth : 0;
      const lightPct = Math.max(0, totalWidth - deepPct - midPct);

      if (deepPct > 0) {
        const dBar = el('div', 'repolens-wg-bar-deep');
        dBar.style.width = `${deepPct.toFixed(1)}%`;
        track.appendChild(dBar);
      }
      if (midPct > 0) {
        const mBar = el('div', 'repolens-wg-bar-mid');
        mBar.style.width = `${midPct.toFixed(1)}%`;
        track.appendChild(mBar);
      }
      if (lightPct > 0) {
        const lBar = el('div', 'repolens-wg-bar-light');
        lBar.style.width = `${lightPct.toFixed(1)}%`;
        track.appendChild(lBar);
      }

      row.appendChild(track);
      row.appendChild(el('span', 'repolens-wg-year-val', `${deep}/${yObj.count}`));
      yearsCol.appendChild(row);
    }
    body.appendChild(yearsCol);

    // Right: All-Repos Green Mosaic (1 square = 1 repo)
    const mosaicWrap = el('div', 'repolens-wg-mosaic-wrap');
    mosaicWrap.appendChild(
      el(
        'div',
        'repolens-wg-mosaic-sub',
        'Each square is a repository — brighter green = more days & work invested (click to filter)'
      )
    );
    const mosaic = el('div', 'repolens-wg-mosaic');
    const ordered = allRepos
      .slice()
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

    for (const repo of ordered) {
      const lvl = ShelfGitCore.computeWorkLevel(repo);
      const cell = el('button', 'repolens-wg-cell');
      cell.type = 'button';
      cell.setAttribute('data-level', String(lvl));
      const detail =
        repo.activeCommitDays !== null
          ? `${repo.activeCommitDays} active days`
          : `Signal ${repo.signalScore}`;
      cell.title = `${repo.name} (${repo.createdYear}) · ${detail}`;
      cell.addEventListener('click', () => {
        if (uiState.query === repo.name) {
          uiState.query = '';
        } else {
          uiState.query = repo.name;
          uiState.filter = repo.isArchived ? 'archived' : 'all';
          uiState.year = 'all';
          uiState.language = 'all';
          uiState.hideNoise = false;
        }
        render();
      });
      mosaic.appendChild(cell);
    }

    mosaicWrap.appendChild(mosaic);
    body.appendChild(mosaicWrap);
    card.appendChild(body);
    return card;
  }

  function buildPageNumbers(current, total) {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages = [1];
    if (current > 3) pages.push('...');
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (current < total - 2) pages.push('...');
    pages.push(total);
    return pages;
  }

  function renderPagination(paged) {
    const bar = el('div', 'repolens-pagination');

    const infoText =
      paged.total === 0
        ? '0 repositories'
        : `Showing ${paged.startIndex + 1}–${paged.endIndex} of ${paged.total} repositories`;
    bar.appendChild(el('div', 'repolens-page-info', infoText));

    if (paged.totalPages > 1) {
      const controls = el('div', 'repolens-page-controls');

      const goToPage = (target) => {
        currentPage = target;
        render();
        const rootEl = document.getElementById(ROOT_ID);
        if (rootEl) rootEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };

      const prevBtn = el('button', 'repolens-page-btn', '← Prev');
      prevBtn.type = 'button';
      prevBtn.disabled = paged.page <= 1;
      prevBtn.addEventListener('click', () => goToPage(paged.page - 1));
      controls.appendChild(prevBtn);

      for (const p of buildPageNumbers(paged.page, paged.totalPages)) {
        if (p === '...') {
          controls.appendChild(el('span', 'repolens-page-ellipsis', '…'));
        } else {
          const pBtn = el(
            'button',
            `repolens-page-btn ${p === paged.page ? 'is-active' : ''}`,
            String(p)
          );
          pBtn.type = 'button';
          pBtn.addEventListener('click', () => goToPage(p));
          controls.appendChild(pBtn);
        }
      }

      const nextBtn = el('button', 'repolens-page-btn', 'Next →');
      nextBtn.type = 'button';
      nextBtn.disabled = paged.page >= paged.totalPages;
      nextBtn.addEventListener('click', () => goToPage(paged.page + 1));
      controls.appendChild(nextBtn);

      bar.appendChild(controls);
    }

    const sizeWrap = el('div', 'repolens-page-size');
    sizeWrap.appendChild(document.createTextNode('Per page'));
    const sizeSelect = renderSelect(
      [
        ['15', '15'],
        ['30', '30'],
        ['50', '50'],
        ['all', 'All']
      ],
      String(pageSize),
      (val) => {
        pageSize = val === 'all' ? 'all' : Number(val);
        currentPage = 1;
        render();
      }
    );
    const innerSelect = sizeSelect.querySelector('select');
    if (innerSelect) {
      innerSelect.style.height = '32px';
      innerSelect.style.borderRadius = '8px';
    }
    sizeWrap.appendChild(sizeSelect);
    bar.appendChild(sizeWrap);

    return bar;
  }

  function renderForgottenGem(gems, visibleTopNames) {
    if (gemDismissed || !gems || gems.length === 0) return null;
    const buried = gems.filter((g) => !visibleTopNames.has(g.fullName));
    const pool = buried.length > 0 ? buried : gems;
    const gem = pool[gemOffset % pool.length];

    const box = el('div', 'repolens-gem');
    const left = el('div', 'repolens-gem-left');
    left.appendChild(
      el('div', 'repolens-gem-kicker', `Rediscover · Built in ${gem.createdYear}`)
    );

    const headline = el('div', 'repolens-gem-headline');
    const link = el('a', 'repolens-gem-link', gem.name);
    link.href = gem.url;
    headline.appendChild(link);

    const metaBits = [];
    if (gem.deployUrl) metaBits.push(extractHostLabel(gem.deployUrl));
    if (gem.language) metaBits.push(gem.language);
    if (gem.activeCommitDays !== null) metaBits.push(`${gem.activeCommitDays} active days`);
    else if (gem.readmeSummary) metaBits.push(gem.readmeSummary);
    if (metaBits.length > 0) {
      headline.appendChild(el('span', 'repolens-gem-meta', metaBits.join(' · ')));
    }

    left.appendChild(headline);
    box.appendChild(left);

    const actions = el('div', 'repolens-gem-actions');
    const openGem = el('a', 'repolens-btn', 'Open Repo ↗');
    openGem.href = gem.url;
    openGem.target = '_blank';
    openGem.rel = 'noopener noreferrer';

    const nextBtn = el('button', 'repolens-btn repolens-btn-ghost', 'Next →');
    nextBtn.type = 'button';
    nextBtn.addEventListener('click', () => {
      gemOffset += 1;
      render();
    });

    const hideBtn = el('button', 'repolens-btn repolens-btn-ghost', 'Dismiss');
    hideBtn.type = 'button';
    hideBtn.addEventListener('click', () => {
      gemDismissed = true;
      render();
    });

    actions.appendChild(openGem);
    actions.appendChild(nextBtn);
    actions.appendChild(hideBtn);
    box.appendChild(actions);

    return box;
  }

  function render() {
    const { listContainer, filterBar } = findNativeElements();
    if (!listContainer) return;

    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = el('section', 'repolens-root');
      root.id = ROOT_ID;
      const anchor = filterBar || listContainer;
      anchor.parentNode.insertBefore(root, anchor);
    }

    root.setAttribute('data-rl-theme', detectGitHubTheme());

    listContainer.style.display = unifiedMode ? 'none' : '';
    if (filterBar) {
      filterBar.style.display = unifiedMode ? 'none' : '';
    }

    root.textContent = '';

    const summary = ShelfGitCore.computeSummary(allRepos, annotations, deployHealth);
    if (uiState.sort === 'commits' && !summary.hasCommitData) {
      uiState.sort = 'signal';
    }

    const allCustomTags = getAllAvailableTags();
    const dynamicTabs = [['all', 'All', summary.total, false]];
    for (const tagName of allCustomTags) {
      const cnt = (summary.collectionCounts && summary.collectionCounts[tagName]) || 0;
      dynamicTabs.push([`tag:${tagName}`, tagName, cnt, true]);
    }

    const validTabKeys = new Set(['archived', ...dynamicTabs.map((t) => t[0])]);
    if (!validTabKeys.has(uiState.filter)) {
      uiState.filter = 'all';
    }
    const langs = Array.from(new Set(allRepos.map((r) => r.language).filter(Boolean))).sort();
    if (
      uiState.year !== 'all' &&
      !(summary.years || []).some((y) => String(y.year) === String(uiState.year))
    ) {
      uiState.year = 'all';
    }
    if (
      uiState.collection !== 'all' &&
      !(summary.collections || []).includes(uiState.collection)
    ) {
      uiState.collection = 'all';
    }
    if (uiState.language !== 'all' && !langs.includes(uiState.language)) {
      uiState.language = 'all';
    }

    const filterSig = JSON.stringify([
      uiState.filter,
      uiState.year,
      uiState.status,
      uiState.collection,
      uiState.language,
      uiState.query,
      uiState.hideNoise,
      uiState.sort
    ]);
    if (filterSig !== lastFilterSignature) {
      currentPage = 1;
      lastFilterSignature = filterSig;
    }

    const filteredRepos = ShelfGitCore.filterAndSortRepos(
      allRepos,
      uiState,
      annotations,
      deployHealth
    );
    const paged = ShelfGitCore.paginateItems(filteredRepos, currentPage, pageSize);
    currentPage = paged.page;
    const gems = ShelfGitCore.pickForgottenGems(allRepos, annotations);

    const toolbar = el('div', 'repolens-toolbar');

    // Header
    const topRow = el('div', 'repolens-top-row');
    const brand = el('div', 'repolens-brand');
    const logo = el('div', 'repolens-logo-mark');
    logo.appendChild(svgIcon(ICONS.lens, 16));
    brand.appendChild(logo);

    const brandCopy = el('div', 'repolens-brand-copy');
    brandCopy.appendChild(el('div', 'repolens-title', 'shelf-git'));

    const statsLine = el('div', 'repolens-stats-inline');
    const bits = [`${summary.total} repositories`, `${summary.deployedCount} deployed`];
    if (summary.wentDownCount > 0) bits.push(`${summary.wentDownCount} went down`);
    statsLine.style.display = 'flex';
    statsLine.style.alignItems = 'center';
    statsLine.style.gap = '6px';
    statsLine.appendChild(document.createTextNode(bits.join(' · ')));

    if (rateLimit && rateLimit.remaining !== undefined) {
      const apiText = el(
        'span',
        '',
        `· ${settings.hasToken ? 'Token' : 'Public'} ${rateLimit.remaining}/${rateLimit.limit}`
      );
      if (!settings.hasToken) {
        statsLine.appendChild(
          createInfoPopover({
            labelNode: apiText,
            alignDown: true,
            title: 'Public mode (60 req/hr)',
            desc: 'Add a read-only GitHub token in the shelf-git extension popup to unlock:',
            bullets: [
              'Exact commit counts (Sort: Commits) & active coding days',
              'Private repositories + 5,000 req/hr rate limit',
              'Instant README summaries via GraphQL'
            ],
            footer: 'Only Metadata & Contents (Read-only) needed'
          })
        );
      } else {
        statsLine.appendChild(apiText);
      }
    }

    brandCopy.appendChild(statsLine);
    brand.appendChild(brandCopy);
    topRow.appendChild(brand);

    const hActions = el('div', 'repolens-header-actions');

    if (unifiedMode) {
      const toolsBtn = el(
        'button',
        `repolens-btn ${activeToolTab ? 'is-active' : ''}`
      );
      toolsBtn.type = 'button';
      toolsBtn.appendChild(svgIcon(ICONS.layers, 13));
      toolsBtn.appendChild(document.createTextNode('Tools'));
      toolsBtn.addEventListener('click', () => {
        activeToolTab = activeToolTab ? null : 'portfolio';
        moreMenuOpen = false;
        render();
      });
      hActions.appendChild(toolsBtn);
    }

    const syncBtn = el('button', 'repolens-btn');
    syncBtn.type = 'button';
    syncBtn.disabled = loading;
    const syncIcon = svgIcon(ICONS.refresh, 13);
    if (loading) syncIcon.classList.add('repolens-spin');
    syncBtn.appendChild(syncIcon);
    syncBtn.appendChild(document.createTextNode(loading ? 'Syncing' : 'Sync'));
    syncBtn.addEventListener('click', () => {
      moreMenuOpen = false;
      loadUserData(currentUsername, true);
    });
    hActions.appendChild(syncBtn);

    // Compact More (...) menu for Verify Deploys, Reset Tags, Restore Backup, Native View
    const menuWrap = el('div', 'repolens-menu-wrap');
    const moreBtn = el('button', `repolens-btn ${moreMenuOpen ? 'is-active' : ''}`);
    moreBtn.type = 'button';
    moreBtn.title = 'More shelf-git actions';
    moreBtn.style.padding = '0 9px';
    moreBtn.appendChild(svgIcon(ICONS.more, 15));
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      moreMenuOpen = !moreMenuOpen;
      confirmingResetAll = false;
      render();
    });
    menuWrap.appendChild(moreBtn);

    if (moreMenuOpen) {
      const menu = el('div', 'repolens-dropdown-menu');
      menu.addEventListener('click', (e) => e.stopPropagation());

      const verifyItem = el('button', 'repolens-menu-item', 'Verify All Deploy URLs');
      verifyItem.type = 'button';
      verifyItem.disabled = loading || summary.deployedCount === 0;
      verifyItem.addEventListener('click', async () => {
        moreMenuOpen = false;
        render();
        const urls = allRepos.map((r) => r.deployUrl).filter(Boolean);
        const resp = await sendMessage({ type: 'CHECK_DEPLOY_URLS', urls, force: true });
        if (resp.ok && resp.deployHealth) deployHealth = resp.deployHealth;
        render();
      });
      menu.appendChild(verifyItem);

      const modeItem = el(
        'button',
        'repolens-menu-item',
        unifiedMode ? 'Switch to Native GitHub' : 'Enable shelf-git View'
      );
      modeItem.type = 'button';
      modeItem.addEventListener('click', () => {
        unifiedMode = !unifiedMode;
        moreMenuOpen = false;
        render();
      });
      menu.appendChild(modeItem);

      menu.appendChild(el('div', 'repolens-menu-sep'));

      if (
        hasBackup &&
        Object.keys(annotations).length === 0 &&
        (!Array.isArray(settings.customTags) || settings.customTags.length === 0)
      ) {
        const restoreItem = el('button', 'repolens-menu-item', 'Restore Pre-Reset Backup');
        restoreItem.type = 'button';
        restoreItem.addEventListener('click', () => {
          moreMenuOpen = false;
          handleRestoreBackup();
        });
        menu.appendChild(restoreItem);
      }

      if (confirmingResetAll) {
        const yesReset = el('button', 'repolens-menu-item is-danger', 'Confirm Reset All Tags');
        yesReset.type = 'button';
        yesReset.addEventListener('click', () => {
          moreMenuOpen = false;
          handleResetAll();
        });
        const noReset = el('button', 'repolens-menu-item', 'Cancel Reset');
        noReset.type = 'button';
        noReset.addEventListener('click', () => {
          confirmingResetAll = false;
          render();
        });
        menu.appendChild(yesReset);
        menu.appendChild(noReset);
      } else {
        const resetItem = el('button', 'repolens-menu-item is-danger', 'Reset All Tags & Notes');
        resetItem.type = 'button';
        resetItem.addEventListener('click', () => {
          confirmingResetAll = true;
          render();
        });
        menu.appendChild(resetItem);
      }

      menuWrap.appendChild(menu);
    }
    hActions.appendChild(menuWrap);

    const signedIn = getSignedInUser();
    if (signedIn && signedIn.toLowerCase() === (currentUsername || '').toLowerCase()) {
      const newRepoBtn = el('a', 'repolens-btn');
      newRepoBtn.href = '/new';
      newRepoBtn.appendChild(svgIcon(ICONS.plus, 13));
      newRepoBtn.appendChild(document.createTextNode('New'));
      hActions.appendChild(newRepoBtn);
    }

    topRow.appendChild(hActions);
    toolbar.appendChild(topRow);

    if (unifiedMode) {
      // Search + Selectors
      const cmdRow = el('div', 'repolens-command-row');

      const searchWrap = el('div', 'repolens-search-wrap');
      const sIcon = el('span', 'repolens-search-icon');
      sIcon.appendChild(svgIcon(ICONS.search, 15));
      searchWrap.appendChild(sIcon);

      const searchInput = el('input', 'repolens-search-input');
      searchInput.type = 'search';
      searchInput.placeholder = 'Search repos, README, URLs, or notes...';
      searchInput.value = uiState.query;
      searchInput.addEventListener('input', (e) => {
        uiState.query = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const restored = document.querySelector(`#${ROOT_ID} .repolens-search-input`);
        if (restored) {
          restored.focus();
          if (pos !== null) restored.setSelectionRange(pos, pos);
        }
      });
      searchWrap.appendChild(searchInput);
      searchWrap.appendChild(el('span', 'repolens-kbd', '/'));
      cmdRow.appendChild(searchWrap);

      if (summary.years.length > 0) {
        const yearOpts = [
          ['all', 'All Years'],
          ...summary.years.map((y) => [y.year, `${y.year} (${y.count})`])
        ];
        cmdRow.appendChild(
          renderSelect(yearOpts, uiState.year, (val) => {
            uiState.year = val;
            render();
          })
        );
      }

      if (langs.length > 0) {
        const langOpts = [['all', 'All Languages'], ...langs.map((l) => [l, l])];
        cmdRow.appendChild(
          renderSelect(langOpts, uiState.language, (val) => {
            uiState.language = val;
            render();
          })
        );
      }

      cmdRow.appendChild(
        renderSelect(
          [
            ['signal', 'Sort: Signal'],
            ['newest_created', 'Sort: Newest Built'],
            ['oldest_created', 'Sort: Oldest Built'],
            [
              'commits',
              summary.hasCommitData ? 'Sort: Commits' : 'Commits (needs token)',
              !summary.hasCommitData
            ],
            ['pushed', 'Sort: Updated']
          ],
          uiState.sort,
          (val) => {
            uiState.sort = val;
            render();
          }
        )
      );

      const noiseBtn = el('button', `repolens-toggle ${uiState.hideNoise ? 'is-on' : ''}`);
      noiseBtn.type = 'button';
      noiseBtn.appendChild(el('span', 'repolens-toggle-indicator'));
      noiseBtn.appendChild(document.createTextNode('Hide Noise'));
      noiseBtn.addEventListener('click', () => {
        uiState.hideNoise = !uiState.hideNoise;
        render();
      });

      cmdRow.appendChild(
        createInfoPopover({
          labelNode: noiseBtn,
          alignDown: true,
          title: 'What Hide Noise filters out',
          desc: 'Focuses your list on real projects you built and deployed.',
          bullets: [
            'Untouched forks (no commits or work from you)',
            'Archived repositories',
            'Light 1-day tests (Signal under 34 with no deploy URL)'
          ],
          footer: 'Toggle off anytime to see every repository'
        })
      );

      toolbar.appendChild(cmdRow);

      // Clean Dynamic Tabs (All + Created/Assigned Tags + Create Tag)
      const tabsBar = el('div', 'repolens-tabs-bar');
      const tabs = el('div', 'repolens-tabs');

      for (const [key, label, count, isCustom] of dynamicTabs) {
        const tab = el(
          'button',
          `repolens-tab ${isCustom ? 'is-draggable' : ''} ${uiState.filter === key ? 'is-active' : ''}`
        );
        tab.type = 'button';
        if (isCustom) {
          tab.draggable = true;
          tab.title = `Filter by "${label}" (drag to reorder)`;
          const dot = el('span', 'repolens-tag-dot');
          dot.style.background = getTagColor(label).hex;
          tab.appendChild(dot);
        }
        tab.appendChild(document.createTextNode(label));
        tab.appendChild(el('span', 'repolens-tab-count', String(count)));

        if (isCustom) {
          const del = el('span', 'repolens-tab-del', '×');
          del.title = `Remove tag "${label}"`;
          del.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteCustomTag(label);
          });
          tab.appendChild(del);

          tab.addEventListener('dragstart', (e) => {
            draggingTagName = label;
            tab.classList.add('is-dragging');
            if (e.dataTransfer) {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', label);
            }
          });

          tab.addEventListener('dragend', () => {
            draggingTagName = null;
            tabs.querySelectorAll('.repolens-tab').forEach((n) => {
              n.classList.remove('is-dragging', 'is-drop-before', 'is-drop-after');
            });
          });

          tab.addEventListener('dragover', (e) => {
            if (!draggingTagName || draggingTagName === label) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
            const rect = tab.getBoundingClientRect();
            const after = e.clientX >= rect.left + rect.width / 2;
            tab.classList.toggle('is-drop-before', !after);
            tab.classList.toggle('is-drop-after', after);
          });

          tab.addEventListener('dragleave', () => {
            tab.classList.remove('is-drop-before', 'is-drop-after');
          });

          tab.addEventListener('drop', (e) => {
            e.preventDefault();
            const sourceTag =
              draggingTagName || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
            const rect = tab.getBoundingClientRect();
            const after = e.clientX >= rect.left + rect.width / 2;
            draggingTagName = null;
            tab.classList.remove('is-drop-before', 'is-drop-after');
            if (sourceTag && sourceTag !== label) {
              reorderCustomTags(sourceTag, label, after);
            }
          });
        }

        tab.addEventListener('click', () => {
          uiState.filter = key;
          render();
        });
        tabs.appendChild(tab);
      }

      if (creatingTag) {
        const activeColorId = creatingTagColorId || pickNextTagColorId();
        const wrap = el('div', 'repolens-create-tag-wrap');
        const input = el('input', 'repolens-create-tag-input');
        input.type = 'text';
        input.placeholder = 'New tag name...';

        const swatches = el('div', 'repolens-color-swatches');
        for (const c of TAG_PALETTE) {
          const sw = el(
            'button',
            `repolens-color-swatch ${activeColorId === c.id ? 'is-selected' : ''}`
          );
          sw.type = 'button';
          sw.title = c.label;
          sw.style.background = c.hex;
          sw.addEventListener('click', () => {
            creatingTagColorId = c.id;
            swatches.querySelectorAll('.repolens-color-swatch').forEach((n) => {
              n.classList.remove('is-selected');
            });
            sw.classList.add('is-selected');
            input.focus();
          });
          swatches.appendChild(sw);
        }

        const addBtn = el('button', 'repolens-btn repolens-btn-contrast', 'Add');
        addBtn.type = 'button';
        addBtn.style.height = '28px';
        addBtn.style.padding = '0 10px';
        const cancelBtn = el('button', 'repolens-btn repolens-btn-ghost', 'Cancel');
        cancelBtn.type = 'button';
        cancelBtn.style.height = '28px';

        addBtn.addEventListener('click', () =>
          createCustomTag(input.value, creatingTagColorId || activeColorId)
        );
        cancelBtn.addEventListener('click', () => {
          creatingTag = false;
          creatingTagColorId = null;
          render();
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') createCustomTag(input.value, creatingTagColorId || activeColorId);
          if (e.key === 'Escape') {
            creatingTag = false;
            creatingTagColorId = null;
            render();
          }
        });

        wrap.appendChild(input);
        wrap.appendChild(swatches);
        wrap.appendChild(addBtn);
        wrap.appendChild(cancelBtn);
        tabs.appendChild(wrap);
        queueMicrotask(() => input.focus());
      } else {
        const createTagBtn = el('button', 'repolens-btn repolens-btn-ghost');
        createTagBtn.type = 'button';
        createTagBtn.style.margin = '4px 0';
        createTagBtn.appendChild(svgIcon(ICONS.plus, 12));
        createTagBtn.appendChild(document.createTextNode('Create Tag'));
        createTagBtn.addEventListener('click', () => {
          creatingTag = true;
          creatingTagColorId = pickNextTagColorId();
          render();
        });
        tabs.appendChild(createTagBtn);
      }

      const archivedTab = el(
        'button',
        `repolens-tab repolens-tab-archived ${uiState.filter === 'archived' ? 'is-active' : ''}`
      );
      archivedTab.type = 'button';
      archivedTab.appendChild(svgIcon(ICONS.archive, 13));
      archivedTab.appendChild(document.createTextNode('Archived'));
      archivedTab.appendChild(el('span', 'repolens-tab-count', String(summary.archivedCount || 0)));
      archivedTab.addEventListener('click', () => {
        uiState.filter = 'archived';
        render();
      });

      tabsBar.appendChild(tabs);
      tabsBar.appendChild(archivedTab);
      toolbar.appendChild(tabsBar);
    }

    if (errorMsg) {
      const errBox = el('div', 'repolens-error');
      errBox.appendChild(el('span', '', errorMsg));
      const retry = el('button', 'repolens-btn', 'Retry');
      retry.type = 'button';
      retry.addEventListener('click', () => loadUserData(currentUsername, true));
      errBox.appendChild(retry);
      toolbar.appendChild(errBox);
    }

    root.appendChild(toolbar);

    if (unifiedMode) {
      const toolsPanel = renderToolsPanel();
      if (toolsPanel) root.appendChild(toolsPanel);

      if (!loading && !activeToolTab) {
        const wg = renderWorkGraph(summary);
        if (wg) root.appendChild(wg);
      }

      if (!loading && !activeToolTab && uiState.filter !== 'archived') {
        const topNames = new Set(filteredRepos.slice(0, 3).map((r) => r.fullName));
        const gemNode = renderForgottenGem(gems, topNames);
        if (gemNode) root.appendChild(gemNode);
      }

      const list = el('div', 'repolens-list');
      if (loading && allRepos.length === 0) {
        const loadBox = el('div', 'repolens-loading');
        const sp = svgIcon(ICONS.refresh, 16);
        sp.classList.add('repolens-spin');
        loadBox.appendChild(sp);
        loadBox.appendChild(
          document.createTextNode(`Indexing ${currentUsername}'s repositories...`)
        );
        list.appendChild(loadBox);
      } else if (filteredRepos.length === 0) {
        const emptyBox = el('div', 'repolens-empty');
        const hasSubFilters =
          uiState.year !== 'all' ||
          uiState.language !== 'all' ||
          uiState.collection !== 'all' ||
          Boolean(uiState.query.trim());
        if (uiState.filter === 'archived' && !hasSubFilters) {
          emptyBox.appendChild(el('span', null, 'No archived repositories.'));
          const backBtn = el('button', 'repolens-btn', 'View All Repositories');
          backBtn.type = 'button';
          backBtn.addEventListener('click', () => {
            uiState.filter = 'all';
            render();
          });
          emptyBox.appendChild(backBtn);
        } else {
          emptyBox.appendChild(
            el(
              'span',
              null,
              'No repositories match this filter. Try clearing your search or resetting filters.'
            )
          );
          const resetFiltersBtn = el('button', 'repolens-btn', 'Reset Filters');
          resetFiltersBtn.type = 'button';
          resetFiltersBtn.addEventListener('click', () => {
            uiState.filter = 'all';
            uiState.year = 'all';
            uiState.language = 'all';
            uiState.status = 'all';
            uiState.collection = 'all';
            uiState.query = '';
            uiState.hideNoise = false;
            render();
          });
          emptyBox.appendChild(resetFiltersBtn);
        }
        list.appendChild(emptyBox);
      } else {
        for (const repo of paged.pageItems) {
          list.appendChild(renderRepoRow(repo));
        }
      }
      root.appendChild(list);

      if (!loading && paged.total > 0) {
        root.appendChild(renderPagination(paged));
      }
    }
  }

  function teardown() {
    const existing = document.getElementById(ROOT_ID);
    if (existing) existing.remove();
    const { listContainer, filterBar } = findNativeElements();
    if (listContainer) listContainer.style.display = '';
    if (filterBar) filterBar.style.display = '';
    currentUsername = null;
  }

  function checkAndMount() {
    if (!isContextValid()) {
      if (observer) observer.disconnect();
      return;
    }
    const username = detectRepoTabContext();
    if (!username) {
      if (currentUsername) teardown();
      return;
    }

    const { listContainer } = findNativeElements();
    if (!listContainer) return;

    if (currentUsername !== username) {
      currentUsername = username;
      allRepos = [];
      gemDismissed = false;
      activeToolTab = null;
      loadUserData(username, false);
    } else if (!document.getElementById(ROOT_ID)) {
      render();
    }
  }

  // Keyboard shortcut `/` to focus search
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    const isEditing =
      tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);

    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || isEditing) return;
    const search = document.querySelector(`#${ROOT_ID} .repolens-search-input`);
    if (search) {
      e.preventDefault();
      search.focus();
    }
  });

  document.addEventListener('click', () => {
    let dirty = false;
    if (moreMenuOpen) {
      moreMenuOpen = false;
      confirmingResetAll = false;
      dirty = true;
    }
    if (editingCollectionsRepo) {
      editingCollectionsRepo = null;
      dirty = true;
    }
    if (dirty) render();
  });

  if (isContextValid() && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'REPOLENS_REFRESH_FROM_POPUP' && currentUsername) {
        loadUserData(currentUsername, Boolean(msg.forceRefresh));
      }
    });
  }

  document.addEventListener('turbo:load', checkAndMount);
  document.addEventListener('turbo:render', checkAndMount);
  window.addEventListener('popstate', checkAndMount);

  observer = new MutationObserver(() => checkAndMount());
  observer.observe(document.body, { childList: true, subtree: true });
  checkAndMount();
})();
