# Tab Groups → Bookmarks

> A cross-browser extension (Chrome + Firefox) that converts your tab groups into organized bookmark folders with one click — with rename support and auto-save scheduling.

---

## Features

- 📋 **See all tab groups** in the current window with a polished dark UI
- 💾 **Save individual groups** — inline rename before saving
- 📁 **Save all groups at once** — name each folder in a modal, creates a timestamped wrapper
- 👁 **Preview tabs** — expand any group card to see the tabs inside
- 🎨 **Color-coded** — group cards use Chrome/Firefox's native tab-group colors
- ⏰ **Auto-save schedule** — save groups automatically on an hourly/daily/weekly timer (Settings page)
- 🦊 **Firefox support** — identical feature set, requires Firefox 139+

---

## Project Structure

```
tab-groups-bookmarks/
├── chrome/                  ← Chrome extension (load unpacked from here)
│   ├── manifest.json
│   ├── background.js        ← Service worker: save logic + alarm handler
│   ├── popup.html/css/js    ← Extension popup UI
│   ├── options.html/css/js  ← Settings page (auto-save schedule)
│   └── icons/
├── firefox/                 ← Firefox extension (identical code, Firefox manifest)
│   ├── manifest.json        ← Adds browser_specific_settings + gecko ID
│   └── ... (same files as chrome/)
├── tests/
│   └── run_tests.js         ← Node.js test runner (15 tests, no browser needed)
├── dist/                    ← Built .zip packages (git-ignored)
│   ├── tab-groups-bookmarks-chrome.zip
│   └── tab-groups-bookmarks-firefox.zip
└── build.sh                 ← Packages both extensions into dist/
```

---

## Installation

### Chrome (Developer Mode)
1. Open `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** → select the `chrome/` folder
4. Pin the extension icon for easy access

### Firefox (Temporary)
1. Open `about:debugging` → **This Firefox**
2. Click **Load Temporary Add-on**
3. Select `firefox/manifest.json`
4. Requires **Firefox 139+**

### Firefox (Permanent via AMO)
Submit `dist/tab-groups-bookmarks-firefox.zip` to [addons.mozilla.org](https://addons.mozilla.org)

---

## Usage

1. **Create tab groups** in Chrome/Firefox:
   - Right-click any tab → *Add tab to group* → *New group*
   - Give the group a name and color
2. Click the **Tab Groups → Bookmarks** extension icon
3. Expand any group to preview its tabs
4. Click **Save** → optionally rename the folder → click **Confirm**
5. Or click **Save All Groups** → name each folder → click **Save All**
6. Bookmarks appear in your **Bookmarks Bar**

### Auto-Save
1. Click the ⚙️ gear icon in the popup header
2. Enable auto-save and choose a frequency (Hourly / Daily / Weekly)
3. Tab groups are saved silently in the background — even when the popup is closed

---

## Development

### Run tests
```bash
node tests/run_tests.js
```

### Build distributable zips
```bash
chmod +x build.sh
./build.sh
# → dist/tab-groups-bookmarks-chrome.zip
# → dist/tab-groups-bookmarks-firefox.zip
```

---

## How It Works

1. The popup sends messages to the background service worker via `chrome.runtime.sendMessage`
2. The service worker queries `chrome.tabGroups` and `chrome.tabs` to gather groups + their tabs
3. On save, it calls `chrome.bookmarks.create()` to build a folder hierarchy mirroring the group structure
4. Auto-save uses `chrome.alarms` to fire periodically — the alarm is restored on service worker restart
5. A cross-browser shim (`globalThis.chrome ??= globalThis.browser`) makes all code work in both Chrome and Firefox

---

## Browser Compatibility

| Feature | Chrome | Firefox |
|---|---|---|
| Tab Groups API | ✅ All versions with tab groups | ✅ Firefox 139+ |
| Save to Bookmarks | ✅ | ✅ |
| Auto-save schedule | ✅ | ✅ |
| Manifest Version | MV3 | MV3 |

---

## License

MIT
