/**
 * Node.js test runner for the extension's background logic.
 *
 * This script sets up mock Chrome APIs, loads background.js,
 * then runs the test suite — all without a browser.
 *
 * Usage:  node tests/run_tests.js
 */

// ── Provide a minimal chrome mock before loading background.js ───────────

const mockTabGroups = [
  { id: 1, title: 'Research', color: 'blue', collapsed: false, windowId: 100 },
  { id: 2, title: 'Shopping', color: 'green', collapsed: true, windowId: 100 },
  { id: 3, title: '',         color: 'grey',  collapsed: false, windowId: 100 },
];

const mockTabs = {
  1: [
    { id: 10, title: 'Google Scholar', url: 'https://scholar.google.com/', favIconUrl: 'https://scholar.google.com/favicon.ico', groupId: 1 },
    { id: 11, title: 'Wikipedia',      url: 'https://en.wikipedia.org/',   favIconUrl: 'https://en.wikipedia.org/favicon.ico',   groupId: 1 },
    { id: 12, title: 'arXiv',          url: 'https://arxiv.org/',          favIconUrl: 'https://arxiv.org/favicon.ico',          groupId: 1 },
  ],
  2: [
    { id: 20, title: 'Amazon',  url: 'https://www.amazon.com/',  favIconUrl: 'https://www.amazon.com/favicon.ico',  groupId: 2 },
    { id: 21, title: 'eBay',    url: 'https://www.ebay.com/',    favIconUrl: 'https://www.ebay.com/favicon.ico',    groupId: 2 },
  ],
  3: [],
};

let bookmarkIdCounter = 100;
let createdBookmarks = [];

globalThis.chrome = {
  tabGroups: {
    query: async (opts) => {
      if (opts.windowId) return mockTabGroups.filter((g) => g.windowId === opts.windowId);
      return [...mockTabGroups];
    },
  },
  tabs: {
    query: async (opts) => {
      if (opts.groupId !== undefined) return mockTabs[opts.groupId] || [];
      return [];
    },
  },
  bookmarks: {
    create: async (opts) => {
      const node = {
        id: String(++bookmarkIdCounter),
        parentId: opts.parentId || '0',
        title: opts.title,
        url: opts.url || undefined,
        dateAdded: Date.now(),
      };
      createdBookmarks.push(node);
      return node;
    },
    getTree: async () => [
      {
        id: '0',
        title: '',
        children: [
          { id: '1', title: 'Bookmarks Bar', children: [] },
          { id: '2', title: 'Other Bookmarks', children: [] },
        ],
      },
    ],
    get: async (id) => {
      const folderMap = { '0': '', '1': 'Bookmarks Bar', '2': 'Other Bookmarks' };
      return [{ id, title: folderMap[id] || 'Unknown' }];
    },
  },
  windows: {
    getCurrent: async () => ({ id: 100 }),
    getAll: async () => [{ id: 100 }],
  },
  runtime: {
    onMessage: { addListener: () => {} },
    sendMessage: async () => {},
  },
  alarms: {
    create: () => {},
    clear: async () => {},
    get: async () => null,
    onAlarm: { addListener: () => {} },
  },
  storage: {
    local: {
      _store: {},
      get: async function(key) { return { [key]: this._store[key] }; },
      set: async function(obj) { Object.assign(this._store, obj); },
    },
  },
};

// ── Load background.js ──────────────────────────────────────────────────
// We need the functions to be available in the global scope.
const fs = require('fs');
const path = require('path');
const bgCode = fs.readFileSync(path.join(__dirname, '..', 'chrome', 'background.js'), 'utf-8');
eval(bgCode);

// ── Mini test framework ─────────────────────────────────────────────────
const results = { passed: 0, failed: 0, errors: [] };

function resetMocks() {
  bookmarkIdCounter = 100;
  createdBookmarks = [];
}

