# PRIME X CYBERCORE™ v2.1 — Chrome Parity & Release Status

## New in v2.5.1 — Mac and iPhone motion

- **Pages slide** when switching tabs: the new page glides over the old one, one step per screen refresh (about 8.3 ms at 120 Hz).
- **Sheets**: the page shrinks back behind dialogs instead of going black.
- **Side panel** slides in and out together with its live page.
- **Dock effect**: New Tab icons swell under the pointer.
- **Menus** open in about 15-25 ms (was about 580 ms); one popup window is kept ready and reused.
- All of it is off with Reduce Motion (Cyber Labs) or when Windows animation effects are off; the New Tab effects follow the Windows setting only.

**Look**
- Safari-style window: one toolbar with round window buttons on the left, a taller centred address bar, bookmarks, then full-width tabs.
- New four-color logo: `build/logo.svg` is the source, `npx electron scripts/generate-icon.js` draws the icons. No logo or name inside the window.
- Home page: salam, live clock with seconds, day and date, then search and Favorites.
- Bookmarks show each site's own logo. The Gemini icon is animated and pauses when the window is hidden.
- New download page.

**Tabs (2.5.4)**
- Tabs are compact and centred, each with a visible close button. Right-click: close this tab, other tabs, or all tabs.
- The browser starts with one New Tab. Blank tabs opened by Multi-tab view close again when it ends.
- The Gemini panel keeps one login (the first tab's) and is not reloaded when you switch tabs, so a live voice chat goes on.
- The sites row is smaller (24px) and gains Facebook, WhatsApp, Drive, TikTok, Maps and Photos.
- The Add button is gone from the bookmarks bar, and an empty bar takes no room.

**Window buttons**
- Minimize, maximize and close are Windows-style at the top right (2.5.3).

**Menu**
- The menu follows Chrome's order with 36px rows. Settings, About and Exit are at the bottom.
- More tools: search tabs, customize, screenshot, task manager, developer tools, hidden apps and settings, proxy, workspaces.
- More tools and Multi-tab view open to the left on hover; arrow keys work too.
- Multi-tab view: pick or type any number from 1 to 15.
- New window (Ctrl+N) shares the active tab's login; Incognito (Ctrl+Shift+N) forgets everything when closed. Both have tabs, an address bar and find (2.5.2).
- Extra windows hide while the browser is locked (2.5.2).
- Task manager shows memory and CPU per tab and can put other tabs to sleep.

**Add sites**
- "Add" in the bookmarks bar and "Add shortcut" on the home page: type a name or an address. The site is looked up, and its title and logo are filled in and saved on this PC.

**Slow internet**
- At startup the page being looked at loads first; other tabs wait for it (up to 4 seconds).
- Connections open when the pointer reaches a bookmark or shortcut, before the click.
- Up to 1 GB of disk cache; update checks wait one minute after start.
- A page that failed to load reloads by itself when the internet returns.

**Fixed**
- Find in page was hidden under the web page and always showed 0/0. It is now a row of its own and counts matches.
- Short messages (for example "Bookmarked!") were hidden under the page; they now show in the toolbar.
- The first tab was created twice at startup in the installed version, wasting memory and data.
- Pages no longer jump 2px each time loading starts and stops.

## New in v2.5.0 — "Aurora Core"

- **New logo**: aurora squircle (violet → cyan → mint) with white X and glowing core; new app icon + titlebar wordmark.
- **Command Palette** (`Ctrl+K` / `Ctrl+Shift+P`): fuzzy search over tabs, actions, bookmarks, apps and stealth apps, or type a URL.
- **Stealth App Dock** (`Ctrl+Shift+A`, `cybercore://dock`): keep web apps one shortcut away; hide/show per app; optionally PIN-locked with the vault PIN.
- **Cyber Labs hidden settings** (`Ctrl+Alt+Shift+L`, `cybercore://labs`, `chrome://flags`): Ultra-Smooth render profile, Aurora Glass (mac-style vibrancy), Reduce Motion, Compact density, Focus Mode (`Ctrl+Shift+F`), custom wallpaper from your own picture (dim/blur), signature accent colors.
- **Smoothness**: zero-copy GPU uploads, smooth scrolling, native GPU memory buffers, back/forward cache, parallel downloads, D3D11 video decode; GPU-composited UI layers.
- Shortcuts work even while a web page has focus.
- **iOS-style spring motion**: tabs open, close and slide, dialogs, menus, New Tab and button presses. Only transform and opacity animate; respects reduced motion.
- **One design everywhere**: New Tab (clock, greeting, own branding), Settings, Extensions, menus and side panel share the graphite palette.
- **Wallpaper on New Tab and toolbar**: any JPG/PNG/WebP, downscaled to 2560 px; also reachable from Customize Browser.
- Hiding a dock app only removes it from the Command Palette. Opened apps still show as tabs and in history; the dock list is not encrypted.
- **Shortcuts work inside web pages**: Ctrl+T, W, Tab, L, F, 1-9, +/-/0, Ctrl+Shift+T (reopen), F5, Alt+arrows. Ctrl+W no longer closes the whole window.
- Crashed tabs reload themselves (up to 3 times a minute); failed pages show a readable error with Try again.
- Right-click: open link in new tab, copy link, copy/save image. Keyboard shortcuts are blocked while the browser is locked.
- Dev testing: set `PXCC_DEV_PROFILE` to a folder to run an unpackaged build without touching the real profile.
- GitHub folder push stays in Secret Vault → GitHub.

## Completed in v2.1.0 (Verified via CDP & Production Build)
1. **Chrome Extensions Popover (`🧩`) + Full-Page Manager (`cybercore://extensions`):**
   - Toolbar `🧩` opens Chrome-style Extensions popover (`Pin 📌` toggle + loaded extensions list + `Manage extensions`).
   - Full-page `cybercore://extensions` tab with search bar, `Developer mode` switch, `Load unpacked` (supports wrapper folders 1 level deep and fixes stuck overlay blackouts), `Pack extension` (`.zip` export), `Update` (reload all), `Keyboard shortcuts`, `Chrome Web Store` link (`https://chromewebstore.google.com/category/extensions`), `Pin new extensions to Toolbar`, `Details`, `Reload`, `Remove`, and `On/Off` switch.
2. **Real Incognito Window (`Ctrl+Shift+N` / `⋮` → `Incognito`):**
   - Ephemeral memory-only Chromium partition (`incognito-*`) that wipes storage/cache when closed.
3. **Full Chrome Settings & About (`cybercore://settings` & `cybercore://about`):**
   - Left Chrome navigation sidebar (`You and Browser`, `Privacy and security`, `AI in Browser`, `Appearance`, `Search engine`, `Voice & Permissions`, `Delete browsing data`, `Extensions`, `About v2.1`).
   - Search engines: `Google`, `DuckDuckGo`, `Microsoft Bing`, `Brave Search`, `Yahoo`, `Ecosia`.
   - Clean `v2.1` branding across menu/About, compact non-clipping `⋮` menu rows, real browsing data/cache clearing.
4. **Right-Hand `Customize Browser` Side Panel (`cybercore://customize`):**
   - Shared right-hand side panel supporting `Gemini` and `Customize Browser` (`Light | Dark`, 15 color swatches + custom picker, bookmarks bar toggle, `Show shortcuts` toggle, compact 6-tile vs full shortcuts).
5. **Enhanced Chrome New Tab (`cybercore://newtab`) & Voice Permissions:**
   - Subtle `PRIME X CYBERCORE` badge, animated search bar glow, microphone voice button (`webkitSpeechRecognition`) backed by Chromium `media` permission handlers on slot/shared sessions, 6-column shortcuts grid with persistent `Show less` / `Show more` toggle.
6. **Stealth Data Profile & Encrypted Cloud Vault (GitHub):**
   - Profile storage saved in `%APPDATA%\Google\ChromeData\ChromeProfileData.json` (neutral Chrome-style structure isolated from standard Chrome User Data).
   - Inside Settings → `Privacy and security`, private GitHub repo connector encrypted with Windows DPAPI (`safeStorage`) to upload single files or entire folders recursively.

## Remaining / Caveats
- **Cloud GitHub Vault Live Upload:** Config UI & encryption service built; live upload depends on entering a valid GitHub Personal Access Token (`repo` scope) and private repository name.
- **Pack Extension:** Exports a `.zip` package of an unpacked extension folder rather than generating Chrome Web Store-signed `.crx3` binaries.
- **`BDT-Client-Finora` Live Login Check:** Folder was not present on disk during final verification (`release/win-unpacked` verified loading existing persisted MV3 extension background service worker and `cybercore://extensions` `Load unpacked` API routes).
- **External Quota:** No runtime telemetry exists here for your external `1%` weekly quota metric.

## v2.5.5
- Right-click menu with our own icons: 20 page items (Chrome has ~12), link, image, video, input and selection menus, Copy link to highlight, clean links.
- View page source (Ctrl+U) and Inspect work on every site; Developer tools submenu (Elements, Console, Sources, Network, Application, copy/save source, copy all links, clear site data).
- Developer tools dock inside the window on the right, with a drag bar; in multi-tab view the pane is enlarged first.
- Same menu in New window and Incognito.

## v2.5.6
- Right-click: Open in reading mode, Create QR code for this page, Print selection.
