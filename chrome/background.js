/**
 * Background service worker for "Tab Groups → Bookmarks" extension.
 *
 * Handles the core logic:
 *  1. Querying tab groups and their tabs.
 *  2. Creating bookmark folders mirroring group names/colors.
 *  3. Saving each tab as a bookmark inside the folder.
 */

// Cross-browser shim: Firefox exposes `browser`, Chrome exposes `chrome`.
// Firefox also aliases `chrome`, but this guarantees compatibility.
globalThis.chrome ??= globalThis.browser;

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns all tab groups in the current window.
 */
async function getTabGroups(windowId) {
  const queryOptions = windowId ? { windowId } : {};
  return chrome.tabGroups.query(queryOptions);
}

/**
 * Returns all tabs belonging to a specific group.
 */
async function getTabsInGroup(groupId) {
  return chrome.tabs.query({ groupId });
}

/**
 * Resolves a safe default parent bookmark folder ID.
 * Walks the bookmark tree root to find "Bookmarks Bar" (the first child
 * of the root node), falling back to "Other Bookmarks", then the root.
 * Saves to the Bookmarks Bar so the user can immediately see the result.
 */
async function getDefaultParentId() {
  const tree = await chrome.bookmarks.getTree();
  const rootChildren = tree[0].children || [];
  // Prefer "Bookmarks Bar" (index 0) so saved folders are immediately visible
  const bookmarksBar = rootChildren[0] || rootChildren[1];
  return bookmarksBar ? bookmarksBar.id : '0';
}

/**
 * Returns the title of the folder a bookmark was saved into.
 */
async function getBookmarkFolderName(folderId) {
  try {
    const nodes = await chrome.bookmarks.get(folderId);
    return nodes[0]?.title || 'Bookmarks';
  } catch {
    return 'Bookmarks';
  }
}

/**
 * Creates a bookmark folder under the given parentId.
 * If no parentId is provided, automatically resolves to "Other Bookmarks".
 * Returns the created BookmarkTreeNode.
 */
async function createBookmarkFolder(title, parentId) {
  if (!parentId) parentId = await getDefaultParentId();
  return chrome.bookmarks.create({ parentId, title });
}

/**
 * Creates a single bookmark inside a folder.
 */
async function createBookmark(parentId, title, url) {
  return chrome.bookmarks.create({ parentId, title, url });
}

// ── Main API exposed to popup via message passing ────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === 'getGroups') {
    handleGetGroups(message).then(sendResponse);
    return true; // keep the message channel open for async response
  }

  if (message.action === 'saveGroup') {
    handleSaveGroup(message).then(sendResponse);
    return true;
  }

  if (message.action === 'saveAllGroups') {
    handleSaveAllGroups(message).then(sendResponse);
    return true;
  }
});

// ── Auto-save alarm ──────────────────────────────────────────────────────────

const ALARM_NAME  = 'tabGroupsAutoSave';
const STORAGE_KEY = 'autoSaveSettings';

/**
 * Fires on each alarm tick. Saves all tab groups across every open window
 * silently (no popup interaction needed).
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;

  try {
    const windows = await chrome.windows.getAll({ populate: false });
    for (const win of windows) {
      const groups = await getTabGroups(win.id);
      if (groups.length === 0) continue;
      await handleSaveAllGroups({ windowId: win.id });
    }

    // Record lastRun timestamp
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const settings = { ...(stored[STORAGE_KEY] || {}), lastRun: Date.now() };
    await chrome.storage.local.set({ [STORAGE_KEY]: settings });

    console.log('[TabGroups→Bookmarks] Auto-save completed at', new Date().toLocaleString());
  } catch (err) {
    console.error('[TabGroups→Bookmarks] Auto-save alarm error:', err);
  }
});

/**
 * On service worker startup, re-register the alarm if auto-save is enabled.
 * Service workers can be terminated and restarted, so we must restore alarms.
 */
(async () => {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const settings = stored[STORAGE_KEY];
  if (!settings?.enabled) return;

  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: settings.interval || 1440 });
    console.log('[TabGroups→Bookmarks] Auto-save alarm restored');
  }
})();

/**
 * Fetch every tab group in the current window together with a preview
 * of the tabs each group contains.
 */
async function handleGetGroups({ windowId }) {
  try {
    const groups = await getTabGroups(windowId);
    const result = [];

    for (const group of groups) {
      const tabs = await getTabsInGroup(group.id);
      result.push({
        id: group.id,
        title: group.title || 'Untitled Group',
        color: group.color,
        collapsed: group.collapsed,
        tabs: tabs.map((t) => ({
          id: t.id,
          title: t.title,
          url: t.url,
          favIconUrl: t.favIconUrl,
        })),
      });
    }

    return { success: true, groups: result };
  } catch (err) {
    console.error('[TabGroups→Bookmarks] getGroups error:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Save a single tab group as a bookmark folder.
 */
async function handleSaveGroup({ groupId, groupTitle, parentId }) {
  try {
    const tabs = await getTabsInGroup(groupId);
    const folder = await createBookmarkFolder(groupTitle, parentId || null);

    const bookmarks = [];
    for (const tab of tabs) {
      const bm = await createBookmark(folder.id, tab.title, tab.url);
      bookmarks.push(bm);
    }

    const savedToName = await getBookmarkFolderName(folder.parentId);

    return {
      success: true,
      folder,
      bookmarkCount: bookmarks.length,
      savedTo: savedToName,
    };
  } catch (err) {
    console.error('[TabGroups→Bookmarks] saveGroup error:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Save ALL tab groups in the current window, each as its own bookmark folder
 * inside a parent "Tab Groups – <date>" folder.
 */
async function handleSaveAllGroups({ windowId, parentId, customNames }) {
  try {
    const groups = await getTabGroups(windowId);

    if (groups.length === 0) {
      return { success: false, error: 'No tab groups found in this window.' };
    }

    // Create a parent wrapper folder with a timestamp
    const dateStr = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const wrapperFolder = await createBookmarkFolder(
      `Tab Groups – ${dateStr}`,
      parentId || null
    );

    let totalBookmarks = 0;
    const savedGroups = [];

    for (const [i, group] of groups.entries()) {
      const tabs = await getTabsInGroup(group.id);
      const folderTitle = (customNames && customNames[i]) ? customNames[i] : (group.title || 'Untitled Group');
      const folder = await createBookmarkFolder(folderTitle, wrapperFolder.id);

      for (const tab of tabs) {
        await createBookmark(folder.id, tab.title, tab.url);
        totalBookmarks++;
      }

      savedGroups.push({
        title: folderTitle,
        color: group.color,
        tabCount: tabs.length,
      });
    }

    const savedToName = await getBookmarkFolderName(wrapperFolder.parentId);

    return {
      success: true,
      wrapperFolder,
      savedGroups,
      totalBookmarks,
      savedTo: savedToName,
    };
  } catch (err) {
    console.error('[TabGroups→Bookmarks] saveAllGroups error:', err);
    return { success: false, error: err.message };
  }
}
