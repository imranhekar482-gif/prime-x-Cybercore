import { contextBridge, ipcRenderer } from 'electron';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { injectBrowserAction } = require('electron-chrome-extensions/browser-action') as {
  injectBrowserAction: () => void;
};
import {
  AddressTargetMode,
  AppConfigSnapshot,
  BookmarkEntry,
  ChromeLauncherOptions,
  DownloadEntry,
  ExtensionRecord,
  FindResultPayload,
  HistoryEntry,
  NewTabShortcut,
  OperatorProfile,
  ProxyConfig,
  SearchEngineId,
  SecretFileEntry,
  SecretNoteEntry,
  SessionMode,
  SidePanelBoundsPayload,
  SidePanelMode,
  SlotBoundsPayload,
  SlotRuntimeState,
  ThemeMode,
  UpdateStatusPayload,
  WorkspacePreset
} from '../shared/types';

export interface GridApi {
  getSnapshot: () => Promise<AppConfigSnapshot>;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  getUpdateStatus: () => Promise<UpdateStatusPayload>;
  checkForUpdates: () => Promise<UpdateStatusPayload>;
  quitAndInstallUpdate: () => Promise<void>;

  setTheme: (theme: ThemeMode) => Promise<void>;
  setAccentColor: (color: string) => Promise<void>;
  onForwardKey: (callback: (k: { key: string; ctrl: boolean; shift: boolean; alt: boolean }) => void) => void;
  captureStage: () => Promise<Array<{ x: number; y: number; width: number; height: number; image: string }>>;
  beginTabSlide: (from: number, to: number, direction: number) => void;
  moveTabSlide: (progress: number) => void;
  endTabSlide: () => void;
  setPanelShift: (px: number) => void;
  setWallpaper: (update: { image?: string | null; dim: number; blur: number }) => Promise<void>;
  setShowBookmarksBar: (show: boolean) => Promise<void>;
  setSearchEngine: (engine: SearchEngineId) => Promise<void>;
  addBookmark: (title: string, url: string) => Promise<BookmarkEntry[]>;
  listTasks: () => Promise<Array<{ slotId: number; name: string; memoryMb: number; cpu: number; sleeping: boolean }>>;
  openNewWindow: () => Promise<void>;
  lookupSite: (text: string) => Promise<{ url: string; title: string; icon: string } | null>;
  preconnect: (url: string) => void;
  getBookmarkIcons: () => Promise<Record<string, string>>;
  removeBookmark: (id: string) => Promise<BookmarkEntry[]>;
  reorderBookmarks: (ids: string[]) => Promise<BookmarkEntry[]>;
  reorderTabs: (ids: number[]) => Promise<number[]>;
  createTab: (url?: string) => Promise<AppConfigSnapshot>;
  closeTab: (slotId: number) => Promise<AppConfigSnapshot>;
  closeTabs: (slotIds: number[]) => Promise<AppConfigSnapshot>;
  showTabMenu: (slotId: number) => Promise<string | null>;
  addNewTabShortcut: (title: string, url: string, icon?: string) => Promise<NewTabShortcut[]>;
  updateNewTabShortcut: (id: string, title: string, url: string, icon?: string) => Promise<NewTabShortcut[]>;
  removeNewTabShortcut: (id: string) => Promise<NewTabShortcut[]>;
  reloadGeminiPanel: () => Promise<void>;
  setSidePanelMode: (mode: SidePanelMode) => Promise<void>;
  openIncognitoWindow: () => Promise<void>;
  openFloatingPopup: (kind: 'menu' | 'apps' | 'account' | 'extensions', rightOffset?: number, topOffset?: number) => Promise<void>;
  suggestOmnibox: (query: string, anchor: { left: number; bottom: number; width: number }) => Promise<unknown[]>;
  closeOmniboxSuggestions: () => Promise<void>;
  popupExec: (payload: { cmd: string; arg?: unknown }) => Promise<{ ok: boolean }>;
  setAddressMode: (mode: AddressTargetMode) => Promise<void>;
  setSelectedSlot: (slotId: number) => Promise<void>;
  setSessionMode: (mode: SessionMode) => Promise<AppConfigSnapshot>;
  setDeveloperMode: (enabled: boolean) => Promise<void>;
  setOverlayActive: (active: boolean) => Promise<void>;

