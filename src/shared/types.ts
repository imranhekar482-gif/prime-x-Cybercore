export type ThemeMode = 'dark' | 'light' | 'midnight' | 'emerald' | 'crimson';

export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'brave' | 'yahoo' | 'ecosia';

export type SidePanelMode = 'gemini' | 'customize';

export interface GithubVaultConfig {
  owner: string;
  repo: string;
  branch: string;
  folder: string;
  encryptedToken?: string;
}

export interface GithubVaultEntry {
  name: string;
  path: string;
  size: number;
  sha: string;
  type: 'file' | 'dir';
  downloadUrl?: string;
}

export type AddressTargetMode = 'selected' | 'all';

export type SessionMode = 'shared' | 'isolated';

export interface GridLayoutConfig {
  cols: number;
  rows: number;
  label: string;
}

export type ProxyProtocol = 'http' | 'https' | 'socks5';

export interface ProxyConfig {
  enabled: boolean;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
  bypassRules?: string;
}

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  timestamp: number;
}

export interface DownloadEntry {
  id: string;
  slotId: number;
  filename: string;
  url: string;
  savePath: string;
  totalBytes: number;
  receivedBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  timestamp: number;
}

export interface SlotPersistedData {
  url: string;
  proxy: ProxyConfig;
  history: HistoryEntry[];
  downloads?: DownloadEntry[];
}

export interface SlotRuntimeState {
  slotId: number;
  url: string;
  title: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isSleeping: boolean;
  isInitialized: boolean;
  isQueued: boolean;
  isHidden?: boolean;
  zoomFactor?: number;
  favicon?: string;
  proxy: ProxyConfig;
  historyCount: number;
  webContentsId?: number;
  lastError?: string;
}

export interface ExtensionRecord {
  path: string;
  id?: string;
  name: string;
  version?: string;
  description?: string;
  iconDataUrl?: string;
  permissions?: string[];
  hostPermissions?: string[];
  hasServiceWorker?: boolean;
  enabled: boolean;
  pinned?: boolean;
  loadedSlots: number;
  targetSlots?: 'all' | number[];
  popupPath?: string;
  optionsPath?: string;
  error?: string;
}

export interface OperatorProfile {
  id: string;
  name: string;
  activePresetId?: string;
}

export interface WorkspacePreset {
  id: string;
  name: string;
  operatorId: string;
  cols: number;
  rows: number;
  slotUrls: Record<number, string>;
  slotProxies: Record<number, ProxyConfig>;
  updatedAt: number;
}

export interface QuickLink {
  id: string;
  label: string;
  url: string;
  color: string;
}

export interface NewTabShortcut {
  id: string;
  title: string;
  url: string;
  icon?: string;
}

export interface BookmarkEntry {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface SecretNoteEntry {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export interface SecretFileEntry {
  id: string;
  name: string;
  size: number;
  addedAt: number;
}

export interface FindResultPayload {
  slotId: number;
  activeMatchOrdinal: number;
  matches: number;
}

export interface SlotBoundsPayload {
  slotId: number;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface SidePanelBoundsPayload {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

export interface GoogleAccountInfo {
  email: string;
  name: string;
  avatarUrl?: string;
  authUser: number;
}

export interface AppConfigSnapshot {
  theme: ThemeMode;
  accentColor: string;
  showBookmarksBar: boolean;
  showShortcuts: boolean;
  shortcutsCompact: boolean;
  voicePermissionsAllowed: boolean;
  githubVaultConnected: boolean;
  searchEngine: SearchEngineId;
  hasPin: boolean;
  isLocked: boolean;
  cols: number;
  rows: number;
  paneCount?: number;
  openTabIds: number[];
  selectedSlotId: number;
  zoomedSlotId: number | null;
  addressMode: AddressTargetMode;
  sessionMode: SessionMode;
  developerMode: boolean;
  activeOperatorId: string;
  operators: OperatorProfile[];
  presets: WorkspacePreset[];
  extensions: ExtensionRecord[];
  quickLinks: QuickLink[];
  bookmarks: BookmarkEntry[];
  newTabShortcuts: NewTabShortcut[];
  slots: Record<number, SlotRuntimeState>;
  isMaximized: boolean;
  maxSlots: number;
  appVersion: string;
  googleAccounts?: GoogleAccountInfo[];
  activeGoogleEmail?: string;
}

export interface ChromeLauncherOptions {
  cols: number;
  rows: number;
  baseUrl: string;
  slotUrls?: Record<number, string>;
  profileRoot?: string;
  chromePath?: string;
}

export type UpdateStateKind =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'unconfigured'
  | 'error';

export interface UpdateStatusPayload {
  state: UpdateStateKind;
  currentVersion: string;
  availableVersion?: string;
  percent?: number;
  message?: string;
}

