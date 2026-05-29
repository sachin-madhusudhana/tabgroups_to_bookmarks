/**
 * Options page script for "Tab Groups → Bookmarks".
 *
 * Manages:
 *  - Loading / saving auto-save settings to chrome.storage.local
 *  - Registering / clearing the chrome.alarms alarm
 *  - "Save now" manual trigger via runtime message
 */

// ── Constants ─────────────────────────────────────────────────────────────────
const ALARM_NAME   = 'tabGroupsAutoSave';
const STORAGE_KEY  = 'autoSaveSettings';

const DEFAULT_SETTINGS = {
  enabled:  false,
  interval: 1440,      // minutes — default daily
  lastRun:  null,
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
const toggleEl    = document.getElementById('toggle-autosave');
const intervalRow = document.getElementById('interval-row');
const lastRunRow  = document.getElementById('last-run-row');
const lastRunText = document.getElementById('last-run-text');
const runNowBtn   = document.getElementById('run-now-btn');
const saveBtn     = document.getElementById('save-btn');
const saveStatus  = document.getElementById('save-status');

// ── Load settings on page open ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const settings = { ...DEFAULT_SETTINGS, ...(stored[STORAGE_KEY] || {}) };
  applySettingsToUI(settings);

  toggleEl.addEventListener('change', () => syncDisabledState());
  saveBtn.addEventListener('click', saveSettings);
  runNowBtn.addEventListener('click', runNow);

  // Scroll to section on nav click
  document.querySelectorAll('.nav-item').forEach(link => {
    link.addEventListener('click', (e) => {
      const target = document.querySelector(link.getAttribute('href'));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth' });
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
        link.classList.add('active');
      }
    });
  });
});

// ── Apply stored settings → UI ────────────────────────────────────────────────
function applySettingsToUI(settings) {
  toggleEl.checked = settings.enabled;

  const radio = document.querySelector(`input[name="interval"][value="${settings.interval}"]`);
  if (radio) radio.checked = true;
  else document.querySelector('input[name="interval"][value="1440"]').checked = true;

  lastRunText.textContent = settings.lastRun
    ? `${formatRelativeTime(settings.lastRun)} (${new Date(settings.lastRun).toLocaleString()})`
    : 'Never';

  syncDisabledState();
}

// ── Enable / disable dependent rows ───────────────────────────────────────────
function syncDisabledState() {
  const on = toggleEl.checked;
  intervalRow.classList.toggle('disabled', !on);
  lastRunRow.classList.toggle('disabled', !on);
}

// ── Save settings + register/clear alarm ─────────────────────────────────────
async function saveSettings() {
  const enabled  = toggleEl.checked;
  const interval = parseInt(document.querySelector('input[name="interval"]:checked')?.value || '1440', 10);

  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const prev = stored[STORAGE_KEY] || {};

  const settings = { ...DEFAULT_SETTINGS, ...prev, enabled, interval };
  await chrome.storage.local.set({ [STORAGE_KEY]: settings });

  // Register or clear alarm
  await chrome.alarms.clear(ALARM_NAME);
  if (enabled) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: interval });
  }

  // Show feedback
  saveStatus.textContent = '✓ Saved!';
  saveStatus.classList.add('visible');
  setTimeout(() => saveStatus.classList.remove('visible'), 2500);

  showToast(`Auto-save ${enabled ? `enabled — runs every ${formatInterval(interval)}` : 'disabled'}`, 'success');
}

// ── Run now ───────────────────────────────────────────────────────────────────
async function runNow() {
  runNowBtn.disabled = true;
  runNowBtn.textContent = 'Saving…';

  try {
    const currentWindow = await chrome.windows.getCurrent();
    const response = await chrome.runtime.sendMessage({
      action: 'saveAllGroups',
      windowId: currentWindow.id,
    });

    if (!response?.success) throw new Error(response?.error || 'Unknown error');

    // Update lastRun in storage
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const settings = { ...DEFAULT_SETTINGS, ...(stored[STORAGE_KEY] || {}), lastRun: Date.now() };
    await chrome.storage.local.set({ [STORAGE_KEY]: settings });

    lastRunText.textContent = `Just now (${new Date().toLocaleString()})`;
    showToast(`✓ Saved ${response.savedGroups?.length ?? 0} groups → ${response.savedTo}`, 'success');
  } catch (err) {
    showToast(`Failed: ${err.message}`, 'error');
  } finally {
    runNowBtn.disabled = false;
    runNowBtn.innerHTML = `
      <svg viewBox="0 0 20 20" fill="currentColor" width="14" height="14"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clip-rule="evenodd"/></svg>
      Save now
    `;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function formatInterval(minutes) {
  if (minutes < 60)    return `${minutes} minutes`;
  if (minutes < 1440)  return `${minutes / 60} hour${minutes / 60 > 1 ? 's' : ''}`;
  if (minutes < 10080) return `${minutes / 1440} day${minutes / 1440 > 1 ? 's' : ''}`;
  return `${minutes / 10080} week${minutes / 10080 > 1 ? 's' : ''}`;
}

function formatRelativeTime(ts) {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1)    return 'just now';
  if (mins < 60)   return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)    return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'toast-out .25s ease-in forwards';
    toast.addEventListener('animationend', () => toast.remove());
  }, 3500);
}