  setGridDimensions: (cols: number, rows: number) => Promise<AppConfigSnapshot>;
  updateSlotBounds: (
    bounds: SlotBoundsPayload[],
    minToolbarY: number,
    geminiBounds?: SidePanelBoundsPayload | null
  ) => Promise<void>;
  setZoomSlot: (slotId: number | null) => Promise<void>;
  sleepNonSelected: (selectedSlotId: number) => Promise<void>;
  wakeVisible: (visibleSlotIds: number[]) => Promise<void>;

  navigateSlot: (slotId: number, input: string) => Promise<void>;
  navigateAll: (slotIds: number[], input: string) => Promise<void>;
  goBack: (slotId: number) => Promise<void>;
  goForward: (slotId: number) => Promise<void>;
  reloadSlot: (slotId: number) => Promise<void>;
  sleepSlot: (slotId: number) => Promise<void>;
  wakeSlot: (slotId: number) => Promise<void>;
  clearSlotData: (slotId: number) => Promise<void>;
  getSlotHistory: (slotId: number) => Promise<HistoryEntry[]>;
  clearSlotHistory: (slotId: number) => Promise<void>;
  getSlotDownloads: (slotId: number) => Promise<DownloadEntry[]>;
  clearSlotDownloads: (slotId: number) => Promise<void>;
  showDownloadInFolder: (savePath: string) => Promise<void>;
  setSlotProxy: (slotId: number, proxy: ProxyConfig) => Promise<void>;
  focusSlotView: (slotId: number) => Promise<void>;
  setSlotZoom: (slotId: number, factor: number) => Promise<number>;
  setSlotHidden: (slotId: number, hidden: boolean) => Promise<void>;
  findInSlot: (slotId: number, query: string, forward?: boolean, findNext?: boolean) => Promise<void>;
  stopFindInSlot: (slotId: number) => Promise<void>;
  slotEditCommand: (slotId: number, action: 'cut' | 'copy' | 'paste' | 'selectAll') => Promise<void>;
  printSlot: (slotId: number) => Promise<void>;
  toggleSlotDevTools: (slotId: number) => Promise<void>;
  translateSlot: (slotId: number, targetLang?: string) => Promise<void>;
  captureSlotScreenshot: (slotId: number) => Promise<{ ok: boolean; path?: string }>;

  setVaultPin: (pin: string) => Promise<{ hasPin: boolean }>;
  unlockVault: (pin: string) => Promise<{ ok: boolean }>;
  lockVault: () => Promise<void>;
  getSecretNotes: () => Promise<SecretNoteEntry[]>;
  upsertSecretNote: (note: { id?: string; title: string; content: string }) => Promise<SecretNoteEntry[]>;
  deleteSecretNote: (id: string) => Promise<SecretNoteEntry[]>;
  getSecretFiles: () => Promise<SecretFileEntry[]>;
  importSecretFile: () => Promise<SecretFileEntry[]>;
  exportSecretFile: (id: string, suggestedName: string) => Promise<boolean>;
  deleteSecretFile: (id: string) => Promise<SecretFileEntry[]>;

  pickAndAddExtension: (target?: 'all' | number) => Promise<ExtensionRecord | null>;
  toggleExtensionEnabled: (extPath: string, enabled: boolean) => Promise<ExtensionRecord[]>;
  reloadExtension: (extPath: string) => Promise<ExtensionRecord[]>;
  openExtensionPopup: (slotId: number, extPath: string, preferOptions?: boolean) => Promise<{ ok: boolean; message?: string }>;
  removeExtension: (extPath: string) => Promise<ExtensionRecord[]>;
  toggleExtensionPin: (extPath: string, pinned?: boolean) => Promise<ExtensionRecord[]>;
  listExtensions: () => Promise<ExtensionRecord[]>;

  switchOperator: (operatorId: string) => Promise<AppConfigSnapshot>;
  renameOperator: (operatorId: string, name: string) => Promise<OperatorProfile[]>;
  saveWorkspacePreset: (name: string) => Promise<WorkspacePreset[]>;
  loadWorkspacePreset: (presetId: string) => Promise<AppConfigSnapshot>;
  deleteWorkspacePreset: (presetId: string) => Promise<WorkspacePreset[]>;

  launchExternalChromeGrid: (options: ChromeLauncherOptions) => Promise<{ ok: boolean; message: string }>;

