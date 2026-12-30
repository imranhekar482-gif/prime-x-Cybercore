import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  AddressTargetMode,
  AppConfigSnapshot,
  ChromeLauncherOptions,
  ProxyConfig,
  SearchEngineId,
  SessionMode,
  SidePanelBoundsPayload,
  SidePanelMode,
  SlotBoundsPayload,
  ThemeMode,
  WorkspacePreset
} from '../shared/types';
import { bookmarkIcons } from './bookmarkIcons';
import { FloatingPopupController, OmniboxSuggestionItem, PopupKind } from './floatingPopup';
import { GithubVaultService } from './githubVault';
import { saveWallpaper, WallpaperUpdate } from './wallpaper';
import { GridManager, MAX_SLOTS, gridFor, normalizeUrlInput } from './gridManager';
import { SecretVaultStore } from './secretVault';
import { AppStore } from './store';

let mainWindow: BrowserWindow | null = null;
let store: AppStore;
let gridManager: GridManager;
let secretVault: SecretVaultStore;
let githubVault: GithubVaultService;
let floatingPopup: FloatingPopupController;
let isLocked = false;
let handlersRegistered = false;

function resolveChromeLauncherScript(): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'scripts', 'chrome-grid-launcher.ps1'),
    path.join(__dirname, '..', '..', 'scripts', 'chrome-grid-launcher.ps1')
  ];
  const found = candidates.find((p) => p && fs.existsSync(p));
  if (!found) {
    throw new Error('chrome-grid-launcher.ps1 script was not found.');
  }
  return found;
}

function buildSnapshot(): AppConfigSnapshot {
  const data = store.getState();
  const visibleCount = Math.min(MAX_SLOTS, Math.max(1, data.cols * data.rows));
  const googleAcctState = gridManager.getActiveGoogleAccounts();
  return {
    theme: data.theme,
    accentColor: data.accentColor,
    showBookmarksBar: data.showBookmarksBar,
    showShortcuts: data.showShortcuts !== false,
    shortcutsCompact: Boolean(data.shortcutsCompact),
    voicePermissionsAllowed: data.voicePermissionsAllowed !== false,
    githubVaultConnected: Boolean(githubVault?.getPublicConfig().connected),
    searchEngine: data.searchEngine,
    hasPin: secretVault.hasPin(),
    isLocked,
    cols: data.cols,
    rows: data.rows,
    paneCount: data.paneCount,
    openTabIds: data.openTabIds,
    selectedSlotId: data.selectedSlotId,
    zoomedSlotId: gridManager.getZoomedSlotId(),
    addressMode: data.addressMode,
    sessionMode: data.sessionMode,
    developerMode: data.developerMode,
    activeOperatorId: data.activeOperatorId,
    operators: data.operators,
    presets: data.presets,
    extensions: gridManager.getExtensionStatuses(),
    quickLinks: data.quickLinks,
    bookmarks: data.bookmarks,
    newTabShortcuts: data.newTabShortcuts,
    slots: gridManager.getAllSlotStates(Math.max(visibleCount, MAX_SLOTS)),
    isMaximized: mainWindow ? mainWindow.isMaximized() : false,
    maxSlots: MAX_SLOTS,
    appVersion: app.getVersion(),
    googleAccounts: googleAcctState.accounts,
    activeGoogleEmail: googleAcctState.activeEmail
  };
}