function assert(condition, msg) {
  if (!condition) throw new Error(`Assertion failed: ${msg}`);
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg}\n  Expected: ${JSON.stringify(expected)}\n  Got:      ${JSON.stringify(actual)}`);
  }
}

async function test(name, fn) {
  resetMocks();
  try {
    await fn();
    results.passed++;
    console.log(`  ✅ ${name}`);
  } catch (err) {
    results.failed++;
    results.errors.push({ name, error: err.message });
    console.error(`  ❌ ${name}\n     ${err.message}`);
  }
}

// ── Test cases ──────────────────────────────────────────────────────────
async function main() {
  console.log('\n🧪 Tab Groups → Bookmarks: Node Test Runner\n' + '─'.repeat(50));

  // -- getTabGroups --
  await test('getTabGroups(windowId) returns matching groups', async () => {
    const groups = await getTabGroups(100);
    assertEqual(groups.length, 3, 'Should find 3 groups');
    assertEqual(groups[0].title, 'Research', 'First group title');
  });

  await test('getTabGroups() with no args returns all', async () => {
    const groups = await getTabGroups();
    assertEqual(groups.length, 3, 'Should find 3 groups');
  });

  // -- getTabsInGroup --
  await test('getTabsInGroup(1) returns 3 tabs', async () => {
    const tabs = await getTabsInGroup(1);
    assertEqual(tabs.length, 3, 'Research = 3 tabs');
  });

  await test('getTabsInGroup(3) returns 0 tabs for empty group', async () => {
    const tabs = await getTabsInGroup(3);
    assertEqual(tabs.length, 0, 'Empty group = 0 tabs');
  });

  await test('getTabsInGroup(999) returns [] for nonexistent', async () => {
    const tabs = await getTabsInGroup(999);
    assertEqual(tabs.length, 0, 'Nonexistent group');
  });

  // -- createBookmarkFolder --
  await test('createBookmarkFolder creates a folder (no URL)', async () => {
    const f = await createBookmarkFolder('MyFolder', '1');
    assertEqual(f.title, 'MyFolder', 'Folder title');
    assertEqual(f.parentId, '1', 'Parent');
    assert(!f.url, 'No URL for folder');
  });

  await test('createBookmarkFolder defaults to Bookmarks Bar via getTree', async () => {
    const f = await createBookmarkFolder('Default');
    // getDefaultParentId() now resolves to '1' (Bookmarks Bar) from our mock tree
    assertEqual(f.parentId, '1', 'Dynamic default = Bookmarks Bar');
  });

  // -- createBookmark --
  await test('createBookmark stores URL', async () => {
    const b = await createBookmark('50', 'Google', 'https://google.com');
    assertEqual(b.url, 'https://google.com', 'URL');
    assertEqual(b.parentId, '50', 'Parent');
  });

  // -- handleGetGroups --
  await test('handleGetGroups returns success + structured data', async () => {
    const r = await handleGetGroups({ windowId: 100 });
    assert(r.success, 'success=true');
    assertEqual(r.groups.length, 3, '3 groups');
    assertEqual(r.groups[0].tabs.length, 3, 'Research has 3 tabs');
    assertEqual(r.groups[0].tabs[0].url, 'https://scholar.google.com/', 'Tab URL');
  });

  await test('handleGetGroups uses "Untitled Group" for blank title', async () => {
    const r = await handleGetGroups({ windowId: 100 });
    assertEqual(r.groups[2].title, 'Untitled Group', 'Blank → Untitled Group');
  });

  // -- handleSaveGroup --
  await test('handleSaveGroup creates folder + bookmarks', async () => {
    const r = await handleSaveGroup({ groupId: 1, groupTitle: 'Research' });
    assert(r.success, 'success=true');
    assertEqual(r.bookmarkCount, 3, '3 bookmarks');
    assertEqual(r.savedTo, 'Bookmarks Bar', 'savedTo location');

    const folder = createdBookmarks.find((b) => b.title === 'Research' && !b.url);
    assert(folder, 'Folder exists');
    const children = createdBookmarks.filter((b) => b.parentId === folder.id);
    assertEqual(children.length, 3, '3 children');
    assertEqual(children[0].url, 'https://scholar.google.com/', 'Child URL');
  });

  await test('handleSaveGroup respects custom parentId', async () => {
    const r = await handleSaveGroup({ groupId: 2, groupTitle: 'Shopping', parentId: '1' });
    const folder = createdBookmarks.find((b) => b.title === 'Shopping' && !b.url);
    assertEqual(folder.parentId, '1', 'Custom parent');
  });

  await test('handleSaveGroup with empty group → 0 bookmarks', async () => {
    const r = await handleSaveGroup({ groupId: 3, groupTitle: 'Empty' });
    assert(r.success, 'success=true');
    assertEqual(r.bookmarkCount, 0, '0 bookmarks');
  });

  // -- handleSaveAllGroups --
  await test('handleSaveAllGroups creates wrapper + per-group folders', async () => {
    const r = await handleSaveAllGroups({ windowId: 100 });
    assert(r.success, 'success=true');
    assertEqual(r.savedGroups.length, 3, '3 groups');
    assertEqual(r.totalBookmarks, 5, '3+2+0 = 5 bookmarks');
    assert(r.wrapperFolder.title.startsWith('Tab Groups'), 'Wrapper title');
    assertEqual(r.savedTo, 'Bookmarks Bar', 'savedTo location');
  });

  await test('handleSaveAllGroups fails gracefully when no groups', async () => {
    const origQ = chrome.tabGroups.query;
    chrome.tabGroups.query = async () => [];
    const r = await handleSaveAllGroups({ windowId: 100 });
    assert(!r.success, 'success=false');
    assert(r.error.includes('No tab groups'), 'Error message');
    chrome.tabGroups.query = origQ;
  });

  // -- Summary --
  console.log('\n' + '─'.repeat(50));
  console.log(`📊 Results: ${results.passed} passed, ${results.failed} failed`);
  if (results.errors.length) {
    console.log('\n🔴 Failures:');
    results.errors.forEach((e) => console.log(`   • ${e.name}: ${e.error}`));
    process.exit(1);
  } else {
    console.log('🎉 All tests passed!\n');
    process.exit(0);
  }
}

main();
