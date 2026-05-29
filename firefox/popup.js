/**
 * Popup script for "Tab Groups → Bookmarks".
 *
 * Responsibilities:
 *  - Requests tab-group data from the background service worker.
 *  - Renders the groups/tabs list.
 *  - Handles "save group" and "save all" interactions.
 */

// ── DOM refs ─────────────────────────────────────────────────────────────────
const loadingEl = document.getElementById('loading');
const emptyEl = document.getElementById('empty');
const groupsContainer = document.getElementById('groups-container');
const groupsList = document.getElementById('groups-list');
const saveAllBtn = document.getElementById('save-all-btn');
const refreshBtn = document.getElementById('refresh-btn');
const settingsBtn = document.getElementById('settings-btn');
const toastContainer = document.getElementById('toast-container');

// ── Bootstrap ────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadGroups();
  saveAllBtn.addEventListener('click', handleSaveAll);
  refreshBtn.addEventListener('click', loadGroups);
  settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
});

// ── Load groups from background ──────────────────────────────────────────────
async function loadGroups() {
  showState('loading');
  groupsList.innerHTML = '';

  try {
    const currentWindow = await chrome.windows.getCurrent();
    const response = await chrome.runtime.sendMessage({
      action: 'getGroups',
      windowId: currentWindow.id,
    });

    if (!response.success) throw new Error(response.error);

    if (response.groups.length === 0) {
      showState('empty');
      return;
    }

    renderGroups(response.groups);
    showState('groups');
  } catch (err) {
    showToast(`Error: ${err.message}`, 'error');
    showState('empty');
  }
}

// ── Render ────────────────────────────────────────────────────────────────────
function renderGroups(groups) {
  groups.forEach((group, index) => {
    const li = document.createElement('li');
    li.className = 'group-card';
    li.style.animationDelay = `${index * 60}ms`;
    li.innerHTML = buildGroupCardHTML(group);
    groupsList.appendChild(li);

    // Expand / collapse on header click (not on save/rename area)
    const header = li.querySelector('.group-header');
    header.addEventListener('click', (e) => {
      if (e.target.closest('.group-save-btn') || e.target.closest('.rename-row')) return;
      li.classList.toggle('expanded');
    });

    // Clicking Save → open inline rename row
    const saveBtn = li.querySelector('.group-save-btn');
    saveBtn.addEventListener('click', () => openRenameRow(li, group));
  });
}

function buildGroupCardHTML(group) {
  const colorClass = `color-${group.color || 'grey'}`;
  const tabCount = group.tabs.length;
  const tabsHTML = group.tabs
    .map(
      (tab) => `
    <div class="tab-item">
      <img class="tab-favicon" src="${escapeAttr(tab.favIconUrl || 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 16 16%22><rect fill=%22%23333%22 width=%2216%22 height=%2216%22 rx=%222%22/></svg>')}" alt="" />
      <span class="tab-title" title="${escapeAttr(tab.title)}">${escapeHTML(tab.title)}</span>
      <span class="tab-url">${escapeHTML(extractDomain(tab.url))}</span>
    </div>`
    )
    .join('');

  return `
    <div class="group-header">
      <span class="group-color-dot ${colorClass}"></span>
      <span class="group-title">${escapeHTML(group.title)}</span>
      <span class="group-badge">${tabCount} tab${tabCount !== 1 ? 's' : ''}</span>
      <button class="btn btn-save-one btn-sm group-save-btn" title="Save this group">
        <svg viewBox="0 0 20 20" fill="currentColor" width="12" height="12"><path d="M5 4a2 2 0 012-2h6a2 2 0 012 2v14l-5-2.5L5 18V4z"/></svg>
        Save
      </button>
      <svg class="group-chevron" viewBox="0 0 20 20" fill="currentColor">
        <path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd"/>
      </svg>
    </div>
    <div class="rename-row hidden">
      <div class="rename-row-inner">
        <svg class="rename-icon" viewBox="0 0 20 20" fill="currentColor" width="14" height="14">
          <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"/>
        </svg>
        <input class="rename-input" type="text" placeholder="Folder name…" maxlength="200" />
        <button class="btn btn-confirm btn-sm" title="Confirm save">
          <svg viewBox="0 0 20 20" fill="currentColor" width="12" height="12"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>
          Confirm
        </button>
        <button class="btn btn-cancel btn-sm" title="Cancel">
          <svg viewBox="0 0 20 20" fill="currentColor" width="12" height="12"><path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
        </button>
      </div>
    </div>
    <div class="group-tabs">${tabsHTML}</div>
  `;
}

