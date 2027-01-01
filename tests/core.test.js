const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../shared/core.js');

test('extractDeployUrl prioritizes homepage and extracts PaaS URLs from description/README', () => {
  assert.equal(
    Core.extractDeployUrl({ homepage: 'myapp.vercel.app' }),
    'https://myapp.vercel.app/'
  );
  assert.equal(
    Core.extractDeployUrl({
      homepage: 'https://github.com/user/repo',
      description: 'Live demo at https://cool-tool.netlify.app/app!'
    }),
    'https://cool-tool.netlify.app/app'
  );
  assert.equal(
    Core.extractDeployUrl({
      description: 'Just a library',
      readmeSnippet: 'Try it here: https://api-service.onrender.com/docs'
    }),
    'https://api-service.onrender.com/docs'
  );
  assert.equal(Core.extractDeployUrl({ description: 'No links' }), null);
});

test('analyzeRepoSignal separates flagship builds from untouched forks and light tests', () => {
  const flagship = Core.normalizeRepo(
    {
      id: 1,
      name: 'invoice-ai',
      nameWithOwner: 'dev/invoice-ai',
      owner: { login: 'dev' },
      url: 'https://github.com/dev/invoice-ai',
      description: 'Automated invoice parser',
      homepageUrl: 'https://invoice-ai.vercel.app',
      isFork: false,
      stargazerCount: 14,
      forkCount: 2,
      diskUsage: 1200,
      createdAt: '2022-05-01T00:00:00Z',
      pushedAt: '2022-07-15T00:00:00Z',
      defaultBranchRef: { target: { history: { totalCount: 64 } } },
      object: { text: '# Invoice AI\nFull production deployment guide and architecture.' }
    },
    'graphql'
  );

  const untouchedFork = Core.normalizeRepo(
    {
      id: 2,
      name: 'awesome-react',
      full_name: 'dev/awesome-react',
      owner: { login: 'dev' },
      html_url: 'https://github.com/dev/awesome-react',
      fork: true,
      stargazers_count: 0,
      forks_count: 0,
      size: 120,
      created_at: '2023-03-10T10:00:00Z',
      pushed_at: '2023-03-10T10:01:00Z'
    },
    'rest'
  );

  assert.equal(flagship.classification, 'flagship');
  assert.ok(flagship.signalScore >= 70);
  assert.equal(flagship.createdYear, 2022);

  assert.equal(untouchedFork.classification, 'untouched_fork');
  assert.ok(untouchedFork.signalScore < flagship.signalScore);
});

test('filterAndSortRepos filters by noise, year, live deploy, and private note text', () => {
  const repos = [
    Core.normalizeRepo(
      {
        id: 1,
        name: 'billing-app',
        full_name: 'dev/billing-app',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/billing-app',
        homepage: 'https://billing.vercel.app',
        description: 'SaaS billing',
        fork: false,
        stargazers_count: 5,
        size: 900,
        created_at: '2022-04-01T00:00:00Z',
        pushed_at: '2022-06-01T00:00:00Z',
        language: 'TypeScript'
      },
      'rest'
    ),
    Core.normalizeRepo(
      {
        id: 2,
        name: 'forked-lib',
        full_name: 'dev/forked-lib',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/forked-lib',
        fork: true,
        size: 50,
        created_at: '2024-01-01T00:00:00Z',
        pushed_at: '2024-01-01T00:05:00Z'
      },
      'rest'
    )
  ];

  const annotations = {
    'dev/billing-app': { tier: 'core', note: 'Used Stripe webhooks for client' }
  };
  const deployHealth = {
    'https://billing.vercel.app/': { checked: true, ok: true, status: 200 }
  };

  const noNoise = Core.filterAndSortRepos(
    repos,
    { hideNoise: true },
    annotations,
    deployHealth
  );
  assert.equal(noNoise.length, 1);
  assert.equal(noNoise[0].name, 'billing-app');

  const byNote = Core.filterAndSortRepos(
    repos,
    { query: 'stripe webhooks' },
    annotations,
    deployHealth
  );
  assert.equal(byNote.length, 1);
  assert.equal(byNote[0].name, 'billing-app');

  const byYear = Core.filterAndSortRepos(
    repos,
    { year: '2022' },
    annotations,
    deployHealth
  );
  assert.equal(byYear.length, 1);
});

