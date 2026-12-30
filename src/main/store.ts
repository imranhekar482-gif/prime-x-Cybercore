import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import {
  AddressTargetMode,
  BookmarkEntry,
  DownloadEntry,
  ExtensionRecord,
  GithubVaultConfig,
  HistoryEntry,
  NewTabShortcut,
  OperatorProfile,
  ProxyConfig,
  QuickLink,
  SearchEngineId,
  SessionMode,
  SlotPersistedData,
  ThemeMode,
  WorkspacePreset
} from '../shared/types';

export interface PersistedStoreSchema {
  theme: ThemeMode;
  accentColor: string;
  showBookmarksBar: boolean;
  showShortcuts: boolean;
  shortcutsCompact: boolean;
  voicePermissionsAllowed: boolean;
  pinNewExtensions: boolean;
  translateEnabled?: boolean;
  translateTargetLang?: string;
  translateAlwaysEnglish?: boolean;
  translateNeverSites?: string[];
  defaultExtensionsSeeded?: boolean;
  githubVault?: GithubVaultConfig;
  searchEngine: SearchEngineId;
  cols: number;
  rows: number;
  paneCount?: number;
  openTabIds: number[];
  chromeLayoutMigrated?: boolean;
  newTabMigrated?: boolean;
  bookmarksAdded?: boolean;
  selectedSlotId: number;
  addressMode: AddressTargetMode;
  sessionMode: SessionMode;
  sessionModeExplicit?: boolean;
  developerMode: boolean;
  activeOperatorId: string;
  operators: OperatorProfile[];
  presets: WorkspacePreset[];
  extensions: ExtensionRecord[];
  quickLinks: QuickLink[];
  bookmarks: BookmarkEntry[];
  newTabShortcuts: NewTabShortcut[];
  slots: Record<number, SlotPersistedData>;
}

const DEFAULT_PROXY: ProxyConfig = {
  enabled: false,
  protocol: 'http',
  host: '',
  port: 8080,
  username: '',
  password: '',
  bypassRules: 'localhost,127.0.0.1'
};

