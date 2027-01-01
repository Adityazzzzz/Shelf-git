/* global importScripts, chrome, ShelfGitCore */
importScripts('../shared/core.js');

const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes
const HEALTH_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const HEALTH_TIMEOUT_MS = 5500;
const HEALTH_CONCURRENCY = 4;
const README_CONCURRENCY = 4;
const MONITOR_ALARM_NAME = 'shelfgit_deploy_monitor';

const STORAGE_KEYS = {
  settings: 'repolens_settings',
  annotations: 'repolens_annotations',
  deployHealth: 'repolens_deploy_health',
  lastBackup: 'repolens_last_backup'
};

function cacheKeyForUser(username) {
  return `repolens_cache_${(username || '').toLowerCase()}`;
}

async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.settings);
  return Object.assign(
    {
      username: '',
      token: '',
      hideNoiseByDefault: false,
      autoCheckDeploys: true,
      customTags: [],
      tagColors: {}
    },
    data[STORAGE_KEYS.settings] || {}
  );
}

async function saveSettings(partial) {
  const current = await getSettings();
  const next = Object.assign({}, current, partial);
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: next });
  await syncMonitorAlarm(next.autoCheckDeploys !== false);
  return next;
}

async function syncMonitorAlarm(enabled) {
  if (!chrome.alarms) return;
  try {
    if (enabled) {
      const existing = await chrome.alarms.get(MONITOR_ALARM_NAME);
      if (!existing) {
        chrome.alarms.create(MONITOR_ALARM_NAME, { periodInMinutes: 360 });
      }
    } else {
      await chrome.alarms.clear(MONITOR_ALARM_NAME);
    }
  } catch {
    // Ignore alarm errors in restricted environments
  }
}

async function getAnnotations() {
  const localData = await chrome.storage.local.get(STORAGE_KEYS.annotations);
  if (localData[STORAGE_KEYS.annotations]) {
    return localData[STORAGE_KEYS.annotations];
  }
  try {
    const syncData = await chrome.storage.sync.get(STORAGE_KEYS.annotations);
    if (syncData[STORAGE_KEYS.annotations]) {
      await chrome.storage.local.set({
        [STORAGE_KEYS.annotations]: syncData[STORAGE_KEYS.annotations]
      });
      return syncData[STORAGE_KEYS.annotations];
    }
  } catch {
    // Ignore sync errors
  }
  return {};
}

async function saveAnnotations(annotations) {
  await chrome.storage.local.set({ [STORAGE_KEYS.annotations]: annotations });
  try {
    await chrome.storage.sync.set({ [STORAGE_KEYS.annotations]: annotations });
  } catch {
    // Exceeded sync quota (>100KB); local storage still persists everything safely.
  }
  return annotations;
}

async function getDeployHealthMap() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.deployHealth);
  return data[STORAGE_KEYS.deployHealth] || {};
}

async function saveDeployHealthMap(map) {
  await chrome.storage.local.set({ [STORAGE_KEYS.deployHealth]: map });
}

async function fetchViewerInfo(token) {
  if (!token) return { ok: false, status: 0, login: null, scopes: '' };
  const res = await fetch('https://api.github.com/user', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json'
    }
  });
  const scopes = res.headers.get('x-oauth-scopes') || '';
  if (!res.ok) {
    return { ok: false, status: res.status, login: null, scopes };
  }
  const json = await res.json();
  return { ok: true, status: res.status, login: json.login || null, scopes };
}

/**
 * Fetches all repos via GitHub GraphQL (fast, includes commit counts, active commit days & READMEs).
 */