  onSlotUpdated: (callback: (state: SlotRuntimeState) => void) => () => void;
  onSlotSelected: (callback: (slotId: number) => void) => () => void;
  onFoundInPage: (callback: (payload: FindResultPayload) => void) => () => void;
  onDownloadUpdated: (callback: (entry: DownloadEntry) => void) => () => void;
  onWindowMaximizedChanged: (callback: (isMaximized: boolean) => void) => () => void;
  onUpdateStatus: (callback: (status: UpdateStatusPayload) => void) => () => void;
  onShortcutsUpdated: (callback: (shortcuts: NewTabShortcut[]) => void) => () => void;
  onOpenCustomize: (callback: () => void) => () => void;
  onOpenGeminiPanel: (callback: () => void) => () => void;
  onOpenSidePanel: (callback: (payload: { mode: SidePanelMode }) => void) => () => void;
  onConfigRefresh: (callback: () => void) => () => void;
  onSyncBounds: (callback: () => void) => () => void;
  onSnapshotRefresh: (callback: () => void) => () => void;
  onOpenModalKind: (callback: (kind: string) => void) => () => void;
  onTriggerAction: (callback: (action: string) => void) => () => void;
}

const api: GridApi = {
  getSnapshot: () => ipcRenderer.invoke('app:getSnapshot'),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggleMaximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  getUpdateStatus: () => ipcRenderer.invoke('updater:getStatus'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('updater:quitAndInstall'),

  setTheme: (theme) => ipcRenderer.invoke('ui:setTheme', theme),
  onForwardKey: (callback) => {
    ipcRenderer.on('ui:forwardKey', (_e, k) => callback(k));
  },
  captureStage: () => ipcRenderer.invoke('motion:captureStage'),
  beginTabSlide: (from, to, direction) => ipcRenderer.send('motion:beginTabSlide', from, to, direction),
  moveTabSlide: (progress) => ipcRenderer.send('motion:moveTabSlide', progress),
  endTabSlide: () => ipcRenderer.send('motion:endTabSlide'),
  setPanelShift: (px) => ipcRenderer.send('motion:panelShift', px),
  setWallpaper: (update) => ipcRenderer.invoke('ui:setWallpaper', update),
  setAccentColor: (color) => ipcRenderer.invoke('ui:setAccentColor', color),
  setShowBookmarksBar: (show) => ipcRenderer.invoke('ui:setShowBookmarksBar', show),
  setSearchEngine: (engine) => ipcRenderer.invoke('ui:setSearchEngine', engine),
  addBookmark: (title, url) => ipcRenderer.invoke('bookmarks:add', title, url),
  listTasks: () => ipcRenderer.invoke('tasks:list'),
  openNewWindow: () => ipcRenderer.invoke('window:new'),
  lookupSite: (text) => ipcRenderer.invoke('site:lookup', text),
  preconnect: (url) => ipcRenderer.send('net:preconnect', url),
  getBookmarkIcons: () => ipcRenderer.invoke('bookmarks:icons'),
  removeBookmark: (id) => ipcRenderer.invoke('bookmarks:remove', id),
  reorderBookmarks: (ids) => ipcRenderer.invoke('bookmarks:reorder', ids),
  reorderTabs: (ids) => ipcRenderer.invoke('tabs:reorder', ids),
  createTab: (url) => ipcRenderer.invoke('tabs:create', url),
  closeTab: (slotId) => ipcRenderer.invoke('tabs:close', slotId),
  closeTabs: (slotIds) => ipcRenderer.invoke('tabs:closeMany', slotIds),
  showTabMenu: (slotId) => ipcRenderer.invoke('tabs:menu', slotId),
  addNewTabShortcut: (title, url, icon) => ipcRenderer.invoke('shortcuts:add', title, url, icon),
  updateNewTabShortcut: (id, title, url, icon) => ipcRenderer.invoke('shortcuts:update', id, title, url, icon),
  removeNewTabShortcut: (id) => ipcRenderer.invoke('shortcuts:remove', id),
  reloadGeminiPanel: () => ipcRenderer.invoke('gemini:reload'),
  setSidePanelMode: (mode) => ipcRenderer.invoke('ui:setSidePanelMode', mode),
  openIncognitoWindow: () => ipcRenderer.invoke('browser:openIncognito'),
  openFloatingPopup: (kind, rightOffset = 12, topOffset = 76) =>
    ipcRenderer.invoke('popup:open', kind, rightOffset, topOffset),
  suggestOmnibox: (query, anchor) => ipcRenderer.invoke('omnibox:suggest', query, anchor),
  closeOmniboxSuggestions: () => ipcRenderer.invoke('omnibox:close'),
  popupExec: (payload) => ipcRenderer.invoke('popup:exec', payload),
  setAddressMode: (mode) => ipcRenderer.invoke('ui:setAddressMode', mode),
  setSelectedSlot: (slotId) => ipcRenderer.invoke('ui:setSelectedSlot', slotId),
  setSessionMode: (mode) => ipcRenderer.invoke('ui:setSessionMode', mode),
  setDeveloperMode: (enabled) => ipcRenderer.invoke('ui:setDeveloperMode', enabled),
  setOverlayActive: (active) => ipcRenderer.invoke('ui:setOverlayActive', active),

  setGridDimensions: (cols, rows) => ipcRenderer.invoke('grid:setDimensions', cols, rows),
  updateSlotBounds: (bounds, minToolbarY, geminiBounds) =>
    ipcRenderer.invoke('grid:updateBounds', bounds, minToolbarY, geminiBounds),
  setZoomSlot: (slotId) => ipcRenderer.invoke('grid:setZoomSlot', slotId),
  sleepNonSelected: (selectedSlotId) => ipcRenderer.invoke('grid:sleepNonSelected', selectedSlotId),
  wakeVisible: (visibleSlotIds) => ipcRenderer.invoke('grid:wakeVisible', visibleSlotIds),

  navigateSlot: (slotId, input) => ipcRenderer.invoke('slot:navigate', slotId, input),
  navigateAll: (slotIds, input) => ipcRenderer.invoke('slot:navigateAll', slotIds, input),
  goBack: (slotId) => ipcRenderer.invoke('slot:back', slotId),
  goForward: (slotId) => ipcRenderer.invoke('slot:forward', slotId),
  reloadSlot: (slotId) => ipcRenderer.invoke('slot:reload', slotId),
  sleepSlot: (slotId) => ipcRenderer.invoke('slot:sleep', slotId),
  wakeSlot: (slotId) => ipcRenderer.invoke('slot:wake', slotId),
  clearSlotData: (slotId) => ipcRenderer.invoke('slot:clearData', slotId),
  getSlotHistory: (slotId) => ipcRenderer.invoke('slot:getHistory', slotId),
  clearSlotHistory: (slotId) => ipcRenderer.invoke('slot:clearHistory', slotId),
  getSlotDownloads: (slotId) => ipcRenderer.invoke('slot:getDownloads', slotId),
  clearSlotDownloads: (slotId) => ipcRenderer.invoke('slot:clearDownloads', slotId),
  showDownloadInFolder: (savePath) => ipcRenderer.invoke('slot:showDownloadInFolder', savePath),
  setSlotProxy: (slotId, proxy) => ipcRenderer.invoke('slot:setProxy', slotId, proxy),
  focusSlotView: (slotId) => ipcRenderer.invoke('slot:focusView', slotId),
  setSlotZoom: (slotId, factor) => ipcRenderer.invoke('slot:setZoom', slotId, factor),
  setSlotHidden: (slotId, hidden) => ipcRenderer.invoke('slot:setHidden', slotId, hidden),
  findInSlot: (slotId, query, forward = true, findNext = false) =>
    ipcRenderer.invoke('slot:find', slotId, query, forward, findNext),
  stopFindInSlot: (slotId) => ipcRenderer.invoke('slot:stopFind', slotId),
  slotEditCommand: (slotId, action) => ipcRenderer.invoke('slot:edit', slotId, action),
  printSlot: (slotId) => ipcRenderer.invoke('slot:print', slotId),
  toggleSlotDevTools: (slotId) => ipcRenderer.invoke('slot:devTools', slotId),
  translateSlot: (slotId, targetLang = 'bn') => ipcRenderer.invoke('slot:translate', slotId, targetLang),
  captureSlotScreenshot: (slotId) => ipcRenderer.invoke('slot:screenshot', slotId),

  setVaultPin: (pin) => ipcRenderer.invoke('vault:setPin', pin),
  unlockVault: (pin) => ipcRenderer.invoke('vault:unlock', pin),
  lockVault: () => ipcRenderer.invoke('vault:lock'),
  getSecretNotes: () => ipcRenderer.invoke('vault:getNotes'),
  upsertSecretNote: (note) => ipcRenderer.invoke('vault:upsertNote', note),
  deleteSecretNote: (id) => ipcRenderer.invoke('vault:deleteNote', id),
  getSecretFiles: () => ipcRenderer.invoke('vault:getFiles'),
  importSecretFile: () => ipcRenderer.invoke('vault:importFile'),
  exportSecretFile: (id, suggestedName) => ipcRenderer.invoke('vault:exportFile', id, suggestedName),
  deleteSecretFile: (id) => ipcRenderer.invoke('vault:deleteFile', id),

  pickAndAddExtension: (target = 'all') => ipcRenderer.invoke('ext:pickAndAdd', target),
  toggleExtensionEnabled: (extPath, enabled) =>
    ipcRenderer.invoke('ext:toggleEnabled', extPath, enabled),
  reloadExtension: (extPath) => ipcRenderer.invoke('ext:reload', extPath),
  openExtensionPopup: (slotId, extPath, preferOptions = false) =>
    ipcRenderer.invoke('ext:openPopup', slotId, extPath, preferOptions),
  removeExtension: (extPath) => ipcRenderer.invoke('ext:remove', extPath),
  toggleExtensionPin: (extPath, pinned) => ipcRenderer.invoke('ext:togglePin', extPath, pinned),
  listExtensions: () => ipcRenderer.invoke('ext:list'),

  switchOperator: (operatorId) => ipcRenderer.invoke('workspace:switchOperator', operatorId),
  renameOperator: (operatorId, name) => ipcRenderer.invoke('workspace:renameOperator', operatorId, name),
  saveWorkspacePreset: (name) => ipcRenderer.invoke('workspace:savePreset', name),
  loadWorkspacePreset: (presetId) => ipcRenderer.invoke('workspace:loadPreset', presetId),
  deleteWorkspacePreset: (presetId) => ipcRenderer.invoke('workspace:deletePreset', presetId),

  launchExternalChromeGrid: (options) => ipcRenderer.invoke('chrome:launchExternalGrid', options),

  onSlotUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: SlotRuntimeState) => callback(state);
    ipcRenderer.on('slot:updated', listener);
    return () => ipcRenderer.removeListener('slot:updated', listener);
  },

  onSlotSelected: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, slotId: number) => callback(slotId);
    ipcRenderer.on('slot:selected', listener);
    return () => ipcRenderer.removeListener('slot:selected', listener);
  },

  onFoundInPage: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: FindResultPayload) => callback(payload);
    ipcRenderer.on('slot:foundInPage', listener);
    return () => ipcRenderer.removeListener('slot:foundInPage', listener);
  },

  onDownloadUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, entry: DownloadEntry) => callback(entry);
    ipcRenderer.on('slot:downloadUpdated', listener);
    return () => ipcRenderer.removeListener('slot:downloadUpdated', listener);
  },

  onWindowMaximizedChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, isMaximized: boolean) =>
      callback(isMaximized);
    ipcRenderer.on('window:maximizedChanged', listener);
    return () => ipcRenderer.removeListener('window:maximizedChanged', listener);
  },

  onUpdateStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatusPayload) =>
      callback(status);
    ipcRenderer.on('updater:status', listener);
    return () => ipcRenderer.removeListener('updater:status', listener);
  },

  onShortcutsUpdated: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, shortcuts: NewTabShortcut[]) =>
      callback(shortcuts);
    ipcRenderer.on('ui:shortcutsUpdated', listener);
    return () => ipcRenderer.removeListener('ui:shortcutsUpdated', listener);
  },

  onOpenCustomize: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('ui:openCustomize', listener);
    return () => ipcRenderer.removeListener('ui:openCustomize', listener);
  },

  onOpenGeminiPanel: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('ui:openGeminiPanel', listener);
    return () => ipcRenderer.removeListener('ui:openGeminiPanel', listener);
  },

  onOpenSidePanel: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: { mode: SidePanelMode }) =>
      callback(payload);
    ipcRenderer.on('ui:openSidePanel', listener);
    return () => ipcRenderer.removeListener('ui:openSidePanel', listener);
  },

  onConfigRefresh: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('ui:configRefresh', listener);
    return () => ipcRenderer.removeListener('ui:configRefresh', listener);
  },

  onSyncBounds: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('ui:syncBounds', listener);
    return () => ipcRenderer.removeListener('ui:syncBounds', listener);
  },

  onSnapshotRefresh: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('ui:snapshotRefresh', listener);
    return () => ipcRenderer.removeListener('ui:snapshotRefresh', listener);
  },

  onOpenModalKind: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, kind: string) => callback(kind);
    ipcRenderer.on('ui:openModalKind', listener);
    return () => ipcRenderer.removeListener('ui:openModalKind', listener);
  },

  onTriggerAction: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => callback(action);
    ipcRenderer.on('ui:triggerAction', listener);
    return () => ipcRenderer.removeListener('ui:triggerAction', listener);
  }
};

contextBridge.exposeInMainWorld('gridApi', api);

try {
  injectBrowserAction();
} catch (err) {
  console.error('[preload] injectBrowserAction failed:', err);
}
