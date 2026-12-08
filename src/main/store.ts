import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import {
  AddressTargetMode,
  DownloadEntry,
  ExtensionRecord,
  HistoryEntry,
  OperatorProfile,
  ProxyConfig,
  QuickLink,
  SessionMode,
  SlotPersistedData,
  ThemeMode,
  WorkspacePreset
} from '../shared/types';

export interface PersistedStoreSchema {
  theme: ThemeMode;
  cols: number;
  rows: number;
  selectedSlotId: number;
  addressMode: AddressTargetMode;
  sessionMode: SessionMode;
  developerMode: boolean;
  activeOperatorId: string;
  operators: OperatorProfile[];
  presets: WorkspacePreset[];
  extensions: ExtensionRecord[];
  quickLinks: QuickLink[];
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
  { id: 'google', label: 'Google', url: 'https://www.google.com', color: '#4285F4' },
  { id: 'gmail', label: 'Gmail', url: 'https://mail.google.com', color: '#EA4335' },
  { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com', color: '#FF0000' },
  { id: 'drive', label: 'Drive', url: 'https://drive.google.com', color: '#34A853' },
  { id: 'maps', label: 'Maps', url: 'https://maps.google.com', color: '#FBBC05' },
  { id: 'docs', label: 'Docs', url: 'https://docs.google.com', color: '#4285F4' }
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
    this.filePath = path.join(userData, 'primex-cybercore-store.json');
    const legacyPaths = [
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
      cols: 2,
      rows: 2,
      selectedSlotId: 1,
      addressMode: 'selected',
      sessionMode: 'shared',
      developerMode: true,
      activeOperatorId: 'op-1',
      operators: DEFAULT_OPERATORS.map((op) => ({ ...op })),
      presets: [],
      extensions: [],
      quickLinks: DEFAULT_QUICK_LINKS.map((l) => ({ ...l })),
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
      const total = cols * rows;
      const selectedSlotId =
        typeof parsed.selectedSlotId === 'number' && parsed.selectedSlotId >= 1 && parsed.selectedSlotId <= total
          ? parsed.selectedSlotId
          : 1;
      return {
        ...defaults,
        ...parsed,
        cols,
        rows,
        selectedSlotId,
        sessionMode: parsed.sessionMode === 'isolated' ? 'isolated' : 'shared',
        developerMode: typeof parsed.developerMode === 'boolean' ? parsed.developerMode : true,
        operators: Array.isArray(parsed.operators) && parsed.operators.length > 0
          ? parsed.operators.slice(0, 5)
          : defaults.operators,
        presets: Array.isArray(parsed.presets) ? parsed.presets : [],
        extensions: Array.isArray(parsed.extensions) ? parsed.extensions : [],
        quickLinks: Array.isArray(parsed.quickLinks) && parsed.quickLinks.length > 0
          ? parsed.quickLinks
          : defaults.quickLinks,
        slots: parsed.slots && typeof parsed.slots === 'object' ? parsed.slots : {}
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
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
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

  public setGridDimensions(cols: number, rows: number): void {
    this.data.cols = cols;
    this.data.rows = rows;
    this.scheduleSave();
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
    this.scheduleSave();
  }

  public setDeveloperMode(enabled: boolean): void {
    this.data.developerMode = enabled;
    this.scheduleSave();
  }

  public getSlotData(slotId: number): SlotPersistedData {
    if (!this.data.slots[slotId]) {
      this.data.slots[slotId] = {
        url: 'https://www.google.com',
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