test('pickForgottenGems resurfaces older untagged high-signal repos', () => {
  const repos = [
    Core.normalizeRepo(
      {
        id: 10,
        name: 'old-gem',
        full_name: 'dev/old-gem',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/old-gem',
        homepage: 'https://old-gem.vercel.app',
        fork: false,
        size: 800,
        created_at: '2021-06-01T00:00:00Z',
        pushed_at: '2021-09-01T00:00:00Z'
      },
      'rest'
    ),
    Core.normalizeRepo(
      {
        id: 11,
        name: 'already-tagged',
        full_name: 'dev/already-tagged',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/already-tagged',
        homepage: 'https://tagged.vercel.app',
        fork: false,
        size: 800,
        created_at: '2021-06-01T00:00:00Z',
        pushed_at: '2021-09-01T00:00:00Z'
      },
      'rest'
    )
  ];

  const gems = Core.pickForgottenGems(
    repos,
    { 'dev/already-tagged': { tier: 'core' } },
    Date.parse('2026-12-31T00:00:00Z')
  );

  assert.equal(gems.length, 1);
  assert.equal(gems[0].name, 'old-gem');
});

test('computeSummary and untagged filter reflect fresh-start manual tagging', () => {
  const repos = [
    Core.normalizeRepo(
      {
        id: 21,
        name: 'flagship-untagged',
        full_name: 'dev/flagship-untagged',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/flagship-untagged',
        homepage: 'https://flagship.vercel.app',
        fork: false,
        stargazers_count: 12,
        size: 1000,
        created_at: '2023-01-01T00:00:00Z',
        pushed_at: '2023-04-01T00:00:00Z'
      },
      'rest'
    ),
    Core.normalizeRepo(
      {
        id: 22,
        name: 'tagged-core',
        full_name: 'dev/tagged-core',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/tagged-core',
        fork: false,
        size: 500,
        created_at: '2024-01-01T00:00:00Z',
        pushed_at: '2024-02-01T00:00:00Z'
      },
      'rest'
    )
  ];

  const resetSummary = Core.computeSummary(repos, {}, {});
  assert.equal(resetSummary.importantCount, 0);
  assert.equal(resetSummary.untaggedCount, 2);

  const taggedSummary = Core.computeSummary(repos, { 'dev/tagged-core': { tier: 'core' } }, {});
  assert.equal(taggedSummary.importantCount, 1);
  assert.equal(taggedSummary.untaggedCount, 1);

  const untaggedOnly = Core.filterAndSortRepos(
    repos,
    { filter: 'untagged' },
    { 'dev/tagged-core': { tier: 'core' } },
    {}
  );
  assert.equal(untaggedOnly.length, 1);
  assert.equal(untaggedOnly[0].name, 'flagship-untagged');
});

test('extractReadmeSummary skips badges, title headings, and code blocks to grab real summary', () => {
  const md = [
    '# LLM-Brain',
    '[![Build](https://img.shields.io/badge/build-passing-green)]()',
    '```bash',
    'npm install llm-brain',
    '```',
    'A local memory layer that indexes markdown notes and codebases for fast retrieval.'
  ].join('\n');

  assert.equal(
    Core.extractReadmeSummary(md, 'LLM-Brain'),
    'A local memory layer that indexes markdown notes and codebases for fast retrieval.'
  );
});