// ── Inline rename row ─────────────────────────────────────────────────────────

/**
 * Opens the inline rename row for a single group card.
 * Pre-fills the input with the current group title.
 */
function openRenameRow(cardEl, group) {
  const renameRow = cardEl.querySelector('.rename-row');
  const input = cardEl.querySelector('.rename-input');
  const confirmBtn = cardEl.querySelector('.btn-confirm');
  const cancelBtn = cardEl.querySelector('.btn-cancel');
  const saveBtn = cardEl.querySelector('.group-save-btn');

  // Show the rename row
  renameRow.classList.remove('hidden');
  renameRow.classList.add('open');
  saveBtn.disabled = true;

  // Pre-fill & select text
  input.value = group.title;
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });

  // Handlers (defined here so we can remove them on close)
  function doSave() {
    const name = input.value.trim() || group.title;
    closeRenameRow();
    commitSaveGroup(group, name, saveBtn);
  }

  function doCancel() {
    closeRenameRow();
  }

  function closeRenameRow() {
    renameRow.classList.remove('open');
    renameRow.classList.add('hidden');
    saveBtn.disabled = false;
    confirmBtn.removeEventListener('click', doSave);
    cancelBtn.removeEventListener('click', doCancel);
    input.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Enter') doSave();
    if (e.key === 'Escape') doCancel();
  }

  confirmBtn.addEventListener('click', doSave);
  cancelBtn.addEventListener('click', doCancel);
  input.addEventListener('keydown', onKey);
}

// ── Save handlers ────────────────────────────────────────────────────────────

/** Called after rename is confirmed for a single group. */
async function commitSaveGroup(group, folderName, btn) {
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner" style="width:10px;height:10px;border-width:2px;margin:0"></span>';

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'saveGroup',
      groupId: group.id,
      groupTitle: folderName,
    });

    if (!response.success) throw new Error(response.error);

    showToast(`✓ Saved "${folderName}" (${response.bookmarkCount} tabs) → ${response.savedTo}`, 'success');
    btn.innerHTML = '✓ Saved';
    // Close the popup after the toast is visible
    setTimeout(() => window.close(), 1200);
  } catch (err) {
    showToast(`Failed: ${err.message}`, 'error');
    btn.innerHTML = `
      <svg viewBox="0 0 20 20" fill="currentColor" width="12" height="12"><path d="M5 4a2 2 0 012-2h6a2 2 0 012 2v14l-5-2.5L5 18V4z"/></svg>
      Save
    `;
    btn.disabled = false;
  }
}

/**
 * "Save All" — opens a modal so the user can rename each group before saving.
 */
async function handleSaveAll() {
  // Collect the currently rendered groups from the DOM
  const cards = [...groupsList.querySelectorAll('.group-card')];
  if (cards.length === 0) return;

  const groupData = cards.map((card) => ({
    title: card.querySelector('.group-title').textContent,
    badge: card.querySelector('.group-badge').textContent,
    colorClass: card.querySelector('.group-color-dot').className.replace('group-color-dot ', ''),
  }));

  openSaveAllModal(groupData);
}