function registerCoreIpcHandlers(): void {
  if (handlersRegistered) return;
  handlersRegistered = true;

  ipcMain.handle('app:getSnapshot', () => buildSnapshot());

  ipcMain.handle('ui:setTheme', (_e, theme: ThemeMode) => {
    store.setTheme(theme);
    gridManager.refreshOpenNewTabs();
  });

  ipcMain.handle('motion:captureStage', () => (isLocked ? [] : gridManager.captureStage()));
  ipcMain.on('motion:beginTabSlide', (_e, from: number, to: number, direction: number) =>
    gridManager.beginTabSlide(from, to, direction)
  );
  ipcMain.on('motion:moveTabSlide', (_e, progress: number) => gridManager.moveTabSlide(progress));
  ipcMain.on('motion:endTabSlide', () => gridManager.endTabSlide());
  ipcMain.on('motion:panelShift', (_e, px: number) => gridManager.setPanelShift(px));

  ipcMain.handle('ui:setWallpaper', (_e, update: WallpaperUpdate) => {
    saveWallpaper(update);
    gridManager.refreshOpenNewTabs();
  });

  ipcMain.handle('ui:setAccentColor', (_e, color: string) => {
    store.setAccentColor(color);
    gridManager.refreshOpenNewTabs();
  });

  ipcMain.handle('ui:setShowBookmarksBar', (_e, show: boolean) => {
    store.setShowBookmarksBar(show);
  });

  ipcMain.handle('ui:setSearchEngine', (_e, engine: SearchEngineId) => {
    store.setSearchEngine(engine);
    gridManager.refreshOpenNewTabs();
  });

  ipcMain.handle('tabs:create', async (_e, url?: string) => {
    await gridManager.createNewTab(url || 'cybercore://newtab');
    return buildSnapshot();
  });

  ipcMain.handle('tabs:close', (_e, slotId: number) => {
    gridManager.closeTabs([slotId]);
    return buildSnapshot();
  });

  ipcMain.handle('tabs:closeMany', (_e, slotIds: number[]) => {
    gridManager.closeTabs(slotIds);
    return buildSnapshot();
  });

  ipcMain.handle('tabs:menu', (_e, slotId: number) => gridManager.showTabMenu(slotId));

  ipcMain.handle('shortcuts:add', (_e, title: string, url: string, icon?: string) => {
    const res = store.addNewTabShortcut(title, url, icon);
    gridManager.refreshOpenNewTabs();
    return res;
  });

  ipcMain.handle('shortcuts:update', (_e, id: string, title: string, url: string, icon?: string) => {
    const res = store.updateNewTabShortcut(id, title, url, icon);
    gridManager.refreshOpenNewTabs();
    return res;
  });

  ipcMain.handle('gemini:reload', () => {
    gridManager.reloadGeminiPanel();
  });

  ipcMain.handle('popup:open', (_e, kind: PopupKind, rightOffset = 12, topOffset = 76) => {
    floatingPopup.toggle(kind, rightOffset, topOffset);
  });

  ipcMain.handle('popup:exec', async (event, payload: { cmd: string; arg?: unknown }) => {
    const popupWc = floatingPopup.getWebContents();
    const omniWc = floatingPopup.getOmniboxWebContents();
    if ((!popupWc || event.sender !== popupWc) && (!omniWc || event.sender !== omniWc)) {
      return { ok: false };
    }
    const slotId = store.getState().selectedSlotId || 1;
    const { cmd, arg } = payload || {};

    if (cmd === 'close') {
      floatingPopup.close();
    } else if (cmd === 'omniboxPick' && typeof arg === 'string') {
      floatingPopup.closeOmnibox();
      await gridManager.navigateSlot(slotId, arg);
    } else if (cmd === 'newTab') {
      floatingPopup.close();
      await gridManager.createNewTab('cybercore://newtab');
      mainWindow?.webContents.send('ui:snapshotRefresh');
    } else if (cmd === 'openIncognito') {
      floatingPopup.close();
      gridManager.openIncognitoWindow();
    } else if (cmd === 'openCustomize') {
      floatingPopup.close();
      gridManager.setSidePanelMode('customize');
      mainWindow?.webContents.send('ui:openSidePanel', { mode: 'customize' });
    } else if (cmd === 'extPopup' && typeof arg === 'string') {
      floatingPopup.close();
      await gridManager.openExtensionPopup(slotId, arg, false);
    } else if (cmd === 'extPin' && typeof arg === 'string') {
      store.toggleExtensionPin(arg);
      mainWindow?.webContents.send('ui:configRefresh');
      floatingPopup.open('extensions');
    } else if (cmd === 'navigate' && typeof arg === 'string') {
      floatingPopup.close();
      await gridManager.navigateSlot(slotId, arg);
    } else if (cmd === 'switchAccount' && typeof arg === 'string') {
      await gridManager.switchGoogleAccount(arg);
      floatingPopup.open('account');
    } else if (cmd === 'toggleSession') {
      const next = gridManager.getSessionMode() === 'shared' ? 'isolated' : 'shared';
      await gridManager.setSessionMode(next);
      mainWindow?.webContents.send('ui:snapshotRefresh');
      floatingPopup.open('menu');
    } else if (cmd === 'newWindow') {
      floatingPopup.close();
      gridManager.openSimpleWindow();
    } else if (cmd === 'gridCount' && typeof arg === 'number') {
      const count = Math.max(1, Math.min(MAX_SLOTS, Math.round(arg) || 1));
      const { cols, rows } = gridFor(count);
      store.setGridDimensions(cols, rows, count);
      if (count > 1) gridManager.ensureOpenTabs(count);
      else gridManager.dropBlankTabs();
      const st = store.getState();
      if (!st.openTabIds.includes(st.selectedSlotId)) store.setSelectedSlotId(st.openTabIds[0] || 1);
      gridManager.setZoomedSlot(null);
      floatingPopup.close();
      mainWindow?.webContents.send('ui:snapshotRefresh');
    } else if (cmd === 'grid' && typeof arg === 'string') {
      let cols = 1;
      let rows = 1;
      if (arg === 'auto') {
        const openCount = Math.max(1, Math.min(MAX_SLOTS, store.getState().openTabIds.length));
        cols = openCount <= 1 ? 1 : openCount <= 3 ? openCount : openCount <= 4 ? 2 : openCount <= 6 ? 3 : openCount <= 8 ? 4 : 5;
        rows = Math.ceil(openCount / cols);
      } else {
        const [cStr, rStr] = arg.split('x');
        cols = Math.max(1, Math.min(15, Number(cStr) || 1));
        rows = Math.max(1, Math.min(15, Number(rStr) || 1));
      }
      if (cols * rows <= MAX_SLOTS) {
        store.setGridDimensions(cols, rows);
        if (cols * rows > 1) {
          gridManager.ensureTabsForMultiGrid(cols, rows);
        } else gridManager.dropBlankTabs();
        if (!store.getState().openTabIds.includes(store.getState().selectedSlotId)) {
          store.setSelectedSlotId(store.getState().openTabIds[0] || 1);
        }
        gridManager.setZoomedSlot(null);
      }
      floatingPopup.close();
      mainWindow?.webContents.send('ui:snapshotRefresh');
    } else if (cmd === 'clearTabData') {
      await gridManager.clearSlotData(slotId);
      floatingPopup.close();
      mainWindow?.webContents.send('ui:snapshotRefresh');
    } else if (cmd === 'zoom' && typeof arg === 'number') {
      const cur = gridManager.ensureSlotRecord(slotId).state.zoomFactor || 1;
      gridManager.setSlotZoom(slotId, cur + arg);
      floatingPopup.open('menu');
    } else if (cmd === 'fullscreen') {
      floatingPopup.close();
      const next = gridManager.getZoomedSlotId() === slotId ? null : slotId;
      gridManager.setZoomedSlot(next);
      mainWindow?.webContents.send('ui:snapshotRefresh');
    } else if (cmd === 'print') {
      floatingPopup.close();
      gridManager.printSlot(slotId);
    } else if (cmd === 'translate' || cmd === 'openTranslate') {
      const targetLang = store.getState().translateTargetLang || 'bn';
      await gridManager.translateSlot(slotId, targetLang);
      floatingPopup.open('translate');
    } else if (cmd === 'translateLang' && typeof arg === 'string') {
      if (arg !== '__original__') store.setTranslateTargetLang(arg);
      await gridManager.translateSlot(slotId, arg);
      floatingPopup.open('translate');
    } else if (cmd === 'translateAlways') {
      store.setTranslateAlwaysEnglish(!store.getState().translateAlwaysEnglish);
      floatingPopup.open('translate');
    } else if (cmd === 'translateNeverSite') {
      const curUrl = store.getState().slots[slotId]?.url || '';
      try {
        const host = new URL(curUrl).hostname;
        if (host) store.addTranslateNeverSite(host);
      } catch {}
      await gridManager.translateSlot(slotId, '__original__');
      floatingPopup.close();
    } else if (cmd === 'close') {
      floatingPopup.close();
    } else if (cmd === 'devTools') {
      floatingPopup.close();
      gridManager.toggleSlotDevTools(slotId);
    } else if (cmd === 'screenshot') {
      floatingPopup.close();
      await gridManager.captureSlotScreenshot(slotId);
    } else if (cmd === 'find') {
      floatingPopup.close();
      mainWindow?.webContents.send('ui:triggerAction', 'find');
    } else if (cmd === 'openGemini') {
      floatingPopup.close();
      gridManager.setSidePanelMode('gemini');
      mainWindow?.webContents.send('ui:openSidePanel', { mode: 'gemini' });
    } else if (cmd === 'modal' && typeof arg === 'string') {
      floatingPopup.close();
      mainWindow?.webContents.send('ui:openModalKind', arg);
    } else if (cmd === 'exit') {
      floatingPopup.close();
      app.quit();
    }
    return { ok: true };
  });

  ipcMain.handle('shortcuts:remove', (_e, id: string) => {
    const res = store.removeNewTabShortcut(id);
    gridManager.refreshOpenNewTabs();
    return res;
  });

  ipcMain.handle('bookmarks:add', (_e, title: string, url: string) => {
    return store.addBookmark(title, url);
  });

  ipcMain.handle('bookmarks:icons', () =>
    bookmarkIcons(store.getState().bookmarks.map((b) => b.url), gridManager.openPageIcons(), store.getNewTabShortcuts().map((x) => x.url))
  );
  ipcMain.handle('tasks:list', () => gridManager.listTasks());
  ipcMain.handle('window:new', () => gridManager.openSimpleWindow());
  ipcMain.handle('site:lookup', (_e, text: string) => gridManager.lookupSite(text));
  ipcMain.on('net:preconnect', (_e, url: string) => gridManager.preconnect(url));
  ipcMain.handle('bookmarks:remove', (_e, id: string) => {
    return store.removeBookmark(id);
  });

  ipcMain.handle('bookmarks:reorder', (_e, ids: string[]) => {
    return store.reorderBookmarks(Array.isArray(ids) ? ids : []);
  });

  ipcMain.handle('tabs:reorder', (_e, ids: number[]) => {
    const clean = Array.isArray(ids) ? ids.filter((n) => typeof n === 'number' && Number.isFinite(n)) : [];
    return store.setOpenTabIds(clean);
  });

  ipcMain.handle('ui:setAddressMode', (_e, mode: AddressTargetMode) => {
    store.setAddressMode(mode);
  });

  ipcMain.handle('ui:setSelectedSlot', (_e, slotId: number) => {
    store.setSelectedSlotId(slotId);
    gridManager.notifySlotSelected(slotId);
  });

  ipcMain.handle('ui:setSessionMode', async (_e, mode: SessionMode) => {
    await gridManager.setSessionMode(mode);
    return buildSnapshot();
  });

  ipcMain.handle('ui:setDeveloperMode', (_e, enabled: boolean) => {
    store.setDeveloperMode(enabled);
  });

  ipcMain.handle('ui:setOverlayActive', (_e, active: boolean) => {
    gridManager.setOverlayActive(active);
  });

  ipcMain.handle('ui:setSidePanelMode', (_e, mode: SidePanelMode) => {
    gridManager.setSidePanelMode(mode);
  });

  ipcMain.handle('browser:openIncognito', () => {
    gridManager.openIncognitoWindow();
  });

  ipcMain.handle('ext:togglePin', (_e, extPath: string, pinned?: boolean) => {
    store.toggleExtensionPin(extPath, pinned);
    mainWindow?.webContents.send('ui:configRefresh');
    return gridManager.getExtensionStatuses();
  });

  ipcMain.handle(
    'omnibox:suggest',
    async (_e, rawQuery: string, anchor: { left: number; bottom: number; width: number }) => {
      const q = (rawQuery || '').trim();
      if (!q) {
        floatingPopup.closeOmnibox();
        return [];
      }
      const data = store.getState();
      const items: OmniboxSuggestionItem[] = [];
      const seen = new Set<string>();
      const pushUnique = (item: OmniboxSuggestionItem) => {
        const key = `${item.kind}:${item.label.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          items.push(item);
        }
      };

      const ql = q.toLowerCase();
      for (const bm of data.bookmarks) {
        if (bm.title.toLowerCase().includes(ql) || bm.url.toLowerCase().includes(ql)) {
          pushUnique({ label: bm.title, sublabel: bm.url, url: bm.url, kind: 'bookmark' });
        }
        if (items.length >= 3) break;
      }

      const hist = store.getSlotHistory(data.selectedSlotId || 1);
      for (const h of hist) {
        if (h.title.toLowerCase().includes(ql) || h.url.toLowerCase().includes(ql)) {
          pushUnique({ label: h.title || h.url, sublabel: h.url, url: h.url, kind: 'history' });
        }
        if (items.length >= 5) break;
      }

      try {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 900);
        const resp = await fetch(
          `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(q)}`,
          { signal: ac.signal }
        );
        clearTimeout(timer);
        if (resp.ok) {
          const parsed = (await resp.json()) as [string, string[]];
          if (Array.isArray(parsed?.[1])) {
            for (const s of parsed[1].slice(0, 6)) {
              pushUnique({
                label: s,
                sublabel: 'Google Search',
                url: normalizeUrlInput(s, data.searchEngine),
                kind: 'search'
              });
            }
          }
        }
      } catch {
        // Offline or timeout fallback
      }

      if (items.length === 0) {
        pushUnique({
          label: q,
          sublabel: /^https?:\/\//i.test(q) || /\./.test(q) ? 'Go to site' : 'Search',
          url: normalizeUrlInput(q, data.searchEngine),
          kind: /\./.test(q) && !/\s/.test(q) ? 'url' : 'search'
        });
      }

      floatingPopup.showOmniboxSuggestions(anchor, items.slice(0, 8));
      return items.slice(0, 8);
    }
  );

  ipcMain.handle('omnibox:close', () => {
    floatingPopup.closeOmnibox();
  });

  ipcMain.handle('grid:setDimensions', (_e, cols: number, rows: number) => {
    const safeCols = Math.max(1, Math.min(15, Math.round(cols)));
    const safeRows = Math.max(1, Math.min(15, Math.round(rows)));
    if (safeCols * safeRows > MAX_SLOTS) {
      throw new Error(`Maximum supported simultaneous tabs is ${MAX_SLOTS}.`);
    }
    store.setGridDimensions(safeCols, safeRows);
    const total = safeCols * safeRows;
    if (total > 1) gridManager.ensureOpenTabs(total);
    const open = store.getState().openTabIds;
    const shown = total > 1 ? open.slice(0, total) : open;
    if (!shown.includes(store.getState().selectedSlotId)) store.setSelectedSlotId(shown[0] || 1);
    const zoomed = gridManager.getZoomedSlotId();
    if (zoomed !== null && !shown.includes(zoomed)) gridManager.setZoomedSlot(null);
    if (total === 1) gridManager.dropBlankTabs();
    return buildSnapshot();
  });

  ipcMain.handle(
    'grid:updateBounds',
    (_e, bounds: SlotBoundsPayload[], minToolbarY: number, geminiBounds?: SidePanelBoundsPayload | null) => {
      gridManager.updateBounds(bounds, minToolbarY, geminiBounds);
    }
  );

  ipcMain.handle('grid:setZoomSlot', (_e, slotId: number | null) => {
    gridManager.setZoomedSlot(slotId);
  });

  ipcMain.handle('grid:sleepNonSelected', (_e, selectedSlotId: number) => {
    const data = store.getState();
    const total = Math.max(data.cols * data.rows, MAX_SLOTS);
    gridManager.sleepNonSelectedSlots(selectedSlotId, total);
  });

  ipcMain.handle('grid:wakeVisible', (_e, visibleSlotIds: number[]) => {
    gridManager.wakeVisibleSlots(visibleSlotIds);
  });

  ipcMain.handle('slot:navigate', async (_e, slotId: number, input: string) => {
    await gridManager.navigateSlot(slotId, input);
  });

  ipcMain.handle('slot:navigateAll', async (_e, slotIds: number[], input: string) => {
    await gridManager.navigateAllVisible(slotIds, input);
  });

  ipcMain.handle('slot:back', (_e, slotId: number) => {
    gridManager.goBack(slotId);
  });

  ipcMain.handle('slot:forward', (_e, slotId: number) => {
    gridManager.goForward(slotId);
  });

  ipcMain.handle('slot:reload', (_e, slotId: number) => {
    gridManager.reload(slotId);
  });

  ipcMain.handle('slot:sleep', (_e, slotId: number) => {
    gridManager.sleepSlot(slotId);
  });

  ipcMain.handle('slot:wake', (_e, slotId: number) => {
    gridManager.wakeSlot(slotId);
  });

  ipcMain.handle('slot:clearData', async (_e, slotId: number) => {
    await gridManager.clearSlotData(slotId);
  });

  ipcMain.handle('slot:getHistory', (_e, slotId: number) => {
    return store.getSlotHistory(slotId);
  });

  ipcMain.handle('slot:clearHistory', (_e, slotId: number) => {
    store.clearSlotHistory(slotId);
    const slot = gridManager.ensureSlotRecord(slotId);
    slot.state.historyCount = 0;
    gridManager.emitSlotUpdate(slotId);
  });

  ipcMain.handle('slot:getDownloads', (_e, slotId: number) => {
    return store.getSlotDownloads(slotId);
  });

  ipcMain.handle('slot:clearDownloads', (_e, slotId: number) => {
    store.clearSlotDownloads(slotId);
  });

  ipcMain.handle('slot:showDownloadInFolder', (_e, savePath: string) => {
    if (savePath && fs.existsSync(savePath)) {
      shell.showItemInFolder(savePath);
    }
  });

  ipcMain.handle('slot:setProxy', async (_e, slotId: number, proxy: ProxyConfig) => {
    await gridManager.setSlotProxy(slotId, proxy);
  });

  ipcMain.handle('slot:focusView', (_e, slotId: number) => {
    gridManager.focusSlotWebContents(slotId);
  });

  ipcMain.handle('slot:setZoom', (_e, slotId: number, factor: number) => {
    return gridManager.setSlotZoom(slotId, factor);
  });

  ipcMain.handle('slot:setHidden', (_e, slotId: number, hidden: boolean) => {
    gridManager.setSlotHidden(slotId, hidden);
  });

  ipcMain.handle('slot:find', (_e, slotId: number, query: string, forward = true, findNext = false) => {
    gridManager.findInSlot(slotId, query, forward, findNext);
  });

  ipcMain.handle('slot:stopFind', (_e, slotId: number) => {
    gridManager.stopFindInSlot(slotId);
  });

  ipcMain.handle('slot:edit', (_e, slotId: number, action: 'cut' | 'copy' | 'paste' | 'selectAll') => {
    gridManager.slotEditCommand(slotId, action);
  });

  ipcMain.handle('slot:print', (_e, slotId: number) => {
    gridManager.printSlot(slotId);
  });

  ipcMain.handle('slot:devTools', (_e, slotId: number) => {
    gridManager.toggleSlotDevTools(slotId);
  });

  ipcMain.handle('slot:translate', async (_e, slotId: number, targetLang = 'bn') => {
    await gridManager.translateSlot(slotId, targetLang);
  });

  ipcMain.handle('slot:screenshot', async (_e, slotId: number) => {
    return await gridManager.captureSlotScreenshot(slotId);
  });

  ipcMain.handle('vault:setPin', (_e, pin: string) => {
    secretVault.setPin(pin);
    return { hasPin: secretVault.hasPin() };
  });

  ipcMain.handle('vault:unlock', (_e, pin: string) => {
    const ok = secretVault.verifyPin(pin);
    if (ok) {
      isLocked = false;
      gridManager.setOverlayActive(false);
      gridManager.setExtraWindowsHidden(false);
    }
    return { ok };
  });

  ipcMain.handle('vault:lock', () => {
    isLocked = true;
    gridManager.setOverlayActive(true);
    gridManager.setExtraWindowsHidden(true);
  });

  ipcMain.handle('vault:getNotes', () => secretVault.getNotes());
  ipcMain.handle('vault:upsertNote', (_e, note: { id?: string; title: string; content: string }) =>
    secretVault.upsertNote(note)
  );
  ipcMain.handle('vault:deleteNote', (_e, id: string) => secretVault.deleteNote(id));

  ipcMain.handle('vault:getFiles', () => secretVault.getFiles());
  ipcMain.handle('vault:importFile', async () => {
    if (!mainWindow) return secretVault.getFiles();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Add File to Encrypted Secret Vault',
      properties: ['openFile', 'multiSelections']
    });
    if (!res.canceled && res.filePaths.length > 0) {
      for (const fp of res.filePaths) {
        secretVault.importFile(fp);
      }
    }
    return secretVault.getFiles();
  });
  ipcMain.handle('vault:exportFile', async (_e, id: string, suggestedName: string) => {
    if (!mainWindow) return false;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Secret File',
      defaultPath: suggestedName
    });
    if (res.canceled || !res.filePath) return false;
    return secretVault.exportFile(id, res.filePath);
  });
  ipcMain.handle('vault:deleteFile', (_e, id: string) => secretVault.deleteFile(id));

  ipcMain.handle('ext:pickAndAdd', async (_e, target: 'all' | number = 'all') => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Unpacked Chrome Extension Folder (contains manifest.json)',
      properties: ['openDirectory']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }
    return await gridManager.addAndLoadExtension(result.filePaths[0], target);
  });

  ipcMain.handle('ext:toggleEnabled', async (_e, extPath: string, enabled: boolean) => {
    return await gridManager.toggleExtensionEnabled(extPath, enabled);
  });

  ipcMain.handle('ext:openPopup', async (_e, slotId: number, extPath: string, preferOptions = false) => {
    return await gridManager.openExtensionPopup(slotId, extPath, preferOptions);
  });

  ipcMain.handle('ext:reload', async (_e, extPath: string) => {
    return await gridManager.reloadExtension(extPath);
  });

  ipcMain.handle('ext:remove', (_e, extPath: string) => {
    return gridManager.removeExtension(extPath);
  });

  ipcMain.handle('ext:list', () => {
    return gridManager.getExtensionStatuses();
  });

  ipcMain.handle('workspace:switchOperator', (_e, operatorId: string) => {
    store.setActiveOperator(operatorId);
    return buildSnapshot();
  });

  ipcMain.handle('workspace:renameOperator', (_e, operatorId: string, name: string) => {
    return store.renameOperator(operatorId, name);
  });

  ipcMain.handle('workspace:savePreset', (_e, name: string) => {
    const data = store.getState();
    const total = data.cols * data.rows;
    const slotUrls: Record<number, string> = {};
    const slotProxies: Record<number, ProxyConfig> = {};

    for (let i = 1; i <= total; i++) {
      const slotData = store.getSlotData(i);
      slotUrls[i] = slotData.url;
      slotProxies[i] = { ...slotData.proxy };
    }

    const preset: WorkspacePreset = {
      id: `preset-${Date.now()}`,
      name: name.trim() || `${data.cols}x${data.rows} Setup`,
      operatorId: data.activeOperatorId,
      cols: data.cols,
      rows: data.rows,
      slotUrls,
      slotProxies,
      updatedAt: Date.now()
    };

    return store.saveWorkspacePreset(preset);
  });

  ipcMain.handle('workspace:loadPreset', async (_e, presetId: string) => {
    const preset = store.getPresets().find((p) => p.id === presetId);
    if (!preset) {
      throw new Error('Workspace preset not found.');
    }
    await gridManager.applyWorkspacePreset(preset);
    return buildSnapshot();
  });

  ipcMain.handle('workspace:deletePreset', (_e, presetId: string) => {
    return store.deleteWorkspacePreset(presetId);
  });

  ipcMain.handle('chrome:launchExternalGrid', async (_e, options: ChromeLauncherOptions) => {
    try {
      const scriptPath = resolveChromeLauncherScript();
      const args = [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
        '-Cols',
        String(options.cols),
        '-Rows',
        String(options.rows),
        '-Url',
        options.baseUrl || 'https://www.google.com'
      ];

      if (options.slotUrls && Object.keys(options.slotUrls).length > 0) {
        const tmpJson = path.join(os.tmpdir(), `cybercore-slots-${Date.now()}.json`);
        fs.writeFileSync(tmpJson, JSON.stringify(options.slotUrls), 'utf-8');
        args.push('-SlotUrlsJson', tmpJson);
      }

      if (options.profileRoot && options.profileRoot.trim()) {
        args.push('-ProfileRoot', options.profileRoot.trim());
      }
      if (options.chromePath && options.chromePath.trim()) {
        args.push('-ChromePath', options.chromePath.trim());
      }

      const child = spawn('powershell.exe', args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
      child.unref();

      return {
        ok: true,
        message: `Launched external Chrome ${options.cols}x${options.rows} multi-profile grid (${options.cols * options.rows} isolated windows).`
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err)
      };
    }
  });
}

export function initCyberApp(win: BrowserWindow, isVaultMode: boolean): void {
  mainWindow = win;
  store = new AppStore();
  secretVault = new SecretVaultStore();
  githubVault = new GithubVaultService(store);
  isLocked = secretVault.hasPin();
  gridManager = new GridManager(win, store);
  gridManager.attachGithubVault(githubVault);
  floatingPopup = new FloatingPopupController(win, store, gridManager);
  setTimeout(() => floatingPopup.prewarm(), 1500);
  if (isLocked) {
    gridManager.setOverlayActive(true);
  }

  registerCoreIpcHandlers();

  const triggerSyncBounds = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ui:syncBounds');
    }
  };
  win.on('resize', triggerSyncBounds);
  win.on('maximize', () => setTimeout(triggerSyncBounds, 80));
  win.on('unmaximize', () => setTimeout(triggerSyncBounds, 80));

  win.on('closed', () => {
    floatingPopup.close();
    store.flushSync();
    gridManager.destroyAll();
    mainWindow = null;
  });

  app.on('before-quit', () => {
    store?.flushSync();
  });

  if (isVaultMode) {
    void win.loadURL('cybercore://app/index.html');
  } else {
    const indexHtmlPath = path.join(__dirname, '..', 'renderer', 'index.html');
    void win.loadFile(indexHtmlPath);
  }
}

// Explicit CommonJS export for encrypted vault evaluation
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { initCyberApp };
}