test('activeCommitDays rewards steady work fairly over idle time gaps or stars', () => {
  const steadySolo = Core.normalizeRepo(
    {
      id: 31,
      name: 'steady-solo',
      nameWithOwner: 'dev/steady-solo',
      owner: { login: 'dev' },
      url: 'https://github.com/dev/steady-solo',
      isFork: false,
      stargazerCount: 0,
      forkCount: 0,
      diskUsage: 600,
      createdAt: '2025-01-01T00:00:00Z',
      pushedAt: '2025-02-01T00:00:00Z',
      defaultBranchRef: {
        name: 'main',
        target: {
          history: {
            totalCount: 35,
            nodes: Array.from({ length: 18 }, (_, i) => ({
              committedDate: `2025-01-${String(i + 1).padStart(2, '0')}T12:00:00Z`
            }))
          }
        }
      }
    },
    'graphql'
  );

  const singleDayStarred = Core.normalizeRepo(
    {
      id: 32,
      name: 'single-day-starred',
      nameWithOwner: 'dev/single-day-starred',
      owner: { login: 'dev' },
      url: 'https://github.com/dev/single-day-starred',
      isFork: false,
      stargazerCount: 12,
      forkCount: 3,
      diskUsage: 20,
      createdAt: '2024-01-01T00:00:00Z',
      pushedAt: '2025-01-01T00:00:00Z',
      defaultBranchRef: {
        name: 'main',
        target: {
          history: {
            totalCount: 2,
            nodes: [{ committedDate: '2024-01-01T10:00:00Z' }]
          }
        }
      }
    },
    'graphql'
  );

  assert.equal(steadySolo.activeCommitDays, 18);
  assert.ok(steadySolo.signalScore > singleDayStarred.signalScore);
});

test('health checklist, collections filter, suggestions, cleanup, and portfolio export work end-to-end', () => {
  const repos = [
    Core.normalizeRepo(
      {
        id: 41,
        name: 'my-saas',
        full_name: 'dev/my-saas',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/my-saas',
        homepage: 'https://my-saas.vercel.app',
        description: 'Automated invoice tracker',
        fork: false,
        size: 1200,
        language: 'TypeScript',
        topics: ['nextjs'],
        created_at: '2024-05-01T00:00:00Z',
        pushed_at: '2024-08-01T00:00:00Z',
        readmeSnippet: '# My SaaS\nAutomated invoice tracker for freelancers.'
      },
      'rest'
    ),
    Core.normalizeRepo(
      {
        id: 42,
        name: 'old-fork',
        full_name: 'dev/old-fork',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/old-fork',
        fork: true,
        size: 50,
        created_at: '2022-01-01T00:00:00Z',
        pushed_at: '2022-01-01T00:05:00Z'
      },
      'rest'
    )
  ];

  const annotations = {
    'dev/my-saas': { tier: 'core', collections: ['Backend', 'Hackathon'] }
  };
  const deployHealth = {
    'https://my-saas.vercel.app/': { checked: true, ok: false, wentDown: true, status: 500 }
  };

  const health = Core.evaluateRepoHealth(repos[0], deployHealth);
  assert.equal(health.deployDown, true);
  assert.ok(health.issues.includes('Deploy unreachable'));

  const byCol = Core.filterAndSortRepos(repos, { collection: 'Hackathon' }, annotations, deployHealth);
  assert.equal(byCol.length, 1);
  assert.equal(byCol[0].name, 'my-saas');

  const byTagFilter = Core.filterAndSortRepos(repos, { filter: 'tag:Backend' }, annotations, deployHealth);
  assert.equal(byTagFilter.length, 1);
  assert.equal(byTagFilter[0].name, 'my-saas');

  const bySecondTag = Core.filterAndSortRepos(repos, { filter: 'tag:Hackathon' }, annotations, deployHealth);
  assert.equal(bySecondTag.length, 1);
  assert.equal(bySecondTag[0].name, 'my-saas');

  const summary = Core.computeSummary(repos, annotations, deployHealth);
  assert.equal(summary.tierCounts.core, 1);
  assert.equal(summary.tierCounts.side, 0);
  assert.equal(summary.collectionCounts.Backend, 1);
  assert.equal(summary.collectionCounts.Hackathon, 1);

  const wentDownList = Core.filterAndSortRepos(repos, { filter: 'went_down' }, annotations, deployHealth);
  assert.equal(wentDownList.length, 1);

  const suggestions = Core.suggestTagsForRepos(repos, annotations);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].suggestedTier, 'archive');

  const cleanup = Core.getCleanupCandidates(repos, annotations, deployHealth);
  assert.equal(cleanup.length, 1);
  assert.equal(cleanup[0].name, 'old-fork');

  const readmeExport = Core.generatePortfolioExport([repos[0]], annotations, 'readme');
  assert.ok(readmeExport.includes('| **my-saas** |'));
  const resumeExport = Core.generatePortfolioExport([repos[0]], annotations, 'resume');
  assert.ok(resumeExport.includes('- **my-saas** (TypeScript, nextjs):'));

  assert.equal(Core.computeWorkLevel(repos[0]), 4);
  assert.equal(Core.computeWorkLevel(repos[1]), 0);
  const blocks = Core.computeActivityBuckets(repos[0]);
  assert.equal(blocks.length, 6);
  assert.ok(blocks.some((b) => b >= 3));
});