async function fetchReposGraphQL(username, token, isViewer) {
  const repos = [];
  let cursor = null;
  let hasNextPage = true;
  let page = 0;
  let rateLimit = null;

  const ownerField = isViewer
    ? 'viewer'
    : 'repositoryOwner(login: $login)';

  const query = `
    query ShelfGitFetch(${isViewer ? '' : '$login: String!, '}$cursor: String) {
      rateLimit {
        limit
        remaining
        resetAt
      }
      ${ownerField} {
        repositories(
          first: 50,
          after: $cursor,
          ownerAffiliations: [OWNER],
          orderBy: { field: PUSHED_AT, direction: DESC }
        ) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            id
            databaseId
            name
            nameWithOwner
            owner { login }
            url
            description
            homepageUrl
            isFork
            isPrivate
            isArchived
            stargazerCount
            forkCount
            diskUsage
            createdAt
            pushedAt
            updatedAt
            primaryLanguage { name color }
            parent { nameWithOwner }
            repositoryTopics(first: 10) {
              nodes { topic { name } }
            }
            defaultBranchRef {
              name
              target {
                ... on Commit {
                  history(first: 40) {
                    totalCount
                    nodes {
                      committedDate
                    }
                  }
                }
              }
            }
            object(expression: "HEAD:README.md") {
              ... on Blob {
                text
              }
            }
          }
        }
      }
    }
  `;

  while (hasNextPage && page < 10) {
    page += 1;
    const variables = isViewer ? { cursor } : { login: username, cursor };
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ query, variables })
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`GitHub GraphQL error (${res.status}): ${txt.slice(0, 140)}`);
    }

    const payload = await res.json();
    if (payload.errors && !payload.data) {
      throw new Error(payload.errors[0].message || 'GitHub GraphQL query failed');
    }

    if (payload.data && payload.data.rateLimit) {
      rateLimit = payload.data.rateLimit;
    }

    const ownerNode = isViewer
      ? payload.data && payload.data.viewer
      : payload.data && payload.data.repositoryOwner;

    if (!ownerNode || !ownerNode.repositories) {
      break;
    }

    const nodes = ownerNode.repositories.nodes || [];
    for (const node of nodes) {
      if (node) repos.push(ShelfGitCore.normalizeRepo(node, 'graphql'));
    }

    const pageInfo = ownerNode.repositories.pageInfo || {};
    hasNextPage = Boolean(pageInfo.hasNextPage);
    cursor = pageInfo.endCursor || null;
  }

  return { repos, rateLimit, mode: isViewer ? 'graphql-viewer' : 'graphql-public' };
}

/**
 * Fetches all repos via GitHub REST API.
 * Uses `/user/repos?visibility=all` when viewing your own authenticated account so private repos load.
 */
async function fetchReposREST(username, token, isViewer = false) {
  const repos = [];
  let page = 1;
  let rateLimit = null;

  const headers = {
    Accept: 'application/vnd.github+json'
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  while (page <= 15) {
    const endpoint =
      isViewer && token
        ? `https://api.github.com/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner&visibility=all`
        : `https://api.github.com/users/${encodeURIComponent(
            username
          )}/repos?per_page=100&page=${page}&sort=pushed&type=owner`;

    const res = await fetch(endpoint, { headers });
    const remaining = res.headers.get('x-ratelimit-remaining');
    const limit = res.headers.get('x-ratelimit-limit');
    if (remaining !== null && limit !== null) {
      rateLimit = { remaining: Number(remaining), limit: Number(limit) };
    }

    if (!res.ok) {
      if (res.status === 404) {
        throw new Error(`GitHub user "${username}" not found.`);
      }
      if (res.status === 403 && remaining === '0') {
        throw new Error(
          'GitHub public API rate limit reached (60/hr). Add a read-only Personal Access Token in shelf-git Popup for 5,000/hr + commit counts.'
        );
      }
      throw new Error(`GitHub API error (${res.status})`);
    }

    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) {
      break;
    }

    for (const raw of list) {
      repos.push(ShelfGitCore.normalizeRepo(raw, 'rest'));
    }

    if (list.length < 100) break;
    page += 1;
  }

  return { repos, rateLimit, mode: isViewer && token ? 'rest-viewer' : 'rest' };
}

