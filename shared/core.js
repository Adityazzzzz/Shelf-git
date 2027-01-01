/**
 * shelf-git Shared Core Engine
 * Pure scoring, README summary extraction, health checks, suggestions,
 * portfolio export, deployment URL extraction, and filtering logic.
 */
(function (root) {
  'use strict';

  const TIERS = {
    core: {
      id: 'core',
      label: 'Important',
      shortLabel: 'Important',
      tone: 'emerald',
      order: 1
    },
    side: {
      id: 'side',
      label: 'Side Project',
      shortLabel: 'Side',
      tone: 'indigo',
      order: 2
    },
    experiment: {
      id: 'experiment',
      label: 'Noise / Test',
      shortLabel: 'Noise',
      tone: 'amber',
      order: 3
    },
    archive: {
      id: 'archive',
      label: 'Archive',
      shortLabel: 'Archive',
      tone: 'slate',
      order: 4
    }
  };

  const TIER_CYCLE = ['unset', 'core', 'side', 'experiment', 'archive'];

  const DEFAULT_COLLECTIONS = [
    'Backend',
    'Frontend',
    'Fullstack',
    'AI / LLM',
    'Hackathon',
    'Learning',
    'CLI / Tools'
  ];

  const DEPLOY_HOST_PATTERNS = [
    /https?:\/\/[a-z0-9.-]+\.vercel\.app(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.netlify\.app(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.github\.io(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.onrender\.com(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.up\.railway\.app(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.pages\.dev(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.fly\.dev(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.herokuapp\.com(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.web\.app(?:\/[^\s)"'<>]*)?/i,
    /https?:\/\/[a-z0-9.-]+\.firebaseapp\.com(?:\/[^\s)"'<>]*)?/i
  ];

  function normalizeHttpUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let candidate = raw.trim();
    if (!candidate) return null;
    if (!/^https?:\/\//i.test(candidate)) {
      if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(candidate)) {
        candidate = 'https://' + candidate;
      } else {
        return null;
      }
    }
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      if (
        (parsed.hostname === 'github.com' || parsed.hostname === 'www.github.com') &&
        !parsed.hostname.endsWith('.github.io')
      ) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  }

  function extractDeployUrl(repo) {
    const fromHomepage = normalizeHttpUrl(repo.homepageUrl || repo.homepage);
    if (fromHomepage) return fromHomepage;

    const textSources = [repo.description || '', repo.readmeSnippet || ''];
    for (const source of textSources) {
      if (!source) continue;
      for (const pattern of DEPLOY_HOST_PATTERNS) {
        const match = source.match(pattern);
        if (match && match[0]) {
          const clean = normalizeHttpUrl(match[0].replace(/[.,;!?]+$/, ''));
          if (clean) return clean;
        }
      }
    }
    return null;
  }

  /**
   * Extracts the first meaningful human-readable line from a README markdown string.
   * Skips badges, images, HTML tags, dividers, and headings that just repeat the repo name.
   * @param {string} markdown
   * @param {string} repoName
   * @returns {string}
   */
  function extractReadmeSummary(markdown, repoName = '') {
    if (!markdown || typeof markdown !== 'string') return '';
    const cleanRepo = repoName.toLowerCase().replace(/[-_]/g, ' ').trim();
    const lines = markdown.split(/\r?\n/);
    let inCodeBlock = false;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('```')) {
        inCodeBlock = !inCodeBlock;
        continue;
      }
      if (inCodeBlock) continue;

      // Skip markdown badges/images, HTML comments/tags, horizontal rules, blockquotes with only symbols
      if (/^(\[!\[|!\[|<|---|===|\*\*\*|<!--)/.test(trimmed)) continue;
      if (/^[-*_]{3,}$/.test(trimmed)) continue;

      // Strip markdown formatting
      let text = trimmed
        .replace(/^#+\s*/, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/[`*_~>]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!text || text.length < 12) continue;

      // Skip a title heading that merely repeats the repo name
      const normalizedText = text.toLowerCase().replace(/[-_]/g, ' ').trim();
      if (rawLine.trim().startsWith('#') && cleanRepo && (normalizedText === cleanRepo || normalizedText.length < 22)) {
        continue;
      }

      if (text.length > 180) {
        text = text.slice(0, 177).trimEnd() + '...';
      }
      return text;
    }

    return '';
  }

  /**
   * Produces a clean plain-text README preview (up to ~600 chars) for Triage Mode.
   * @param {string} markdown
   * @returns {string}
   */
  function extractReadmePreview(markdown) {
    if (!markdown || typeof markdown !== 'string') return '';
    const cleaned = [];
    let inCodeBlock = false;

    for (const rawLine of markdown.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (trimmed.startsWith('```')) {
        inCodeBlock = !inCodeBlock;
        continue;
      }
      if (inCodeBlock) continue;
      if (!trimmed) {
        if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '') {
          cleaned.push('');
        }
        continue;
      }
      if (/^(\[!\[|!\[|<img|<div|<p align|---|===|<!--)/.test(trimmed)) continue;

      const text = trimmed
        .replace(/^#+\s*/, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[*_~]/g, '')
        .trim();

      if (text) cleaned.push(text);
      if (cleaned.join('\n').length >= 620) break;
    }

    const out = cleaned.join('\n').trim();
    return out.length > 620 ? out.slice(0, 617).trimEnd() + '...' : out;
  }

  function daysBetween(startIso, endIso) {
    if (!startIso || !endIso) return 0;
    const start = Date.parse(startIso);
    const end = Date.parse(endIso);
    if (Number.isNaN(start) || Number.isNaN(end)) return 0;
    return Math.max(0, Math.round((end - start) / (1000 * 60 * 60 * 24)));
  }

  /**
   * Computes a fairer signal score (0-100) emphasizing active commit days,
   * original work, real commits, and deployments while keeping stars/forks modest.
   * @param {object} repo
   */
  function analyzeRepoSignal(repo) {
    const reasons = [];
    const createdAt = repo.createdAt || repo.created_at;
    const pushedAt = repo.pushedAt || repo.pushed_at || createdAt;
    const buildSpanDays = daysBetween(createdAt, pushedAt);
    const createdYear = createdAt ? new Date(createdAt).getFullYear() : new Date().getFullYear();

    const isFork = Boolean(repo.isFork ?? repo.fork);
    const isArchived = Boolean(repo.isArchived ?? repo.archived);
    const stars = Number(repo.stargazerCount ?? repo.stargazers_count ?? 0);
    const forks = Number(repo.forkCount ?? repo.forks_count ?? 0);
    const commitCount = repo.commitCount != null ? Number(repo.commitCount) : null;
    const activeCommitDays = repo.activeCommitDays != null ? Number(repo.activeCommitDays) : null;
    const userCommitCount = repo.userCommitCount != null ? Number(repo.userCommitCount) : null;
    const diskKb = Number(repo.diskUsage ?? repo.size ?? 0);
    const hasDescription = Boolean((repo.description || '').trim());
    const deployUrl = repo.deployUrl || extractDeployUrl(repo);
    const topicsCount = Array.isArray(repo.topics) ? repo.topics.length : 0;
    const hasReadme = Boolean(repo.hasReadme || (repo.readmeSnippet && repo.readmeSnippet.length > 40));

    let score = 18;

    if (isFork) {
      if (userCommitCount !== null) {
        if (userCommitCount === 0) {
          score -= 26;
          reasons.push('Untouched fork (0 commits by you)');
        } else {
          score += Math.min(24, userCommitCount * 3);
          reasons.push(`Active fork (${userCommitCount} commits by you)`);
        }
      } else if (buildSpanDays <= 1) {
        score -= 22;
        reasons.push('Likely untouched fork');
      } else {
        score += 4;
        reasons.push('Fork with later activity');
      }
    } else {
      score += 18;
      reasons.push('Original repository');
    }

    if (deployUrl) {
      score += 20;
      reasons.push('Has deployment URL');
    }

    // Prefer real active commit days when available (from GraphQL commit history)
    if (activeCommitDays !== null) {
      if (activeCommitDays >= 15) {
        score += 24;
        reasons.push(`${activeCommitDays} active commit days`);
      } else if (activeCommitDays >= 5) {
        score += 15;
        reasons.push(`${activeCommitDays} active commit days`);
      } else if (activeCommitDays >= 2) {
        score += 7;
        reasons.push(`${activeCommitDays} active commit days`);
      } else if (activeCommitDays <= 1 && !isFork) {
        score -= 6;
        reasons.push('Single-day commit activity');
      }
    } else if (buildSpanDays >= 14 && !isFork) {
      // Without token commit dates, avoid over-rewarding a stale gap; give modest credit
      score += 6;
      reasons.push('Multi-week activity window');
    } else if (buildSpanDays <= 1 && !isFork) {
      score -= 6;
    }

    if (commitCount !== null) {
      if (commitCount >= 40) {
        score += 16;
        reasons.push(`${commitCount} commits`);
      } else if (commitCount >= 12) {
        score += 10;
        reasons.push(`${commitCount} commits`);
      } else if (commitCount >= 5) {
        score += 5;
      } else if (commitCount <= 2) {
        score -= 10;
        reasons.push('Minimal commit history');
      }
    }

    // Modest weight for popularity so solo important projects aren't buried
    if (stars >= 10) {
      score += 8;
      reasons.push(`${stars} stars`);
    } else if (stars >= 2) {
      score += 5;
    } else if (stars === 1) {
      score += 2;
    }

    if (forks >= 1) {
      score += Math.min(4, forks * 2);
    }

    if (diskKb >= 400) score += 6;
    else if (diskKb > 0 && diskKb < 15) score -= 5;

    if (hasDescription) score += 5;
    if (topicsCount > 0) score += 4;
    if (hasReadme) score += 5;
    if (isArchived) score -= 12;

    score = Math.max(0, Math.min(100, score));

    let classification = 'side';
    if (isFork) {
      const untouched =
        userCommitCount !== null ? userCommitCount === 0 : buildSpanDays <= 1 && !deployUrl;
      classification = untouched ? 'untouched_fork' : 'active_fork';
    } else if (score >= 58) {
      classification = 'flagship';
    } else if (score >= 34) {
      classification = 'side';
    } else {
      classification = 'light';
    }

    return {
      score,
      classification,
      buildSpanDays,
      activeCommitDays,
      createdYear,
      reasons
    };
  }

  function normalizeRepo(raw, sourceType) {
    let normalized;
    if (sourceType === 'graphql') {
      const topics =
        raw.repositoryTopics && Array.isArray(raw.repositoryTopics.nodes)
          ? raw.repositoryTopics.nodes.map((n) => n.topic && n.topic.name).filter(Boolean)
          : [];
      const readmeText = raw.object && typeof raw.object.text === 'string' ? raw.object.text : '';
      const historyObj =
        raw.defaultBranchRef &&
        raw.defaultBranchRef.target &&
        raw.defaultBranchRef.target.history
          ? raw.defaultBranchRef.target.history
          : null;
      const commitCount = historyObj ? historyObj.totalCount : null;
      let activeCommitDays = null;
      let activityBuckets = null;
      if (historyObj && Array.isArray(historyObj.nodes) && historyObj.nodes.length > 0) {
        const daySet = new Set();
        const timestamps = [];
        for (const c of historyObj.nodes) {
          if (c && c.committedDate) {
            daySet.add(c.committedDate.slice(0, 10));
            const ts = Date.parse(c.committedDate);
            if (!Number.isNaN(ts)) timestamps.push(ts);
          }
        }
        activeCommitDays = daySet.size;
        if (timestamps.length > 0) {
          const minTs = Math.min(...timestamps);
          const maxTs = Math.max(...timestamps);
          const span = Math.max(1, maxTs - minTs);
          const counts = [0, 0, 0, 0, 0, 0];
          for (const ts of timestamps) {
            const idx = Math.min(5, Math.floor(((ts - minTs) / span) * 6));
            counts[idx] += 1;
          }
          activityBuckets = counts.map((cnt) => {
            if (cnt === 0) return 0;
            if (cnt <= 1) return 1;
            if (cnt <= 3) return 2;
            if (cnt <= 7) return 3;
            return 4;
          });
        }
      }

      normalized = {
        id: String(raw.databaseId || raw.id),
        name: raw.name,
        fullName: raw.nameWithOwner,
        owner: raw.owner && raw.owner.login ? raw.owner.login : '',
        url: raw.url,
        defaultBranch: raw.defaultBranchRef ? raw.defaultBranchRef.name : 'main',
        description: raw.description || '',
        homepageUrl: raw.homepageUrl || '',
        isFork: Boolean(raw.isFork),
        isPrivate: Boolean(raw.isPrivate),
        isArchived: Boolean(raw.isArchived),
        parentFullName: raw.parent ? raw.parent.nameWithOwner : null,
        language: raw.primaryLanguage ? raw.primaryLanguage.name : null,
        languageColor: raw.primaryLanguage ? raw.primaryLanguage.color : null,
        stars: Number(raw.stargazerCount || 0),
        forks: Number(raw.forkCount || 0),
        diskUsage: Number(raw.diskUsage || 0),
        createdAt: raw.createdAt,
        pushedAt: raw.pushedAt,
        updatedAt: raw.updatedAt,
        commitCount,
        activeCommitDays,
        activityBuckets,
        topics,
        hasReadme: readmeText.trim().length > 0,
        readmeSnippet: readmeText.slice(0, 1600),
        readmeSummary: extractReadmeSummary(readmeText, raw.name),
        readmePreview: extractReadmePreview(readmeText)
      };
    } else {
      normalized = {
        id: String(raw.id),
        name: raw.name,
        fullName: raw.full_name,
        owner: raw.owner ? raw.owner.login : '',
        url: raw.html_url,
        defaultBranch: raw.default_branch || 'main',
        description: raw.description || '',
        homepageUrl: raw.homepage || '',
        isFork: Boolean(raw.fork),
        isPrivate: Boolean(raw.private),
        isArchived: Boolean(raw.archived),
        parentFullName: raw.parent ? raw.parent.full_name : null,
        language: raw.language || null,
        languageColor: null,
        stars: Number(raw.stargazers_count || 0),
        forks: Number(raw.forks_count || 0),
        diskUsage: Number(raw.size || 0),
        createdAt: raw.created_at,
        pushedAt: raw.pushed_at,
        updatedAt: raw.updated_at,
        commitCount: null,
        activeCommitDays: null,
        activityBuckets: null,
        topics: Array.isArray(raw.topics) ? raw.topics : [],
        hasReadme: Boolean(raw.readmeSnippet && raw.readmeSnippet.length > 0),
        readmeSnippet: raw.readmeSnippet || '',
        readmeSummary: raw.readmeSummary || '',
        readmePreview: raw.readmePreview || ''
      };
    }

    normalized.deployUrl = extractDeployUrl(normalized);
    const signal = analyzeRepoSignal(normalized);
    normalized.signalScore = signal.score;
    normalized.classification = signal.classification;
    normalized.buildSpanDays = signal.buildSpanDays;
    normalized.activeCommitDays = signal.activeCommitDays;
    normalized.createdYear = signal.createdYear;
    normalized.signalReasons = signal.reasons;

    return normalized;
  }

  function nextTier(current) {
    const idx = TIER_CYCLE.indexOf(current || 'unset');
    if (idx === -1 || idx === TIER_CYCLE.length - 1) return TIER_CYCLE[0];
    return TIER_CYCLE[idx + 1];
  }

  function filterAndSortRepos(repos, state, annotations, deployHealth) {
    const {
      filter = 'all',
      year = 'all',
      language = 'all',
      status = 'all',
      collection = 'all',
      query = '',
      hideNoise = false,
      sort = 'signal'
    } = state || {};

    const q = (query || '').trim().toLowerCase();

    const filtered = repos.filter((repo) => {
      const ann = (annotations && annotations[repo.fullName]) || {};
      const tier = ann.tier || 'unset';
      const note = (ann.note || '').toLowerCase();
      const repoCollections = Array.isArray(ann.collections) ? ann.collections : [];
      const health = repo.deployUrl && deployHealth ? deployHealth[repo.deployUrl] : null;

      if (hideNoise && filter !== 'forks' && filter !== 'archive' && filter !== 'archived' && status !== 'archived') {
        if (repo.classification === 'untouched_fork' || repo.isArchived || tier === 'archive' || tier === 'experiment') {
          return false;
        }
        if (repo.classification === 'light' && tier === 'unset' && !repo.deployUrl) {
          return false;
        }
      }

      if (status === 'archived' && !repo.isArchived) return false;
      if (status === 'active' && repo.isArchived) return false;

      if (filter === 'archived') {
        if (!repo.isArchived) return false;
      } else if (filter === 'important') {
        if (tier !== 'core') return false;
      } else if (filter === 'side') {
        if (tier !== 'side') return false;
      } else if (filter === 'experiment') {
        if (tier !== 'experiment') return false;
      } else if (filter === 'untagged') {
        if (tier !== 'unset') return false;
      } else if (filter && filter.startsWith('tag:')) {
        const targetTag = filter.slice(4);
        if (!repoCollections.includes(targetTag)) return false;
      } else if (filter === 'real') {
        if (repo.classification === 'untouched_fork' || repo.classification === 'light') {
          if (tier !== 'core' && tier !== 'side') return false;
        }
      } else if (filter === 'live') {
        if (!repo.deployUrl) return false;
        if (health && health.checked && !health.ok) return false;
      } else if (filter === 'dead_deploy') {
        if (!repo.deployUrl || !health || !health.checked || health.ok) return false;
      } else if (filter === 'went_down') {
        if (!repo.deployUrl || !health || !health.wentDown) return false;
      } else if (filter === 'forks') {
        if (repo.classification !== 'untouched_fork' && !repo.isFork) return false;
      } else if (filter === 'archive') {
        if (tier !== 'archive' && repo.classification !== 'untouched_fork' && !repo.isArchived) {
          return false;
        }
      }

      if (year !== 'all' && String(repo.createdYear) !== String(year)) {
        return false;
      }

      if (language !== 'all' && (repo.language || 'Other') !== language) {
        return false;
      }

      if (collection !== 'all' && !repoCollections.includes(collection)) {
        return false;
      }

      if (q) {
        const haystack = [
          repo.name,
          repo.description,
          repo.readmeSummary,
          repo.language,
          repo.deployUrl,
          note,
          ...repoCollections,
          ...(repo.topics || [])
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const tierWeight = (repo) => {
      const ann = annotations && annotations[repo.fullName];
      const tier = ann && ann.tier ? ann.tier : 'unset';
      if (tier === 'core') return 100;
      if (tier === 'side') return 40;
      if (tier === 'experiment') return -15;
      if (tier === 'archive') return -60;
      return 0;
    };

    return filtered.slice().sort((a, b) => {
      if (sort === 'signal') {
        const diff = b.signalScore + tierWeight(b) - (a.signalScore + tierWeight(a));
        if (diff !== 0) return diff;
        return Date.parse(b.pushedAt || 0) - Date.parse(a.pushedAt || 0);
      }
      if (sort === 'newest_created') {
        return Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0);
      }
      if (sort === 'oldest_created') {
        return Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0);
      }
      if (sort === 'commits') {
        const diff = (b.commitCount || 0) - (a.commitCount || 0);
        if (diff !== 0) return diff;
        return (b.signalScore || 0) - (a.signalScore || 0);
      }
      if (sort === 'pushed') {
        return Date.parse(b.pushedAt || 0) - Date.parse(a.pushedAt || 0);
      }
      return 0;
    });
  }

  function computeSummary(repos, annotations, deployHealth) {
    const yearMap = {};
    const collectionSet = new Set();
    const collectionCounts = {};
    const tierCounts = { core: 0, side: 0, experiment: 0, archive: 0 };
    let importantCount = 0;
    let taggedReposCount = 0;
    let untaggedCount = 0;
    let realBuildsCount = 0;
    let untouchedForksCount = 0;
    let archivedCount = 0;
    let deployedCount = 0;
    let liveCount = 0;
    let deadDeployCount = 0;
    let wentDownCount = 0;
    let hasCommitData = false;

    for (const repo of repos) {
      if (repo.commitCount !== null && repo.commitCount !== undefined) {
        hasCommitData = true;
      }

      const ann = (annotations && annotations[repo.fullName]) || {};
      const tier = ann.tier || 'unset';

      if (tierCounts[tier] !== undefined) {
        tierCounts[tier] += 1;
      }

      const hasCustomTag = Array.isArray(ann.collections) && ann.collections.length > 0;
      if (hasCustomTag) {
        for (const c of ann.collections) {
          if (c) {
            collectionSet.add(c);
            collectionCounts[c] = (collectionCounts[c] || 0) + 1;
          }
        }
      }

      if (hasCustomTag || tier !== 'unset') {
        taggedReposCount += 1;
      }

      if (tier === 'core') {
        importantCount += 1;
      }
      if (tier === 'unset' && !hasCustomTag) {
        untaggedCount += 1;
      }
      if (repo.isArchived) {
        archivedCount += 1;
      }
      if (repo.classification === 'untouched_fork') {
        untouchedForksCount += 1;
      } else if (repo.classification !== 'light' || tier === 'core' || tier === 'side') {
        realBuildsCount += 1;
      }

      if (repo.deployUrl) {
        deployedCount += 1;
        const h = deployHealth && deployHealth[repo.deployUrl];
        if (h && h.checked) {
          if (h.ok) liveCount += 1;
          else deadDeployCount += 1;
          if (h.wentDown) wentDownCount += 1;
        }
      }

      const yr = String(repo.createdYear || 'Unknown');
      yearMap[yr] = (yearMap[yr] || 0) + 1;
    }

    const years = Object.keys(yearMap)
      .filter((y) => y !== 'Unknown')
      .sort((a, b) => Number(b) - Number(a))
      .map((y) => ({ year: y, count: yearMap[y] }));

    return {
      total: repos.length,
      importantCount,
      taggedReposCount,
      untaggedCount,
      tierCounts,
      collectionCounts,
      realBuildsCount,
      untouchedForksCount,
      archivedCount,
      deployedCount,
      liveCount,
      deadDeployCount,
      wentDownCount,
      hasCommitData,
      collections: Array.from(collectionSet).sort(),
      years
    };
  }

  function pickForgottenGems(repos, annotations, nowMs = Date.now()) {
    const cutoffMs = 180 * 24 * 60 * 60 * 1000;
    const candidates = repos.filter((repo) => {
      const ann = annotations && annotations[repo.fullName];
      if (ann && ann.tier && ann.tier !== 'unset') return false;
      if (ann && Array.isArray(ann.collections) && ann.collections.length > 0) return false;
      if (repo.classification === 'untouched_fork') return false;
      if (repo.isArchived) return false;
      const createdMs = Date.parse(repo.createdAt || '');
      if (Number.isNaN(createdMs)) return false;
      return nowMs - createdMs >= cutoffMs && (repo.signalScore >= 36 || Boolean(repo.deployUrl));
    });

    return candidates.sort((a, b) => b.signalScore - a.signalScore);
  }

  /**
   * Evaluates repository health hygiene (description, README, topics, live deploy).
   * @param {object} repo
   * @param {object} deployHealth
   * @returns {{ missingDescription: boolean, missingReadme: boolean, missingTopics: boolean, missingDeploy: boolean, deployDown: boolean, issues: string[], passed: number, total: number }}
   */
  function evaluateRepoHealth(repo, deployHealth) {
    const missingDescription = !(repo.description || '').trim();
    const missingReadme = !repo.hasReadme;
    const missingTopics = !Array.isArray(repo.topics) || repo.topics.length === 0;
    const missingDeploy = !repo.deployUrl;
    const health = repo.deployUrl && deployHealth ? deployHealth[repo.deployUrl] : null;
    const deployDown = Boolean(repo.deployUrl && health && health.checked && !health.ok);

    const issues = [];
    if (missingDescription) issues.push('Missing description');
    if (missingReadme) issues.push('Missing README');
    if (missingTopics) issues.push('No topics');
    if (missingDeploy) issues.push('No live link');
    else if (deployDown) issues.push('Deploy unreachable');

    const total = 4;
    const passed =
      (missingDescription ? 0 : 1) +
      (missingReadme ? 0 : 1) +
      (missingTopics ? 0 : 1) +
      (missingDeploy || deployDown ? 0 : 1);

    return {
      missingDescription,
      missingReadme,
      missingTopics,
      missingDeploy,
      deployDown,
      issues,
      passed,
      total
    };
  }

  /**
   * Proposes smart tier tags for untagged repos based on signal score and fork status.
   * @param {Array<object>} repos
   * @param {object} annotations
   * @returns {Array<{ repo: object, suggestedTier: string, reason: string }>}
   */
  function suggestTagsForRepos(repos, annotations) {
    const suggestions = [];
    for (const repo of repos) {
      const ann = (annotations && annotations[repo.fullName]) || {};
      if (ann.tier && ann.tier !== 'unset') continue;
      if (repo.isArchived) continue;

      if (repo.classification === 'untouched_fork') {
        suggestions.push({
          repo,
          suggestedTier: 'archive',
          reason: 'Untouched fork'
        });
      } else if (repo.classification === 'light' && !repo.deployUrl) {
        suggestions.push({
          repo,
          suggestedTier: 'experiment',
          reason: `Low signal (${repo.signalScore}) with no deploy URL`
        });
      } else if (repo.signalScore >= 60) {
        suggestions.push({
          repo,
          suggestedTier: 'core',
          reason: `High signal (${repo.signalScore})`
        });
      } else if (repo.signalScore >= 38) {
        suggestions.push({
          repo,
          suggestedTier: 'side',
          reason: `Moderate signal (${repo.signalScore})`
        });
      }
    }
    return suggestions;
  }

  /**
   * Finds cleanup candidates (old untouched forks or tiny tests) for explicit user review.
   * @param {Array<object>} repos
   * @param {object} annotations
   * @param {object} deployHealth
   */
  function getCleanupCandidates(repos, annotations, deployHealth) {
    return repos
      .filter((repo) => {
        if (repo.isArchived) return false;
        const ann = (annotations && annotations[repo.fullName]) || {};
        if (ann.tier === 'core' || ann.tier === 'side') return false;
        if (Array.isArray(ann.collections) && ann.collections.length > 0) return false;
        if (ann.tier === 'archive' || ann.tier === 'experiment') return true;
        if (repo.classification === 'untouched_fork') return true;
        if (repo.classification === 'light' && !repo.deployUrl) return true;
        const h = repo.deployUrl && deployHealth ? deployHealth[repo.deployUrl] : null;
        if (h && h.checked && !h.ok && repo.signalScore < 40) return true;
        return false;
      })
      .sort((a, b) => a.signalScore - b.signalScore);
  }

  /**
   * Generates GitHub Profile README Markdown or Resume Bullets from selected repos.
   * @param {Array<object>} repos
   * @param {object} annotations
   * @param {'readme'|'resume'} format
   * @returns {string}
   */
  function generatePortfolioExport(repos, annotations, format = 'readme') {
    if (!repos || repos.length === 0) return '';

    if (format === 'resume') {
      return repos
        .map((repo) => {
          const ann = (annotations && annotations[repo.fullName]) || {};
          const summary =
            (ann.note || '').trim() ||
            (repo.description || '').trim() ||
            (repo.readmeSummary || '').trim() ||
            'Built and deployed software project';
          const tech = [repo.language, ...(repo.topics || []).slice(0, 3)]
            .filter(Boolean)
            .join(', ');
          const links = [repo.deployUrl ? `Live: ${repo.deployUrl}` : null, `Code: ${repo.url}`]
            .filter(Boolean)
            .join(' | ');
          return `- **${repo.name}**${tech ? ` (${tech})` : ''}: ${summary}. [${links}]`;
        })
        .join('\n');
    }

    const lines = [
      '### Featured Projects',
      '',
      '| Project | What It Does | Stack | Links |',
      '| --- | --- | --- | --- |'
    ];

    for (const repo of repos) {
      const ann = (annotations && annotations[repo.fullName]) || {};
      const summary = (
        (ann.note || '').trim() ||
        (repo.description || '').trim() ||
        (repo.readmeSummary || '').trim() ||
        '—'
      ).replace(/\|/g, '\\|');
      const stack = repo.language || '—';
      const linkParts = [`[Repo](${repo.url})`];
      if (repo.deployUrl) linkParts.unshift(`[Live](${repo.deployUrl})`);
      lines.push(`| **${repo.name}** | ${summary} | ${stack} | ${linkParts.join(' · ')} |`);
    }

    return lines.join('\n');
  }

  /**
   * Computes a 0-4 GitHub-green work intensity level for a repository.
   * @param {object} repo
   * @returns {0|1|2|3|4}
   */
  function computeWorkLevel(repo) {
    if (repo.classification === 'untouched_fork') return 0;
    if (repo.activeCommitDays !== null && repo.activeCommitDays !== undefined) {
      if (repo.activeCommitDays >= 20) return 4;
      if (repo.activeCommitDays >= 10) return 3;
      if (repo.activeCommitDays >= 4) return 2;
      if (repo.activeCommitDays >= 1) return 1;
      return 0;
    }
    const score = Number(repo.signalScore || 0);
    if (score >= 68) return 4;
    if (score >= 52) return 3;
    if (score >= 36) return 2;
    if (score >= 22) return 1;
    return 0;
  }

  /**
   * Returns 6 intensity levels (0-4) representing effort across a repository.
   * @param {object} repo
   * @returns {number[]}
   */
  function computeActivityBuckets(repo) {
    if (Array.isArray(repo.activityBuckets) && repo.activityBuckets.length === 6) {
      return repo.activityBuckets;
    }
    const level = computeWorkLevel(repo);
    if (level === 0) return [0, 0, 0, 0, 0, 0];
    const score = Number(repo.signalScore || 0);
    const filled = Math.max(1, Math.min(6, Math.round((score / 100) * 6)));
    const blocks = [];
    for (let i = 0; i < 6; i++) {
      if (i < filled) {
        const step = Math.min(4, Math.max(1, Math.ceil(((i + 1) / filled) * level)));
        blocks.push(step);
      } else {
        blocks.push(0);
      }
    }
    return blocks;
  }

  /**
   * Paginates an array cleanly and clamps out-of-range pages.
   * @param {Array<any>} items
   * @param {number} page
   * @param {number|'all'} pageSize
   */
  function paginateItems(items, page = 1, pageSize = 15) {
    const total = Array.isArray(items) ? items.length : 0;
    if (total === 0) {
      return {
        pageItems: [],
        page: 1,
        pageSize,
        total: 0,
        totalPages: 1,
        startIndex: 0,
        endIndex: 0
      };
    }

    if (pageSize === 'all' || Number(pageSize) <= 0) {
      return {
        pageItems: items,
        page: 1,
        pageSize: 'all',
        total,
        totalPages: 1,
        startIndex: 0,
        endIndex: total
      };
    }

    const size = Math.max(1, Number(pageSize) || 15);
    const totalPages = Math.max(1, Math.ceil(total / size));
    const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
    const startIndex = (safePage - 1) * size;
    const endIndex = Math.min(total, startIndex + size);

    return {
      pageItems: items.slice(startIndex, endIndex),
      page: safePage,
      pageSize: size,
      total,
      totalPages,
      startIndex,
      endIndex
    };
  }

  const exported = {
    TIERS,
    TIER_CYCLE,
    DEFAULT_COLLECTIONS,
    normalizeHttpUrl,
    extractDeployUrl,
    extractReadmeSummary,
    extractReadmePreview,
    analyzeRepoSignal,
    normalizeRepo,
    nextTier,
    filterAndSortRepos,
    computeSummary,
    computeWorkLevel,
    computeActivityBuckets,
    paginateItems,
    pickForgottenGems,
    evaluateRepoHealth,
    suggestTagsForRepos,
    getCleanupCandidates,
    generatePortfolioExport
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  root.ShelfGitCore = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