const DEFAULT_QUICK_LINKS: QuickLink[] = [
  { id: 'google', label: 'Search', url: 'https://www.google.com', color: '#4285F4' },
  { id: 'maps', label: 'Maps', url: 'https://maps.google.com', color: '#34A853' },
  { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com', color: '#FF0000' },
  { id: 'gemini', label: 'Gemini', url: 'https://gemini.google.com', color: '#8E24AA' },
  { id: 'gmail', label: 'Gmail', url: 'https://mail.google.com', color: '#EA4335' },
  { id: 'drive', label: 'Drive', url: 'https://drive.google.com', color: '#0F9D58' },
  { id: 'translate', label: 'Translate', url: 'https://translate.google.com', color: '#4285F4' },
  { id: 'photos', label: 'Photos', url: 'https://photos.google.com', color: '#F4B400' },
  { id: 'calendar', label: 'Calendar', url: 'https://calendar.google.com', color: '#1A73E8' },
  { id: 'meet', label: 'Meet', url: 'https://meet.google.com', color: '#00897B' },
  { id: 'docs', label: 'Docs', url: 'https://docs.google.com', color: '#4285F4' },
  { id: 'sheets', label: 'Sheets', url: 'https://sheets.google.com', color: '#0F9D58' },
  { id: 'slides', label: 'Slides', url: 'https://slides.google.com', color: '#F4B400' },
  { id: 'keep', label: 'Keep', url: 'https://keep.google.com', color: '#FBBC05' },
  { id: 'news', label: 'News', url: 'https://news.google.com', color: '#1A73E8' },
  { id: 'contacts', label: 'Contacts', url: 'https://contacts.google.com', color: '#1967D2' },
  { id: 'aistudio', label: 'AI Studio', url: 'https://aistudio.google.com', color: '#6366F1' },
  { id: 'notebooklm', label: 'NotebookLM', url: 'https://notebooklm.google.com', color: '#10B981' }
];

const DEFAULT_BOOKMARKS: BookmarkEntry[] = [
  { id: 'bm-google', title: 'Google', url: 'https://www.google.com', createdAt: 1 },
  { id: 'bm-gemini', title: 'Gemini', url: 'https://gemini.google.com', createdAt: 2 },
  { id: 'bm-youtube', title: 'YouTube', url: 'https://www.youtube.com', createdAt: 3 },
  { id: 'bm-gmail', title: 'Gmail', url: 'https://mail.google.com', createdAt: 4 },
  { id: 'bm-translate', title: 'Translate', url: 'https://translate.google.com', createdAt: 5 },
  { id: 'bm-facebook', title: 'Facebook', url: 'https://www.facebook.com', createdAt: 6 },
  { id: 'bm-whatsapp', title: 'WhatsApp', url: 'https://web.whatsapp.com', createdAt: 7 },
  { id: 'bm-drive', title: 'Drive', url: 'https://drive.google.com', createdAt: 8 },
  { id: 'bm-tiktok', title: 'TikTok', url: 'https://www.tiktok.com', createdAt: 9 },
  { id: 'bm-maps', title: 'Maps', url: 'https://maps.google.com', createdAt: 10 },
  { id: 'bm-photos', title: 'Photos', url: 'https://photos.google.com', createdAt: 11 }
];
/** Sites added to the top row in 2.5.4; existing users get them once */
const ADDED_BOOKMARKS = ['bm-facebook', 'bm-whatsapp', 'bm-drive', 'bm-tiktok', 'bm-maps', 'bm-photos'];

function withAddedBookmarks(saved: BookmarkEntry[] | undefined, done: boolean): BookmarkEntry[] {
  if (!Array.isArray(saved) || (!done && saved.length === 0)) return DEFAULT_BOOKMARKS.map((b) => ({ ...b }));
  if (done) return saved;
  const has = (url: string): boolean => saved.some((b) => b.url.replace(/\/$/, '') === url);
  return [...saved, ...DEFAULT_BOOKMARKS.filter((b) => ADDED_BOOKMARKS.includes(b.id) && !has(b.url))];
}

const DEFAULT_NEWTAB_SHORTCUTS: NewTabShortcut[] = [
  { id: 'sc-gemini', title: 'Gemini', url: 'https://gemini.google.com' },
  { id: 'sc-youtube', title: 'YouTube', url: 'https://www.youtube.com' },
  { id: 'sc-gmail', title: 'Gmail', url: 'https://mail.google.com' },
  { id: 'sc-tiktok', title: 'TikTok', url: 'https://www.tiktok.com' },
  { id: 'sc-translate', title: 'Translate', url: 'https://translate.google.com' },
  { id: 'sc-tradingview', title: 'TradingView', url: 'https://www.tradingview.com' },
  { id: 'sc-finora', title: 'Finora', url: 'https://finora.trade' },
  { id: 'sc-drive', title: 'Drive', url: 'https://drive.google.com' }
];

const DEFAULT_OPERATORS: OperatorProfile[] = [
  { id: 'op-1', name: 'Operator 1' },
  { id: 'op-2', name: 'Operator 2' },
  { id: 'op-3', name: 'Operator 3' },
  { id: 'op-4', name: 'Operator 4' },
  { id: 'op-5', name: 'Operator 5' }
];

const MAX_HISTORY_PER_SLOT = 500;

export function createDefaultProxy(): ProxyConfig {
  return { ...DEFAULT_PROXY };
}

export class AppStore {
  private filePath: string;
  private data: PersistedStoreSchema;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.filePath = path.join(userData, 'ChromeProfileData.json');
    const legacyPaths = [
      path.join(userData, 'primex-cybercore-store.json'),
      path.join(userData, 'primex-shadow-store.json'),
      path.join(userData, 'primex-hax-store.json'),
      path.join(userData, 'primex-prism-store.json'),
      path.join(userData, 'primex-multibrowser-store.json'),
      path.join(userData, 'gridbrowser-store.json')
    ];
    if (!fs.existsSync(this.filePath)) {
      const foundLegacy = legacyPaths.find((p) => fs.existsSync(p));
      if (foundLegacy) {
        fs.copyFileSync(foundLegacy, this.filePath);
      }
    }
    this.data = this.loadFromDisk();
  }

  private getDefaultData(): PersistedStoreSchema {
    return {
      theme: 'dark',
      accentColor: '#4c8dff',
      showBookmarksBar: true,
      showShortcuts: true,
      shortcutsCompact: false,
      voicePermissionsAllowed: true,
      pinNewExtensions: true,
      translateEnabled: true,
      translateTargetLang: 'bn',
      translateAlwaysEnglish: false,
      translateNeverSites: [],
      defaultExtensionsSeeded: false,
      searchEngine: 'google',
      cols: 1,
      rows: 1,
      openTabIds: [1],
      chromeLayoutMigrated: true,
      newTabMigrated: true,
      bookmarksAdded: true,
      selectedSlotId: 1,
      addressMode: 'selected',
      sessionMode: 'isolated',
      sessionModeExplicit: false,
      developerMode: true,
      activeOperatorId: 'op-1',
      operators: DEFAULT_OPERATORS.map((op) => ({ ...op })),
      presets: [],
      extensions: [],
      quickLinks: DEFAULT_QUICK_LINKS.map((l) => ({ ...l })),
      bookmarks: DEFAULT_BOOKMARKS.map((b) => ({ ...b })),
      newTabShortcuts: DEFAULT_NEWTAB_SHORTCUTS.map((s) => ({ ...s })),
      slots: {}
    };
  }

  private loadFromDisk(): PersistedStoreSchema {
    const defaults = this.getDefaultData();
    try {
      if (!fs.existsSync(this.filePath)) {
        return defaults;
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedStoreSchema>;
      let cols = typeof parsed.cols === 'number' ? Math.max(1, Math.min(15, parsed.cols)) : defaults.cols;
      let rows = typeof parsed.rows === 'number' ? Math.max(1, Math.min(15, parsed.rows)) : defaults.rows;
      if (cols * rows > 15) {
        cols = 5;
        rows = 3;
      }
      const slotsObj = parsed.slots && typeof parsed.slots === 'object' ? parsed.slots : {};
      // Upgrade older 2x2 grid or bare google.com installs cleanly into Chrome New Tab (1x1) once
      if (!parsed.chromeLayoutMigrated || !parsed.newTabMigrated) {
        cols = 1;
        rows = 1;
        const s1 = slotsObj[1];
        const bare = (s1?.url || '').replace(/\/+$/, '');
        if (!s1 || !bare || bare === 'https://www.google.com' || bare.startsWith('https://www.google.com/?')) {
          slotsObj[1] = {
            url: 'cybercore://newtab',
            proxy: s1?.proxy || createDefaultProxy(),
            history: s1?.history || [],
            downloads: s1?.downloads || []
          };
        }
      }
      // Start like Chrome does, with one New Tab. Logins live in the tab's own session, so they stay.
      // A multi-tab layout the user set up comes back as it was.
      // It is the tab last used, not always tab 1: with separate logins per tab, that is where the user is signed in.
      const savedTabs = Array.isArray(parsed.openTabIds)
        ? parsed.openTabIds.filter((n) => typeof n === 'number' && n >= 1 && n <= 15)
        : [];
      const single = cols * rows === 1;
      const lastTab =
        parsed.selectedSlotId && savedTabs.includes(parsed.selectedSlotId) ? parsed.selectedSlotId : savedTabs[0] || 1;
      const rawOpenTabs = single ? [lastTab] : savedTabs;
      if (single && slotsObj[lastTab]) slotsObj[lastTab].url = 'cybercore://newtab';
      const openTabIds = rawOpenTabs.length > 0 ? Array.from(new Set(rawOpenTabs)).slice(0, 15) : [1];
      const selectedSlotId =
        typeof parsed.selectedSlotId === 'number' &&
        openTabIds.includes(parsed.selectedSlotId)
          ? parsed.selectedSlotId
          : openTabIds[0];
      return {
        ...defaults,
        ...parsed,
        cols,
        rows,
        openTabIds,
        chromeLayoutMigrated: true,
        newTabMigrated: true,
        selectedSlotId,
        sessionMode:
          parsed.sessionModeExplicit && parsed.sessionMode === 'shared' ? 'shared' : 'isolated',
        sessionModeExplicit: Boolean(parsed.sessionModeExplicit),
        developerMode: typeof parsed.developerMode === 'boolean' ? parsed.developerMode : true,
        operators: Array.isArray(parsed.operators) && parsed.operators.length > 0
          ? parsed.operators.slice(0, 5)
          : defaults.operators,
        presets: Array.isArray(parsed.presets) ? parsed.presets : [],
        extensions: Array.isArray(parsed.extensions) ? parsed.extensions : [],
        quickLinks: Array.isArray(parsed.quickLinks) && parsed.quickLinks.length >= 18
          ? parsed.quickLinks
          : defaults.quickLinks,
        bookmarksAdded: true,
        bookmarks: withAddedBookmarks(parsed.bookmarks, Boolean(parsed.bookmarksAdded)),
        newTabShortcuts: Array.isArray(parsed.newTabShortcuts)
          ? parsed.newTabShortcuts
          : defaults.newTabShortcuts,
        accentColor: typeof parsed.accentColor === 'string' && /^#[0-9a-f]{6}$/i.test(parsed.accentColor) && parsed.accentColor !== '#38bdf8' // old default
          ? parsed.accentColor
          : defaults.accentColor,
        showBookmarksBar: typeof parsed.showBookmarksBar === 'boolean' ? parsed.showBookmarksBar : true,
        showShortcuts: typeof parsed.showShortcuts === 'boolean' ? parsed.showShortcuts : true,
        shortcutsCompact: typeof parsed.shortcutsCompact === 'boolean' ? parsed.shortcutsCompact : false,
        voicePermissionsAllowed:
          typeof parsed.voicePermissionsAllowed === 'boolean' ? parsed.voicePermissionsAllowed : true,
        pinNewExtensions: typeof parsed.pinNewExtensions === 'boolean' ? parsed.pinNewExtensions : true,
        githubVault:
          parsed.githubVault && typeof parsed.githubVault === 'object' ? parsed.githubVault : undefined,
        searchEngine:
          parsed.searchEngine === 'duckduckgo' ||
          parsed.searchEngine === 'bing' ||
          parsed.searchEngine === 'brave' ||
          parsed.searchEngine === 'yahoo' ||
          parsed.searchEngine === 'ecosia'
            ? parsed.searchEngine
            : 'google',
        slots: slotsObj
      };
    } catch (err) {
      console.error('[AppStore] Failed to load store, using defaults:', err);
      return defaults;
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.flushSync();
    }, 250);
  }

  public flushSync(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('[AppStore] Failed to persist store:', err);
    }
  }

  public getState(): PersistedStoreSchema {
    return this.data;
  }

  public setTheme(theme: ThemeMode): void {
    this.data.theme = theme;
    this.scheduleSave();
  }

  public setAccentColor(color: string): void {
    if (/^#[0-9a-f]{6}$/i.test(color)) {
      this.data.accentColor = color;
      this.scheduleSave();
    }
  }

  public setShowBookmarksBar(show: boolean): void {
    this.data.showBookmarksBar = show;
    this.scheduleSave();
  }

  public setShowShortcuts(show: boolean): void {
    this.data.showShortcuts = show;
    this.scheduleSave();
  }

  public setShortcutsCompact(compact: boolean): void {
    this.data.shortcutsCompact = compact;
    this.scheduleSave();
  }

  public setVoicePermissionsAllowed(allowed: boolean): void {
    this.data.voicePermissionsAllowed = allowed;
    this.scheduleSave();
  }

  public setPinNewExtensions(pin: boolean): void {
    this.data.pinNewExtensions = pin;
    this.scheduleSave();
  }

  public setTranslateEnabled(enabled: boolean): void {
    this.data.translateEnabled = enabled;
    this.scheduleSave();
  }

  public setTranslateTargetLang(lang: string): void {
    this.data.translateTargetLang = lang || 'bn';
    this.scheduleSave();
  }

  public setTranslateAlwaysEnglish(always: boolean): void {
    this.data.translateAlwaysEnglish = always;
    this.scheduleSave();
  }

  public addTranslateNeverSite(host: string): string[] {
    const clean = (host || '').trim().toLowerCase();
    if (!clean) return [...(this.data.translateNeverSites || [])];
    const list = new Set(this.data.translateNeverSites || []);
    list.add(clean);
    this.data.translateNeverSites = Array.from(list);
    this.scheduleSave();
    return [...this.data.translateNeverSites];
  }

  public removeTranslateNeverSite(host: string): string[] {
    const clean = (host || '').trim().toLowerCase();
    this.data.translateNeverSites = (this.data.translateNeverSites || []).filter((h) => h.toLowerCase() !== clean);
    this.scheduleSave();
    return [...this.data.translateNeverSites];
  }

  public markDefaultExtensionsSeeded(): void {
    this.data.defaultExtensionsSeeded = true;
    this.scheduleSave();
  }

  public getGithubVaultConfig(): GithubVaultConfig | undefined {
    return this.data.githubVault ? { ...this.data.githubVault } : undefined;
  }

  public setGithubVaultConfig(cfg?: GithubVaultConfig): void {
    if (!cfg) {
      delete this.data.githubVault;
    } else {
      this.data.githubVault = { ...cfg };
    }
    this.flushSync();
  }

  public setSearchEngine(engine: SearchEngineId): void {
    this.data.searchEngine = engine;
    this.scheduleSave();
  }

  public addBookmark(title: string, url: string): BookmarkEntry[] {
    const cleanUrl = url.trim();
    if (!cleanUrl) return this.data.bookmarks;
    const existing = this.data.bookmarks.find((b) => b.url === cleanUrl);
    if (existing) {
      existing.title = title.trim() || existing.title;
    } else {
      this.data.bookmarks.push({
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim() || cleanUrl,
        url: cleanUrl,
        createdAt: Date.now()
      });
    }
    this.scheduleSave();
    return [...this.data.bookmarks];
  }

  public removeBookmark(id: string): BookmarkEntry[] {
    this.data.bookmarks = this.data.bookmarks.filter((b) => b.id !== id);
    this.scheduleSave();
    return [...this.data.bookmarks];
  }

  public reorderBookmarks(ids: string[]): BookmarkEntry[] {
    const byId = new Map(this.data.bookmarks.map((b) => [b.id, b]));
    const next: BookmarkEntry[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item) {
        next.push(item);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) next.push(rest);
    this.data.bookmarks = next;
    this.scheduleSave();
    return [...this.data.bookmarks];
  }

  public setGridDimensions(cols: number, rows: number, panes = cols * rows): void {
    this.data.paneCount = panes;
    this.data.cols = cols;
    this.data.rows = rows;
    this.scheduleSave();
  }

  public setOpenTabIds(ids: number[]): number[] {
    const clean = Array.from(new Set(ids.filter((n) => n >= 1 && n <= 15))).slice(0, 15);
    this.data.openTabIds = clean.length > 0 ? clean : [1];
    this.scheduleSave();
    return [...this.data.openTabIds];
  }

  public getNewTabShortcuts(): NewTabShortcut[] {
    return [...this.data.newTabShortcuts];
  }

  public addNewTabShortcut(title: string, rawUrl: string, icon?: string): NewTabShortcut[] {
    const cleanUrl = this.normalizeShortcutUrl(rawUrl);
    if (!cleanUrl) return this.getNewTabShortcuts();
    const cleanTitle = title.trim() || this.deriveTitleFromUrl(cleanUrl);
    const cleanIcon = (icon || '').trim().slice(0, 8) || undefined;
    this.data.newTabShortcuts.push({
      id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle.slice(0, 32),
      url: cleanUrl,
      ...(cleanIcon ? { icon: cleanIcon } : {})
    });
    this.scheduleSave();
    return this.getNewTabShortcuts();
  }

  public updateNewTabShortcut(id: string, title: string, rawUrl: string, icon?: string): NewTabShortcut[] {
    const sc = this.data.newTabShortcuts.find((s) => s.id === id);
    if (sc) {
      const cleanUrl = this.normalizeShortcutUrl(rawUrl);
      if (cleanUrl) sc.url = cleanUrl;
      sc.title = (title.trim() || this.deriveTitleFromUrl(sc.url)).slice(0, 32);
      const cleanIcon = (icon || '').trim().slice(0, 8);
      if (cleanIcon) sc.icon = cleanIcon;
      else delete sc.icon;
      this.scheduleSave();
    }
    return this.getNewTabShortcuts();
  }

  public removeNewTabShortcut(id: string): NewTabShortcut[] {
    this.data.newTabShortcuts = this.data.newTabShortcuts.filter((s) => s.id !== id);
    this.scheduleSave();
    return this.getNewTabShortcuts();
  }

  public reorderNewTabShortcuts(ids: string[]): NewTabShortcut[] {
    const byId = new Map(this.data.newTabShortcuts.map((s) => [s.id, s]));
    const next: NewTabShortcut[] = [];
    for (const id of ids) {
      const item = byId.get(id);
      if (item) {
        next.push(item);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) next.push(rest);
    this.data.newTabShortcuts = next;
    this.scheduleSave();
    return this.getNewTabShortcuts();
  }

  private normalizeShortcutUrl(raw: string): string {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  private deriveTitleFromUrl(url: string): string {
    try {
      const u = new URL(url);
      return u.hostname.replace(/^www\./i, '');
    } catch {
      return url;
    }
  }

  public setSelectedSlotId(slotId: number): void {
    this.data.selectedSlotId = slotId;
    this.scheduleSave();
  }

  public setAddressMode(mode: AddressTargetMode): void {
    this.data.addressMode = mode;
    this.scheduleSave();
  }

  public setSessionMode(mode: SessionMode): void {
    this.data.sessionMode = mode;
    this.data.sessionModeExplicit = true;
    this.scheduleSave();
  }

  public setDeveloperMode(enabled: boolean): void {
    this.data.developerMode = enabled;
    this.scheduleSave();
  }

  public getSlotData(slotId: number): SlotPersistedData {
    if (!this.data.slots[slotId]) {
      this.data.slots[slotId] = {
        url: 'cybercore://newtab',
        proxy: createDefaultProxy(),
        history: [],
        downloads: []
      };
    }
    const slot = this.data.slots[slotId];
    if (!slot.proxy) {
      slot.proxy = createDefaultProxy();
    }
    if (!Array.isArray(slot.history)) {
      slot.history = [];
    }
    if (!Array.isArray(slot.downloads)) {
      slot.downloads = [];
    }
    return slot;
  }

  public setSlotUrl(slotId: number, url: string): void {
    const slot = this.getSlotData(slotId);
    slot.url = url;
    this.scheduleSave();
  }

  public setSlotProxy(slotId: number, proxy: ProxyConfig): void {
    const slot = this.getSlotData(slotId);
    slot.proxy = { ...proxy };
    this.scheduleSave();
  }

  public appendSlotHistory(slotId: number, url: string, title: string): void {
    if (!url || url === 'about:blank') return;
    const slot = this.getSlotData(slotId);
    const latest = slot.history[0];
    if (latest && latest.url === url && Date.now() - latest.timestamp < 2500) {
      if (title && title !== latest.title) {
        latest.title = title;
        this.scheduleSave();
      }
      return;
    }
    const entry: HistoryEntry = {
      id: `${slotId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      url,
      title: title || url,
      timestamp: Date.now()
    };
    slot.history.unshift(entry);
    if (slot.history.length > MAX_HISTORY_PER_SLOT) {
      slot.history.length = MAX_HISTORY_PER_SLOT;
    }
    this.scheduleSave();
  }

  public updateLatestHistoryTitle(slotId: number, url: string, title: string): void {
    if (!title) return;
    const slot = this.getSlotData(slotId);
    const match = slot.history.find((h) => h.url === url);
    if (match && match.title !== title) {
      match.title = title;
      this.scheduleSave();
    }
  }

  public getSlotHistory(slotId: number): HistoryEntry[] {
    return [...this.getSlotData(slotId).history];
  }

  public clearSlotHistory(slotId: number): void {
    const slot = this.getSlotData(slotId);
    slot.history = [];
    this.scheduleSave();
  }

  public upsertSlotDownload(slotId: number, entry: DownloadEntry): void {
    const slot = this.getSlotData(slotId);
    const list = slot.downloads || [];
    const idx = list.findIndex((d) => d.id === entry.id);
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
      if (list.length > 100) {
        list.length = 100;
      }
    }
    slot.downloads = list;
    this.scheduleSave();
  }

  public getSlotDownloads(slotId: number): DownloadEntry[] {
    return [...(this.getSlotData(slotId).downloads || [])];
  }

  public clearSlotDownloads(slotId: number): void {
    const slot = this.getSlotData(slotId);
    slot.downloads = [];
    this.scheduleSave();
  }

  public getExtensions(): ExtensionRecord[] {
    return this.data.extensions;
  }

  public upsertExtension(record: ExtensionRecord): void {
    const idx = this.data.extensions.findIndex(
      (e) => e.path.toLowerCase() === record.path.toLowerCase()
    );
    if (idx >= 0) {
      this.data.extensions[idx] = { ...record };
    } else {
      this.data.extensions.push({ ...record });
    }
    this.scheduleSave();
  }

  public removeExtensionPath(extPath: string): void {
    this.data.extensions = this.data.extensions.filter(
      (e) => e.path.toLowerCase() !== extPath.toLowerCase()
    );
    this.scheduleSave();
  }

  public toggleExtensionPin(extPath: string, pinned?: boolean): ExtensionRecord | undefined {
    const ext = this.data.extensions.find((e) => e.path.toLowerCase() === extPath.toLowerCase());
    if (!ext) return undefined;
    ext.pinned = typeof pinned === 'boolean' ? pinned : !Boolean(ext.pinned);
    this.scheduleSave();
    return { ...ext };
  }

  public setActiveOperator(operatorId: string): void {
    if (this.data.operators.some((op) => op.id === operatorId)) {
      this.data.activeOperatorId = operatorId;
      this.scheduleSave();
    }
  }

  public renameOperator(operatorId: string, name: string): OperatorProfile[] {
    const op = this.data.operators.find((o) => o.id === operatorId);
    if (op && name.trim()) {
      op.name = name.trim().slice(0, 32);
      this.scheduleSave();
    }
    return this.data.operators;
  }

  public saveWorkspacePreset(preset: WorkspacePreset): WorkspacePreset[] {
    const idx = this.data.presets.findIndex((p) => p.id === preset.id);
    if (idx >= 0) {
      this.data.presets[idx] = preset;
    } else {
      this.data.presets.unshift(preset);
    }
    const op = this.data.operators.find((o) => o.id === preset.operatorId);
    if (op) {
      op.activePresetId = preset.id;
    }
    this.scheduleSave();
    return this.data.presets;
  }

  public deleteWorkspacePreset(presetId: string): WorkspacePreset[] {
    this.data.presets = this.data.presets.filter((p) => p.id !== presetId);
    this.scheduleSave();
    return this.data.presets;
  }

  public getPresets(): WorkspacePreset[] {
    return this.data.presets;
  }
}