async function getReposForUser(username, forceRefresh = false) {
  const cleanUser = (username || '').trim();
  if (!cleanUser) {
    throw new Error('No GitHub username provided.');
  }

  const key = cacheKeyForUser(cleanUser);
  if (!forceRefresh) {
    const cachedObj = await chrome.storage.local.get(key);
    const cached = cachedObj[key];
    if (cached && cached.repos && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return Object.assign({}, cached, { fromCache: true });
    }
  }

  const settings = await getSettings();
  const token = (settings.token || '').trim();
  let result;

  if (token) {
    const viewer = await fetchViewerInfo(token);
    if (!viewer.ok && viewer.status === 401) {
      throw new Error('GitHub rejected your token (401 Unauthorized). Check or regenerate it in shelf-git Settings.');
    }
    const isViewer = Boolean(
      viewer.login && viewer.login.toLowerCase() === cleanUser.toLowerCase()
    );

    try {
      result = await fetchReposGraphQL(cleanUser, token, isViewer);
    } catch {
      result = await fetchReposREST(cleanUser, token, isViewer);
    }
  } else {
    result = await fetchReposREST(cleanUser, '', false);
  }

  const entry = {
    username: cleanUser,
    repos: result.repos,
    rateLimit: result.rateLimit,
    mode: result.mode,
    fetchedAt: Date.now(),
    fromCache: false
  };

  await chrome.storage.local.set({ [key]: entry });
  return entry;
}

/**
 * Fetches raw README markdown without spending api.github.com rate limit for public repos,
 * with authenticated GitHub API fallback for private repos.
 */
async function fetchReadmeTextForRepo(repo, token) {
  const branch = encodeURIComponent(repo.defaultBranch || 'main');
  if (!repo.isPrivate) {
    for (const filename of ['README.md', 'readme.md', 'README.MD']) {
      try {
        const res = await fetch(
          `https://raw.githubusercontent.com/${repo.fullName}/${branch}/${filename}`
        );
        if (res.ok) {
          return await res.text();
        }
      } catch {
        // try next filename
      }
    }
  }

  if (token) {
    try {
      const res = await fetch(`https://api.github.com/repos/${repo.fullName}/readme`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github.raw+json'
        }
      });
      if (res.ok) {
        return await res.text();
      }
    } catch {
      // ignore
    }
  }

  return '';
}

/**
 * Lazily enriches cached repos that are missing README summaries/previews.
 */
