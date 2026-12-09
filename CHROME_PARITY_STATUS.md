# PRIME X CYBERCORE™ v2.1 — Chrome Parity & Release Status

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
