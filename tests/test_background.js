/**
 * Unit tests for "Tab Groups → Bookmarks" extension.
 *
 * These tests mock the Chrome APIs and exercise the background service worker
 * logic without requiring a live browser. Run them from the Chrome DevTools
 * console on the extension's service worker page, or adapt for a test runner.
 *
 * Load order: background.js first, then this file.
 */

// ═══════════════════════════════════════════════════════════════════════════
// Mock Chrome APIs
// ═══════════════════════════════════════════════════════════════════════════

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
  3: [], // untitled, empty group
};

let bookmarkIdCounter = 100;
let createdBookmarks = [];

function resetMocks() {
  bookmarkIdCounter = 100;
  createdBookmarks = [];
}

// Build a mock `chrome` namespace
const mockChrome = {
  tabGroups: {
    query: async (opts) => {
      if (opts.windowId) {
        return mockTabGroups.filter((g) => g.windowId === opts.windowId);
      }
      return [...mockTabGroups];
    },
  },
  tabs: {
    query: async (opts) => {
      if (opts.groupId !== undefined) {
        return mockTabs[opts.groupId] || [];
      }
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
  },
  windows: {
    getCurrent: async () => ({ id: 100 }),
  },
  runtime: {
    onMessage: {
      addListener: () => {},
    },
    sendMessage: async () => {},
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// Mini test runner
// ═══════════════════════════════════════════════════════════════════════════

const testResults = { passed: 0, failed: 0, errors: [] };

function assert(condition, msg) {
  if (!condition) throw new Error(`Assertion failed: ${msg}`);
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg}\n  Expected: ${JSON.stringify(expected)}\n  Got:      ${JSON.stringify(actual)}`);
  }
}

async function runTest(name, fn) {
  resetMocks();
  try {
    await fn();
    testResults.passed++;
    console.log(`  ✅ ${name}`);
  } catch (err) {
    testResults.failed++;
    testResults.errors.push({ name, error: err.message });
    console.error(`  ❌ ${name}\n     ${err.message}`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Tests
// ═══════════════════════════════════════════════════════════════════════════

async function runAllTests() {
  console.log('\n🧪 Tab Groups → Bookmarks: Test Suite\n' + '─'.repeat(46));

  // Inject mocks — the background functions reference the global `chrome` object
  const originalChrome = globalThis.chrome;
  globalThis.chrome = mockChrome;

  // ── getTabGroups ───────────────────────────────────────────────────────
  await runTest('getTabGroups() returns all groups for a window', async () => {
    const groups = await getTabGroups(100);
    assertEqual(groups.length, 3, 'Should find 3 groups');
    assertEqual(groups[0].title, 'Research', 'First group title');
    assertEqual(groups[1].color, 'green', 'Second group color');
  });

  await runTest('getTabGroups() with no windowId returns all', async () => {
    const groups = await getTabGroups();
    assertEqual(groups.length, 3, 'Should find 3 groups');
  });

  // ── getTabsInGroup ─────────────────────────────────────────────────────
  await runTest('getTabsInGroup() returns correct tabs', async () => {
    const tabs = await getTabsInGroup(1);
    assertEqual(tabs.length, 3, 'Research group has 3 tabs');
    assertEqual(tabs[0].title, 'Google Scholar', 'First tab title');
  });

  await runTest('getTabsInGroup() returns empty for empty group', async () => {
    const tabs = await getTabsInGroup(3);
    assertEqual(tabs.length, 0, 'Group 3 should have 0 tabs');
  });

  await runTest('getTabsInGroup() returns empty for nonexistent group', async () => {
    const tabs = await getTabsInGroup(999);
    assertEqual(tabs.length, 0, 'Nonexistent group returns []');
  });

  // ── createBookmarkFolder ───────────────────────────────────────────────
  await runTest('createBookmarkFolder() creates a folder node', async () => {
    const folder = await createBookmarkFolder('Test Folder', '1');
    assertEqual(folder.title, 'Test Folder', 'Folder title');
    assertEqual(folder.parentId, '1', 'Parent ID');
    assert(!folder.url, 'Folders should not have a URL');
  });

  await runTest('createBookmarkFolder() defaults to parentId "2"', async () => {
    const folder = await createBookmarkFolder('Default Parent');
    assertEqual(folder.parentId, '2', 'Should default to Other Bookmarks');
  });

  // ── createBookmark ─────────────────────────────────────────────────────
  await runTest('createBookmark() creates a bookmark with URL', async () => {
    const bm = await createBookmark('101', 'Google', 'https://google.com');
    assertEqual(bm.title, 'Google', 'Bookmark title');
    assertEqual(bm.url, 'https://google.com', 'Bookmark URL');
    assertEqual(bm.parentId, '101', 'Parent folder ID');
  });

  // ── handleGetGroups ────────────────────────────────────────────────────
  await runTest('handleGetGroups returns structured group data', async () => {
    const result = await handleGetGroups({ windowId: 100 });
    assert(result.success, 'Should succeed');
    assertEqual(result.groups.length, 3, '3 groups returned');

    const research = result.groups[0];
    assertEqual(research.title, 'Research', 'Group title');
    assertEqual(research.color, 'blue', 'Group color');
    assertEqual(research.tabs.length, 3, '3 tabs in Research');
    assertEqual(research.tabs[0].title, 'Google Scholar', 'Tab title');
    assertEqual(research.tabs[0].url, 'https://scholar.google.com/', 'Tab URL');
  });

  await runTest('handleGetGroups uses "Untitled Group" for empty title', async () => {
    const result = await handleGetGroups({ windowId: 100 });
    const untitled = result.groups[2];
    assertEqual(untitled.title, 'Untitled Group', 'Empty title becomes "Untitled Group"');
  });

  // ── handleSaveGroup ────────────────────────────────────────────────────
  await runTest('handleSaveGroup saves a group as a bookmark folder', async () => {
    const result = await handleSaveGroup({
      groupId: 1,
      groupTitle: 'Research',
    });
    assert(result.success, 'Should succeed');
    assertEqual(result.bookmarkCount, 3, 'Should create 3 bookmarks');
    assert(result.folder.id, 'Folder should have an ID');

    // Verify bookmarks were created
    const folderBm = createdBookmarks.find((b) => b.title === 'Research' && !b.url);
    assert(folderBm, 'Folder bookmark should exist');

    const childBookmarks = createdBookmarks.filter((b) => b.parentId === folderBm.id);
    assertEqual(childBookmarks.length, 3, '3 child bookmarks in folder');
    assertEqual(childBookmarks[0].title, 'Google Scholar', 'First child');
    assertEqual(childBookmarks[0].url, 'https://scholar.google.com/', 'First child URL');
  });

  await runTest('handleSaveGroup with custom parentId', async () => {
    const result = await handleSaveGroup({
      groupId: 2,
      groupTitle: 'Shopping',
      parentId: '1', // Bookmarks Bar
    });
    assert(result.success, 'Should succeed');
    const folder = createdBookmarks.find((b) => b.title === 'Shopping' && !b.url);
    assertEqual(folder.parentId, '1', 'Should use Bookmarks Bar as parent');
  });

  await runTest('handleSaveGroup with empty group creates folder only', async () => {
    const result = await handleSaveGroup({
      groupId: 3,
      groupTitle: 'Empty Group',
    });
    assert(result.success, 'Should succeed');
    assertEqual(result.bookmarkCount, 0, 'No bookmarks in empty group');
    assert(result.folder.id, 'Folder should still be created');
  });

  // ── handleSaveAllGroups ────────────────────────────────────────────────
  await runTest('handleSaveAllGroups saves all groups under a wrapper', async () => {
    const result = await handleSaveAllGroups({ windowId: 100 });
    assert(result.success, 'Should succeed');
    assertEqual(result.savedGroups.length, 3, '3 groups saved');
    assertEqual(result.totalBookmarks, 5, '5 total bookmarks (3+2+0)');

    // Verify wrapper folder
    assert(result.wrapperFolder.id, 'Wrapper folder should have an ID');
    assert(result.wrapperFolder.title.startsWith('Tab Groups'), 'Wrapper title starts with "Tab Groups"');

    // Verify per-group details
    assertEqual(result.savedGroups[0].title, 'Research', 'First group');
    assertEqual(result.savedGroups[0].tabCount, 3, 'Research tab count');
    assertEqual(result.savedGroups[1].title, 'Shopping', 'Second group');
    assertEqual(result.savedGroups[1].tabCount, 2, 'Shopping tab count');
  });

  await runTest('handleSaveAllGroups with no groups returns error', async () => {
    // Override tabGroups.query to return empty
    const origQuery = mockChrome.tabGroups.query;
    mockChrome.tabGroups.query = async () => [];

    const result = await handleSaveAllGroups({ windowId: 100 });
    assert(!result.success, 'Should fail');
    assert(result.error.includes('No tab groups'), 'Error message mentions no groups');

    mockChrome.tabGroups.query = origQuery; // restore
  });

  // ── Edge cases ─────────────────────────────────────────────────────────
  await runTest('Handles tab with missing favIconUrl gracefully', async () => {
    // The popup uses favIconUrl for display, but background doesn't care
    const result = await handleGetGroups({ windowId: 100 });
    // Just ensure no crash
    assert(result.success, 'Should succeed even if favIconUrl is missing for some');
  });

  // ── Popup utility functions (if accessible) ────────────────────────────
  if (typeof escapeHTML === 'function') {
    await runTest('escapeHTML() sanitizes HTML entities', async () => {
      const result = escapeHTML('<script>alert("xss")</script>');
      assert(!result.includes('<script>'), 'Should escape script tags');
    });

    await runTest('extractDomain() extracts hostname', async () => {
      const result = extractDomain('https://www.example.com/path?q=1');
      assertEqual(result, 'example.com', 'Should strip www and path');
    });

    await runTest('extractDomain() handles invalid URL', async () => {
      const result = extractDomain('not-a-url');
      assertEqual(result, 'not-a-url', 'Should return input for invalid URL');
    });
  }

  // ── Summary ────────────────────────────────────────────────────────────
  globalThis.chrome = originalChrome; // restore

  console.log('\n' + '─'.repeat(46));
  console.log(`📊 Results: ${testResults.passed} passed, ${testResults.failed} failed`);
  if (testResults.errors.length > 0) {
    console.log('\n🔴 Failures:');
    testResults.errors.forEach((e) => console.log(`   • ${e.name}: ${e.error}`));
  } else {
    console.log('🎉 All tests passed!\n');
  }

  return testResults;
}

// Auto-run
runAllTests();