async function enrichReadmesForUser(username, fullNames = []) {
  const key = cacheKeyForUser(username);
  const obj = await chrome.storage.local.get(key);
  const cached = obj[key];
  if (!cached || !Array.isArray(cached.repos)) return [];

  const settings = await getSettings();
  const token = (settings.token || '').trim();
  const targetSet = fullNames.length > 0 ? new Set(fullNames) : null;

  const toFetch = cached.repos.filter((r) => {
    if (targetSet && !targetSet.has(r.fullName)) return false;
    if (r.readmeChecked) return false;
    return !r.readmeSummary && !r.readmePreview;
  });

  if (toFetch.length === 0) {
    return cached.repos;
  }

  let idx = 0;
  const enrichedByName = new Map();

  async function worker() {
    while (idx < toFetch.length) {
      const repo = toFetch[idx++];
      const md = await fetchReadmeTextForRepo(repo, token);
      const summary = ShelfGitCore.extractReadmeSummary(md, repo.name);
      const preview = ShelfGitCore.extractReadmePreview(md);
      const snippet = md.slice(0, 1600);
      const hasReadme = md.trim().length > 0;
      const patched = Object.assign({}, repo, {
        readmeChecked: true,
        hasReadme: repo.hasReadme || hasReadme,
        readmeSnippet: repo.readmeSnippet || snippet,
        readmeSummary: repo.readmeSummary || summary,
        readmePreview: repo.readmePreview || preview
      });
      if (!patched.deployUrl) {
        patched.deployUrl = ShelfGitCore.extractDeployUrl(patched);
      }
      enrichedByName.set(repo.fullName, patched);
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(README_CONCURRENCY, toFetch.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);

  cached.repos = cached.repos.map((r) => enrichedByName.get(r.fullName) || r);
  await chrome.storage.local.set({ [key]: cached });
  return cached.repos;
}

async function probeSingleUrl(url) {
  const safeUrl = ShelfGitCore.normalizeHttpUrl(url);
  if (!safeUrl) {
    return { url, checked: true, ok: false, status: 0, checkedAt: Date.now() };
  }

  const attempt = async (method) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
    try {
      const res = await fetch(safeUrl, {
        method,
        redirect: 'follow',
        signal: controller.signal
      });
      clearTimeout(timer);
      return { ok: res.status >= 200 && res.status < 400, status: res.status };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  };

  try {
    let outcome = await attempt('HEAD');
    if (outcome.status === 405 || outcome.status === 403) {
      outcome = await attempt('GET');
    }
    return {
      url: safeUrl,
      checked: true,
      ok: outcome.ok,
      status: outcome.status,
      checkedAt: Date.now()
    };
  } catch {
    return {
      url: safeUrl,
      checked: true,
      ok: false,
      status: 0,
      checkedAt: Date.now()
    };
  }
}

/**
 * Checks deployment URLs and detects regressions (wentDown since previous check).
 */
async function checkDeploymentUrls(urls, force = false) {
  const existingMap = await getDeployHealthMap();
  const now = Date.now();
  const queue = [];

  for (const url of urls || []) {
    const safeUrl = ShelfGitCore.normalizeHttpUrl(url);
    if (!safeUrl) continue;
    const prev = existingMap[safeUrl];
    if (!force && prev && prev.checked && now - prev.checkedAt < HEALTH_TTL_MS) {
      continue;
    }
    if (!queue.includes(safeUrl)) {
      queue.push(safeUrl);
    }
  }

  if (queue.length === 0) {
    return existingMap;
  }

  let index = 0;
  async function worker() {
    while (index < queue.length) {
      const currentUrl = queue[index++];
      const prev = existingMap[currentUrl];
      const res = await probeSingleUrl(currentUrl);
      const wasLive = Boolean(prev && prev.checked && prev.ok);
      const wentDown = res.ok ? false : wasLive || Boolean(prev && prev.wentDown);
      existingMap[currentUrl] = Object.assign({}, res, {
        prevOk: prev && prev.checked ? prev.ok : null,
        wentDown,
        lastDownAt: !res.ok ? Date.now() : (prev && prev.lastDownAt) || null
      });
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(HEALTH_CONCURRENCY, queue.length); i++) {
    workers.push(worker());
  }
  await Promise.all(workers);
  await saveDeployHealthMap(existingMap);
  return existingMap;
}

async function setRepoArchivedOnGitHub(fullName, archived = true) {
  const settings = await getSettings();
  const token = (settings.token || '').trim();
  if (!token) {
    throw new Error(
      `Add a GitHub Personal Access Token in shelf-git Settings to ${archived ? 'archive' : 'unarchive'} repos.`
    );
  }

  const res = await fetch(`https://api.github.com/repos/${fullName}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ archived: Boolean(archived) })
  });

  if (!res.ok) {
    const txt = await res.text();
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        `Token lacks write permission to ${archived ? 'archive' : 'unarchive'} ${fullName}. Classic tokens need "repo"; fine-grained tokens need "Administration: Read & write".`
      );
    }
    throw new Error(
      `Failed to ${archived ? 'archive' : 'unarchive'} ${fullName} (${res.status}): ${txt.slice(0, 120)}`
    );
  }

  const [owner] = fullName.split('/');
  const key = cacheKeyForUser(owner);
  const cachedObj = await chrome.storage.local.get(key);
  if (cachedObj[key] && Array.isArray(cachedObj[key].repos)) {
    cachedObj[key].repos = cachedObj[key].repos.map((r) =>
      r.fullName === fullName ? Object.assign({}, r, { isArchived: Boolean(archived) }) : r
    );
    await chrome.storage.local.set({ [key]: cachedObj[key] });
  }

  return { ok: true, fullName, archived: Boolean(archived) };
}

function applyAnnotationPatch(annotations, fullName, patch) {
  const existing = annotations[fullName] || {};
  const updated = Object.assign({}, existing, patch || {}, {
    updatedAt: Date.now()
  });
  const hasTier = updated.tier && updated.tier !== 'unset';
  const hasNote = Boolean((updated.note || '').trim());
  const hasCols = Array.isArray(updated.collections) && updated.collections.length > 0;

  if (!hasTier && !hasNote && !hasCols) {
    delete annotations[fullName];
  } else {
    annotations[fullName] = updated;
  }
}

// Background Deploy Monitor Alarm
if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name !== MONITOR_ALARM_NAME) return;
    const settings = await getSettings();
    if (!settings.username || settings.autoCheckDeploys === false) return;
    const key = cacheKeyForUser(settings.username);
    const obj = await chrome.storage.local.get(key);
    const cached = obj[key];
    if (!cached || !Array.isArray(cached.repos)) return;
    const urls = cached.repos.map((r) => r.deployUrl).filter(Boolean);
    if (urls.length > 0) {
      await checkDeploymentUrls(urls, true);
    }
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await getSettings();
  await syncMonitorAlarm(settings.autoCheckDeploys !== false);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case 'GET_REPOS': {
          const data = await getReposForUser(message.username, Boolean(message.forceRefresh));
          const annotations = await getAnnotations();
          const deployHealth = await getDeployHealthMap();
          const settings = await getSettings();
          const backupObj = await chrome.storage.local.get(STORAGE_KEYS.lastBackup);
          sendResponse({
            ok: true,
            data,
            annotations,
            deployHealth,
            hasBackup: Boolean(
              backupObj[STORAGE_KEYS.lastBackup] &&
                (Object.keys(backupObj[STORAGE_KEYS.lastBackup].annotations || {}).length > 0 ||
                  (Array.isArray(backupObj[STORAGE_KEYS.lastBackup].customTags) &&
                    backupObj[STORAGE_KEYS.lastBackup].customTags.length > 0))
            ),
            settings: {
              username: settings.username,
              hasToken: Boolean(settings.token),
              hideNoiseByDefault: Boolean(settings.hideNoiseByDefault),
              autoCheckDeploys: settings.autoCheckDeploys !== false,
              customTags: Array.isArray(settings.customTags) ? settings.customTags : [],
              tagColors:
                settings.tagColors && typeof settings.tagColors === 'object'
                  ? settings.tagColors
                  : {}
            }
          });
          break;
        }

        case 'ENRICH_READMES': {
          const repos = await enrichReadmesForUser(message.username, message.fullNames || []);
          sendResponse({ ok: true, repos });
          break;
        }

        case 'CHECK_DEPLOY_URLS': {
          const deployHealth = await checkDeploymentUrls(message.urls || [], Boolean(message.force));
          sendResponse({ ok: true, deployHealth });
          break;
        }

        case 'UPDATE_ANNOTATION': {
          const annotations = await getAnnotations();
          applyAnnotationPatch(annotations, message.fullName, message.patch);
          await saveAnnotations(annotations);
          sendResponse({ ok: true, annotations });
          break;
        }

        case 'BULK_UPDATE_ANNOTATIONS': {
          const annotations = await getAnnotations();
          const updates = message.updates || [];
          for (const item of updates) {
            if (item && item.fullName) {
              applyAnnotationPatch(annotations, item.fullName, item.patch);
            }
          }
          await saveAnnotations(annotations);
          sendResponse({ ok: true, annotations });
          break;
        }

        case 'IMPORT_ANNOTATIONS': {
          const current = await getAnnotations();
          const merged = Object.assign({}, current, message.annotations || {});
          await saveAnnotations(merged);
          sendResponse({ ok: true, annotations: merged });
          break;
        }

        case 'RESET_ALL_ANNOTATIONS': {
          const current = await getAnnotations();
          const currentSettings = await getSettings();
          const currentTags = Array.isArray(currentSettings.customTags)
            ? currentSettings.customTags
            : [];
          const currentColors =
            currentSettings.tagColors && typeof currentSettings.tagColors === 'object'
              ? currentSettings.tagColors
              : {};
          const hasAny =
            Object.keys(current).length > 0 ||
            currentTags.length > 0 ||
            Object.keys(currentColors).length > 0;
          if (hasAny) {
            await chrome.storage.local.set({
              [STORAGE_KEYS.lastBackup]: {
                savedAt: Date.now(),
                annotations: current,
                customTags: currentTags,
                tagColors: currentColors
              }
            });
          }
          await chrome.storage.local.remove(STORAGE_KEYS.annotations);
          try {
            await chrome.storage.sync.remove(STORAGE_KEYS.annotations);
          } catch {
            // Ignore sync errors
          }
          await saveSettings({ customTags: [], tagColors: {} });
          sendResponse({
            ok: true,
            annotations: {},
            customTags: [],
            tagColors: {},
            hasBackup: hasAny
          });
          break;
        }

        case 'RESTORE_LAST_BACKUP': {
          const obj = await chrome.storage.local.get(STORAGE_KEYS.lastBackup);
          const backup = obj[STORAGE_KEYS.lastBackup];
          if (!backup || !backup.annotations) {
            throw new Error('No pre-reset backup snapshot found.');
          }
          await saveAnnotations(backup.annotations);
          const restoredSettings = {};
          if (Array.isArray(backup.customTags)) {
            restoredSettings.customTags = backup.customTags;
          }
          if (backup.tagColors && typeof backup.tagColors === 'object') {
            restoredSettings.tagColors = backup.tagColors;
          }
          if (Object.keys(restoredSettings).length > 0) {
            await saveSettings(restoredSettings);
          }
          sendResponse({
            ok: true,
            annotations: backup.annotations,
            customTags: backup.customTags || [],
            tagColors: backup.tagColors || {}
          });
          break;
        }

        case 'GET_POPUP_STATE': {
          const settings = await getSettings();
          const annotations = await getAnnotations();
          const deployHealth = await getDeployHealthMap();
          const backupObj = await chrome.storage.local.get(STORAGE_KEYS.lastBackup);
          let cached = null;
          if (settings.username) {
            const key = cacheKeyForUser(settings.username);
            const obj = await chrome.storage.local.get(key);
            cached = obj[key] || null;
          }
          sendResponse({
            ok: true,
            settings: {
              username: settings.username,
              token: settings.token,
              hasToken: Boolean(settings.token),
              hideNoiseByDefault: Boolean(settings.hideNoiseByDefault),
              autoCheckDeploys: settings.autoCheckDeploys !== false,
              customTags: Array.isArray(settings.customTags) ? settings.customTags : [],
              tagColors:
                settings.tagColors && typeof settings.tagColors === 'object'
                  ? settings.tagColors
                  : {}
            },
            annotations,
            deployHealth,
            hasBackup: Boolean(
              backupObj[STORAGE_KEYS.lastBackup] &&
                (Object.keys(backupObj[STORAGE_KEYS.lastBackup].annotations || {}).length > 0 ||
                  (Array.isArray(backupObj[STORAGE_KEYS.lastBackup].customTags) &&
                    backupObj[STORAGE_KEYS.lastBackup].customTags.length > 0))
            ),
            cached
          });
          break;
        }

        case 'SAVE_SETTINGS': {
          const prevSettings = await getSettings();
          const next = await saveSettings(message.settings || {});
          if (
            message.settings &&
            Object.prototype.hasOwnProperty.call(message.settings, 'token') &&
            (prevSettings.token || '') !== (next.token || '')
          ) {
            const all = await chrome.storage.local.get(null);
            const toRemove = Object.keys(all).filter((k) => k.startsWith('repolens_cache_'));
            if (toRemove.length > 0) {
              await chrome.storage.local.remove(toRemove);
            }
          }
          sendResponse({
            ok: true,
            settings: {
              username: next.username,
              hasToken: Boolean(next.token),
              hideNoiseByDefault: Boolean(next.hideNoiseByDefault),
              autoCheckDeploys: next.autoCheckDeploys !== false,
              customTags: Array.isArray(next.customTags) ? next.customTags : [],
              tagColors:
                next.tagColors && typeof next.tagColors === 'object' ? next.tagColors : {}
            }
          });
          break;
        }

        case 'ARCHIVE_REPO': {
          const targetArchived = message.archived !== false;
          const res = await setRepoArchivedOnGitHub(message.fullName, targetArchived);
          sendResponse({ ok: true, result: res });
          break;
        }

        case 'CLEAR_CACHE': {
          const all = await chrome.storage.local.get(null);
          const toRemove = Object.keys(all).filter((k) => k.startsWith('repolens_cache_'));
          if (toRemove.length > 0) {
            await chrome.storage.local.remove(toRemove);
          }
          sendResponse({ ok: true });
          break;
        }

        default:
          sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err && err.message ? err.message : String(err) });
    }
  })();

  return true;
});