function openSaveAllModal(groupData) {
  // Build modal DOM
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  const rowsHTML = groupData
    .map(
      (g, i) => `
    <div class="modal-group-row">
      <span class="group-color-dot ${escapeAttr(g.colorClass)}" style="flex-shrink:0"></span>
      <input class="rename-input modal-rename-input" data-index="${i}"
             type="text" value="${escapeAttr(g.title)}" maxlength="200"
             placeholder="Folder name…" />
      <span class="modal-tab-badge">${escapeHTML(g.badge)}</span>
    </div>`
    )
    .join('');

  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <span class="modal-title">Name your folders</span>
        <button class="modal-close-btn" title="Cancel">
          <svg viewBox="0 0 20 20" fill="currentColor" width="14" height="14"><path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
        </button>
      </div>
      <div class="modal-body">${rowsHTML}</div>
      <div class="modal-footer">
        <button class="btn btn-ghost btn-sm modal-cancel">Cancel</button>
        <button class="btn btn-primary btn-sm modal-confirm">
          <svg viewBox="0 0 20 20" fill="currentColor" width="13" height="13"><path d="M3 17a1 1 0 01-1-1V4a1 1 0 011-1h10.586a1 1 0 01.707.293l2.414 2.414a1 1 0 01.293.707V16a1 1 0 01-1 1H3zm2-3h10v-2H5v2zm0-4h10V8H5v2z"/></svg>
          Save All
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  // Animate in
  requestAnimationFrame(() => overlay.classList.add('visible'));

  // Focus first input
  const firstInput = overlay.querySelector('.modal-rename-input');
  if (firstInput) firstInput.focus();

  function closeModal() {
    overlay.classList.remove('visible');
    overlay.addEventListener('transitionend', () => overlay.remove(), { once: true });
  }

  overlay.querySelector('.modal-close-btn').addEventListener('click', closeModal);
  overlay.querySelector('.modal-cancel').addEventListener('click', closeModal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });

  overlay.querySelector('.modal-confirm').addEventListener('click', async () => {
    const inputs = [...overlay.querySelectorAll('.modal-rename-input')];
    const names = inputs.map((inp, i) => inp.value.trim() || groupData[i].title);
    closeModal();
    await commitSaveAll(names);
  });

  // Enter in last input triggers save
  overlay.querySelectorAll('.modal-rename-input').forEach((inp, i, all) => {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        if (i < all.length - 1) all[i + 1].focus();
        else overlay.querySelector('.modal-confirm').click();
      }
      if (e.key === 'Escape') closeModal();
    });
  });
}

async function commitSaveAll(names) {
  saveAllBtn.disabled = true;
  const originalHTML = saveAllBtn.innerHTML;
  saveAllBtn.innerHTML = '<span class="spinner" style="width:14px;height:14px;border-width:2px"></span> Saving…';

  try {
    const currentWindow = await chrome.windows.getCurrent();
    const response = await chrome.runtime.sendMessage({
      action: 'saveAllGroups',
      windowId: currentWindow.id,
      customNames: names,
    });

    if (!response.success) throw new Error(response.error);

    showToast(`✓ Saved ${response.savedGroups.length} groups, ${response.totalBookmarks} tabs → ${response.savedTo}`, 'success');
    saveAllBtn.innerHTML = '✓ Done!';
    // Close the popup after the toast is visible
    setTimeout(() => window.close(), 1200);
  } catch (err) {
    showToast(`Failed: ${err.message}`, 'error');
    saveAllBtn.innerHTML = originalHTML;
    saveAllBtn.disabled = false;
  }
}

// ── UI state toggling ────────────────────────────────────────────────────────
function showState(state) {
  loadingEl.classList.toggle('hidden', state !== 'loading');
  emptyEl.classList.toggle('hidden', state !== 'empty');
  groupsContainer.classList.toggle('hidden', state !== 'groups');
}

// ── Toast system ─────────────────────────────────────────────────────────────
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icon = type === 'success' ? '✓' : '✕';
  toast.innerHTML = `<span class="toast-icon">${icon}</span><span>${escapeHTML(message)}</span>`;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'toast-out .25s ease-in forwards';
    toast.addEventListener('animationend', () => toast.remove());
  }, 3500);
}

// ── Utility ──────────────────────────────────────────────────────────────────
function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function escapeAttr(str) {
  return (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url || '';
  }
}