test('paginateItems slices items, clamps out-of-range pages, and supports all mode', () => {
  const items = Array.from({ length: 35 }, (_, i) => ({ id: i + 1 }));
  const p1 = Core.paginateItems(items, 1, 15);
  assert.equal(p1.page, 1);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.pageItems.length, 15);
  assert.equal(p1.startIndex, 0);
  assert.equal(p1.endIndex, 15);

  const p3 = Core.paginateItems(items, 99, 15);
  assert.equal(p3.page, 3);
  assert.equal(p3.pageItems.length, 5);
  assert.equal(p3.startIndex, 30);
  assert.equal(p3.endIndex, 35);

  const pAll = Core.paginateItems(items, 2, 'all');
  assert.equal(pAll.page, 1);
  assert.equal(pAll.totalPages, 1);
  assert.equal(pAll.pageItems.length, 35);
});

test('status filter separates archived and active repositories and counts archivedCount', () => {
  const repos = [
    Core.normalizeRepo(
      {
        id: 101,
        name: 'active-app',
        full_name: 'dev/active-app',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/active-app',
        archived: false,
        created_at: '2025-01-01T00:00:00Z',
        pushed_at: '2025-02-01T00:00:00Z'
      },
      'rest'
    ),
    Core.normalizeRepo(
      {
        id: 102,
        name: 'old-archived',
        full_name: 'dev/old-archived',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/old-archived',
        archived: true,
        created_at: '2024-01-01T00:00:00Z',
        pushed_at: '2024-02-01T00:00:00Z'
      },
      'rest'
    )
  ];

  const summary = Core.computeSummary(repos, {}, {});
  assert.equal(summary.archivedCount, 1);

  const onlyArchived = Core.filterAndSortRepos(repos, { status: 'archived', hideNoise: true }, {}, {});
  assert.equal(onlyArchived.length, 1);
  assert.equal(onlyArchived[0].name, 'old-archived');

  const archivedTab = Core.filterAndSortRepos(repos, { filter: 'archived', hideNoise: true }, {}, {});
  assert.equal(archivedTab.length, 1);
  assert.equal(archivedTab[0].name, 'old-archived');

  const hiddenInAll = Core.filterAndSortRepos(repos, { filter: 'all', hideNoise: true }, {}, {});
  assert.equal(hiddenInAll.length, 1);
  assert.equal(hiddenInAll[0].name, 'active-app');

  const onlyActive = Core.filterAndSortRepos(repos, { status: 'active' }, {}, {});
  assert.equal(onlyActive.length, 1);
  assert.equal(onlyActive[0].name, 'active-app');
});

test('custom collections protect repos from cleanup candidates and forgotten gems', () => {
  const repos = [
    Core.normalizeRepo(
      {
        id: 201,
        name: 'tagged-old-app',
        full_name: 'dev/tagged-old-app',
        owner: { login: 'dev' },
        html_url: 'https://github.com/dev/tagged-old-app',
        homepage: 'https://tagged-old.vercel.app',
        fork: false,
        size: 120,
        created_at: '2022-01-01T00:00:00Z',
        pushed_at: '2022-01-01T00:00:00Z'
      },
      'rest'
    )
  ];

  const anns = { 'dev/tagged-old-app': { collections: ['Portfolio'] } };
  assert.equal(Core.getCleanupCandidates(repos, anns, {}).length, 0);
  assert.equal(
    Core.pickForgottenGems(repos, anns, Date.parse('2026-12-31T00:00:00Z')).length,
    0
  );
});
