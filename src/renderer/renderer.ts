import type { GridApi } from '../main/preload';
import type {
  AppConfigSnapshot,
  DownloadEntry,
  HistoryEntry,
  ProxyConfig,
  ProxyProtocol,
  SearchEngineId,
  SidePanelBoundsPayload,
  SidePanelMode,
  SlotBoundsPayload,
  SlotRuntimeState,
  ThemeMode,
  UpdateStatusPayload
} from '../shared/types';
import { geminiSpark } from '../shared/brand';
import { getGoogleAppSvg, KNOWN_LOGOS } from '../main/googleIcons';

declare global {
  interface Window {
    gridApi: GridApi;
  }
}

const api = window.gridApi;

let state: AppConfigSnapshot;
let boundsRafPending = false;
let modalOpen = false;
let geminiPanelOpen = false;
let currentSidePanelMode: SidePanelMode = 'gemini';
let latestUpdateStatus: UpdateStatusPayload = { state: 'idle', currentVersion: '2.5.6' };

function formatDisplayVersion(raw?: string): string {
  const clean = (raw || '2.5.6').trim();
  const match = clean.match(/^(\d+\.\d+)\.0$/);
  return match ? match[1] : clean;
}

interface PaneDomRefs {
  frame: HTMLDivElement;
  badge: HTMLButtonElement;
  backBtn: HTMLButtonElement;
  forwardBtn: HTMLButtonElement;
  reloadBtn: HTMLButtonElement;
  urlInput: HTMLInputElement;
  extBtn: HTMLButtonElement;
  zoomBtn: HTMLButtonElement;
  dotsBtn: HTMLButtonElement;
  viewport: HTMLDivElement;
  placeholder: HTMLDivElement;
}

const paneRefs = new Map<number, PaneDomRefs>();

// Top shell elements
const chromeTabStrip = document.getElementById('chrome-tab-strip') as HTMLDivElement;
const newTabBtn = document.getElementById('new-tab-btn') as HTMLButtonElement;
const askGeminiBtn = document.getElementById('ask-gemini-btn') as HTMLButtonElement;
const gridExitPill = document.getElementById('grid-exit-pill') as HTMLButtonElement;
const gridExitLabel = document.getElementById('grid-exit-label') as HTMLSpanElement;
const vaultQuickBtn = document.getElementById('vault-quick-btn') as HTMLButtonElement;
const accountQuickBtn = document.getElementById('account-quick-btn') as HTMLButtonElement;
const winMinBtn = document.getElementById('win-min-btn') as HTMLButtonElement;
const winMaxBtn = document.getElementById('win-max-btn') as HTMLButtonElement;
const winCloseBtn = document.getElementById('win-close-btn') as HTMLButtonElement;

const globalBackBtn = document.getElementById('global-back-btn') as HTMLButtonElement;
const globalForwardBtn = document.getElementById('global-forward-btn') as HTMLButtonElement;
const globalReloadBtn = document.getElementById('global-reload-btn') as HTMLButtonElement;
const globalHomeBtn = document.getElementById('global-home-btn') as HTMLButtonElement;
const selectedSlotPill = document.getElementById('selected-slot-pill') as HTMLSpanElement;
const globalUrlForm = document.getElementById('global-url-form') as HTMLFormElement;
const searchEngineBadge = document.getElementById('search-engine-badge') as HTMLButtonElement;
const globalUrlInput = document.getElementById('global-url-input') as HTMLInputElement;
const bookmarkStarBtn = document.getElementById('bookmark-star-btn') as HTMLButtonElement;

const toolbarExtensionActionsHost = document.getElementById('toolbar-extension-actions-host') as HTMLDivElement;
let toolbarExtensionActions = document.getElementById('toolbar-extension-actions') as HTMLElement & {
  partition?: string | null;
  tab?: number | null;
};
const googleAppsBtn = document.getElementById('google-apps-btn') as HTMLButtonElement;
const extensionsBtn = document.getElementById('extensions-btn') as HTMLButtonElement;
const extCountBadge = document.getElementById('ext-count-badge') as HTMLSpanElement;
const globalMenuBtn = document.getElementById('global-menu-btn') as HTMLButtonElement;
const menuUpdateDot = document.getElementById('menu-update-dot') as HTMLSpanElement;

const bookmarksBar = document.getElementById('bookmarks-bar') as HTMLElement;
const chromeLoadBar = document.getElementById('chrome-load-bar') as HTMLDivElement;
const geminiSidePanel = document.getElementById('gemini-side-panel') as HTMLElement;
const geminiPanelViewport = document.getElementById('gemini-panel-viewport') as HTMLDivElement;
const geminiReloadBtn = document.getElementById('gemini-reload-btn') as HTMLButtonElement;
const geminiExpandBtn = document.getElementById('gemini-expand-btn') as HTMLButtonElement;
const geminiCloseBtn = document.getElementById('gemini-close-btn') as HTMLButtonElement;
const findBar = document.getElementById('find-bar') as HTMLDivElement;
const findInput = document.getElementById('find-input') as HTMLInputElement;
const findCount = document.getElementById('find-count') as HTMLSpanElement;
const findPrevBtn = document.getElementById('find-prev-btn') as HTMLButtonElement;
const findNextBtn = document.getElementById('find-next-btn') as HTMLButtonElement;
const findCloseBtn = document.getElementById('find-close-btn') as HTMLButtonElement;

const lockScreen = document.getElementById('lock-screen') as HTMLDivElement;
const lockForm = document.getElementById('lock-form') as HTMLFormElement;
const lockPinInput = document.getElementById('lock-pin-input') as HTMLInputElement;
const lockError = document.getElementById('lock-error') as HTMLDivElement;

const zoomBanner = document.getElementById('zoom-banner') as HTMLDivElement;
const zoomBannerText = document.getElementById('zoom-banner-text') as HTMLSpanElement;
const exitZoomBtn = document.getElementById('exit-zoom-btn') as HTMLButtonElement;

const gridViewport = document.getElementById('grid-viewport') as HTMLElement;
const gridContainer = document.getElementById('grid-container') as HTMLDivElement;

const modalBackdrop = document.getElementById('modal-backdrop') as HTMLDivElement;
const modalDialog = document.getElementById('modal-dialog') as HTMLDivElement;
const modalTitle = document.getElementById('modal-title') as HTMLHeadingElement;
const modalBody = document.getElementById('modal-body') as HTMLDivElement;
const modalCloseBtn = document.getElementById('modal-close-btn') as HTMLButtonElement;
const toastContainer = document.getElementById('toast-container') as HTMLDivElement;

function showToast(message: string): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  // One at a time: they share the toolbar row, the only strip pages can never cover
  toastContainer.replaceChildren(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 200);
  }, 3200);
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

type UiIconName =
  | 'sun'
  | 'moon'
  | 'starOutline'
  | 'starFilled'
  | 'puzzle'
  | 'maximize'
  | 'minimize'
  | 'lock'
  | 'eye'
  | 'eyeOff'
  | 'search'
  | 'globe'
  | 'printer'
  | 'camera'
  | 'bookmark'
  | 'clock'
  | 'download'
  | 'shield'
  | 'palette'
  | 'grid'
  | 'users'
  | 'terminal'
  | 'trash'
  | 'settings'
  | 'key'
  | 'folder'
  | 'fileText'
  | 'dotsVertical'
  | 'arrowLeft'
  | 'arrowRight'
  | 'refresh'
  | 'close';

function uiIcon(name: UiIconName, size = 14): string {
  const paths: Record<UiIconName, string> = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    starOutline: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    starFilled: '<polygon fill="currentColor" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    puzzle: '<path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"/>',
    maximize: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    minimize: '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    palette: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    key: '<path d="m21 2-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"/>',
    folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
    fileText: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    dotsVertical: '<circle cx="12" cy="5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="19" r="1.5" fill="currentColor"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/>',
    arrowRight: '<path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'
  };
  return `<svg class="ui-svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

function getVisibleSlotIds(): number[] {
  const open = state.openTabIds && state.openTabIds.length > 0 ? [...state.openTabIds] : [1];
  if (state.cols === 1 && state.rows === 1) {
    return open;
  }
  // Any number of panes is allowed; cells left over stay empty
  return open.slice(0, Math.min(state.paneCount ?? state.maxSlots, state.cols * state.rows));
}

function formatOmniboxUrl(url?: string): string {
  const clean = (url || '').trim();
  if (!clean || clean === 'about:blank' || clean.startsWith('cybercore://newtab')) {
    return '';
  }
  return clean;
}

const SPRING = 'linear(0, 0.04817, 0.1608, 0.3015, 0.4461, 0.5804, 0.6966, 0.792, 0.8665, 0.9223, 0.962, 0.9887, 1.005, 1.015, 1.019, 1.02, 1.019, 1.016, 1.013, 1.01, 1.008, 1.006, 1.004, 1.002, 1.001, 1.001, 1, 0.9998, 1)';

function motionOff(): boolean {
  return (
    document.documentElement.classList.contains('px-reduce-motion') ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Tab motion. The strip is rebuilt on every tab update, so running motions are kept here
 * and resumed at the right time on the fresh elements instead of being cut off.
 */
interface TabMotion { start: number; duration: number; frames: Keyframe[] }
const tabLayout = new Map<string, { left: number; width: number }>();
const tabMotions = new Map<string, TabMotion>();
let lastActiveTab: number | null = null;

function playMotion(el: HTMLElement, key: string): void {
  const m = tabMotions.get(key);
  if (!m) return;
  const elapsed = performance.now() - m.start;
  if (elapsed >= m.duration) {
    tabMotions.delete(key);
    return;
  }
  el.animate(m.frames, { duration: m.duration, easing: SPRING }).currentTime = elapsed;
}

function animateTabStrip(els: Map<string, HTMLElement>, glide: HTMLElement | null): void {
  const next = new Map<string, { left: number; width: number }>();
  els.forEach((el, key) => next.set(key, { left: el.offsetLeft, width: el.offsetWidth }));
  if (motionOff()) {
    tabMotions.clear();
  } else if (tabLayout.size > 0) {
    const now = performance.now();
    next.forEach((box, key) => {
      const old = tabLayout.get(key);
      if (!old) {
        tabMotions.set(key, {
          start: now,
          duration: 480,
          frames: [{ opacity: 0, transform: 'translateX(-18px) scale(0.8)' }, { opacity: 1, transform: 'none' }]
        });
      } else if (Math.abs(old.left - box.left) > 1) {
        tabMotions.set(key, {
          start: now,
          duration: 480,
          frames: [{ transform: `translateX(${old.left - box.left}px)` }, { transform: 'none' }]
        });
      }
    });
    const active = `tab-${state.selectedSlotId}`;
    const from = lastActiveTab !== null ? tabLayout.get(`tab-${lastActiveTab}`) : undefined;
    const to = next.get(active);
    if (lastActiveTab !== state.selectedSlotId) {
      tabMotions.delete('glide');
      if (from && to && to.width > 0 && tabLayout.has(active)) {
        tabMotions.set('glide', {
          start: now,
          duration: 520,
          frames: [
            { transform: `translateX(${from.left - to.left}px) scaleX(${from.width / to.width})` },
            { transform: 'none' }
          ]
        });
      }
    }
    els.forEach((el, key) => playMotion(el, key));
    if (glide) playMotion(glide, 'glide');
  }
  lastActiveTab = state.selectedSlotId;
  tabLayout.clear();
  next.forEach((box, key) => tabLayout.set(key, box));
}

let lastStripSignature = '';
let stripRafPending = false;

/** Pages fire several updates per navigation; draw the strip at most once per frame. */
function scheduleTabStrip(): void {
  if (stripRafPending) return;
  stripRafPending = true;
  requestAnimationFrame(() => {
    stripRafPending = false;
    renderChromeTabStrip();
  });
}

const closedTabUrls: string[] = [];

async function closeTabsAndRemember(slotIds: number[]): Promise<void> {
  for (const id of slotIds) {
    const url = state.slots[id]?.url;
    if (url && /^https?:/i.test(url)) closedTabUrls.push(url);
  }
  closedTabUrls.splice(0, Math.max(0, closedTabUrls.length - 20));
  state = await api.closeTabs(slotIds);
  updateGlobalHeaderUI();
  rebuildGrid();
  scheduleBoundsSync();
  void api.focusSlotView(state.selectedSlotId);
}

function closeTabAndRemember(slotId: number): Promise<void> {
  return closeTabsAndRemember([slotId]);
}

async function openTabMenu(slotId: number): Promise<void> {
  const choice = await api.showTabMenu(slotId);
  if (choice === 'new') newTabBtn.click();
  else if (choice === 'reload') void api.reloadSlot(slotId);
  else if (choice === 'duplicate') {
    state = await api.createTab(state.slots[slotId]?.url);
    updateGlobalHeaderUI();
    rebuildGrid();
  } else if (choice === 'close') await closeTabAndRemember(slotId);
  else if (choice === 'others') await closeTabsAndRemember(state.openTabIds.filter((id) => id !== slotId));
  else if (choice === 'all') await closeTabsAndRemember([...state.openTabIds]);
}

let dragTabSlotId: number | null = null;
let dragBookmarkId: string | null = null;
let suppressNextTabClick = false;
let suppressNextBookmarkClick = false;

function attachPointerSwapDrag<T>(
  el: HTMLElement,
  itemKey: T,
  selector: string,
  getKey: (targetEl: HTMLElement) => T | null,
  onSwap: (from: T, to: T) => void,
  setSuppressClick: (v: boolean) => void
): void {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('button.chrome-tab-close, .bookmark-del')) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let hovered: HTMLElement | null = null;
    let ghost: HTMLElement | null = null;
    let offsetX = 0;
    let offsetY = 0;

    const onMove = (mv: PointerEvent) => {
      if (!dragging && Math.hypot(mv.clientX - startX, mv.clientY - startY) < 6) return;
      if (!dragging) {
        dragging = true;
        setSuppressClick(true);
        const rect = el.getBoundingClientRect();
        offsetX = startX - rect.left;
        offsetY = startY - rect.top;
        ghost = el.cloneNode(true) as HTMLElement;
        ghost.style.position = 'fixed';
        ghost.style.left = `${rect.left}px`;
        ghost.style.top = `${rect.top}px`;
        ghost.style.width = `${rect.width}px`;
        ghost.style.height = `${rect.height}px`;
        ghost.style.margin = '0';
        ghost.style.pointerEvents = 'none';
        ghost.style.zIndex = '99999';
        ghost.style.opacity = '0.96';
        ghost.style.transform = 'scale(1.05)';
        ghost.style.boxShadow = '0 10px 26px rgba(0, 0, 0, 0.48)';
        ghost.style.transition = 'none';
        document.body.appendChild(ghost);
        el.style.opacity = '0.25';
      }
      if (ghost) {
        ghost.style.left = `${mv.clientX - offsetX}px`;
        ghost.style.top = `${mv.clientY - offsetY}px`;
      }
      const under = document.elementFromPoint(mv.clientX, mv.clientY)?.closest(selector) as HTMLElement | null;
      if (hovered && hovered !== under) hovered.style.outline = '';
      if (under && under !== el) {
        under.style.outline = '2px solid var(--accent)';
        hovered = under;
      } else {
        hovered = null;
      }
    };

    const onUp = (up: PointerEvent) => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      if (hovered) hovered.style.outline = '';
      if (ghost) {
        ghost.remove();
        ghost = null;
      }
      el.style.opacity = '';
      el.style.transform = '';
      if (dragging) {
        const under = document.elementFromPoint(up.clientX, up.clientY)?.closest(selector) as HTMLElement | null;
        const targetKey = under && under !== el ? getKey(under) : null;
        if (targetKey !== null && targetKey !== itemKey) {
          onSwap(itemKey, targetKey);
        }
        setTimeout(() => setSuppressClick(false), 60);
      }
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  });
}

function renderChromeTabStrip(): void {
  if (!chromeTabStrip || !state) return;
  const isSingleMode = state.cols === 1 && state.rows === 1;
  const tabIds = getVisibleSlotIds();
  const signature = JSON.stringify([
    isSingleMode,
    state.selectedSlotId,
    tabIds.map((id) => {
      const s = state.slots[id];
      return [id, s?.title, s?.url, s?.favicon, Boolean(s?.isLoading)];
    })
  ]);
  if (signature === lastStripSignature) return;
  lastStripSignature = signature;
  chromeTabStrip.innerHTML = '';

  const tabEls = new Map<string, HTMLElement>();
  let glide: HTMLElement | null = null;

  for (const slotId of tabIds) {
    const slot = state.slots[slotId];
    const isActive = slotId === state.selectedSlotId;
    const rawTitle = slot?.title || '';
    const isNewTab = !slot?.url || slot.url.startsWith('cybercore://newtab');
    const displayTitle = isNewTab ? 'New Tab' : rawTitle && rawTitle !== `Slot #${slotId}` ? rawTitle : `Tab ${slotId}`;

    const tab = document.createElement('div');
    tab.className = `chrome-tab ${isActive ? 'active' : ''}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(isActive));
    tab.title = isNewTab ? 'New Tab' : `${displayTitle} — ${slot?.url || ''}`;

    if (isActive) {
      glide = document.createElement('span');
      glide.className = 'tab-glide';
      tab.appendChild(glide);
    }

    if (slot?.isLoading) {
      const sp = document.createElement('span');
      sp.className = 'chrome-tab-spinner';
      tab.appendChild(sp);
    } else if (slot?.favicon && !isNewTab) {
      const img = document.createElement('img');
      img.className = 'chrome-tab-favicon';
      img.src = slot.favicon;
      img.alt = '';
      img.onerror = () => {
        img.replaceWith(createGlobeIconSpan());
      };
      tab.appendChild(img);
    } else {
      tab.appendChild(createGlobeIconSpan());
    }

    const titleEl = document.createElement('span');
    titleEl.className = 'chrome-tab-title';
    titleEl.textContent = displayTitle;
    tab.appendChild(titleEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'chrome-tab-close';
    closeBtn.title = 'Close tab (Ctrl+W)';
    closeBtn.setAttribute('aria-label', 'Close tab');
    closeBtn.innerHTML =
      '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="m1 1 8 8M9 1 1 9"/></svg>';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void closeTabAndRemember(slotId);
    });
    tab.appendChild(closeBtn);
    tab.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      void openTabMenu(slotId);
    });
    tab.addEventListener('auxclick', (e) => {
      if (e.button === 1) void closeTabAndRemember(slotId);
    });

    tab.dataset.slotId = String(slotId);
    tab.addEventListener('click', () => {
      if (suppressNextTabClick) return;
      if (state.selectedSlotId === slotId) return;
      selectSlot(slotId);
    });

    attachPointerSwapDrag<number>(
      tab,
      slotId,
      '.chrome-tab',
      (el) => {
        const n = Number(el.dataset.slotId);
        return Number.isFinite(n) ? n : null;
      },
      (fromId, toId) => {
        const list = state.openTabIds.slice();
        const fromIdx = list.indexOf(fromId);
        const toIdx = list.indexOf(toId);
        if (fromIdx < 0 || toIdx < 0) return;
        [list[fromIdx], list[toIdx]] = [list[toIdx], list[fromIdx]];
        state.openTabIds = list;
        lastStripSignature = '';
        renderChromeTabStrip();
        void api.reorderTabs(list);
      },
      (v) => {
        suppressNextTabClick = v;
      }
    );

    chromeTabStrip.appendChild(tab);
    tabEls.set(`tab-${slotId}`, tab);
  }

  newTabBtn.classList.toggle('hidden', !isSingleMode || tabIds.length >= state.maxSlots);
  animateTabStrip(tabEls, glide);
}

function createGlobeIconSpan(): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = 'svg-wrap';
  s.innerHTML = uiIcon('globe', 13);
  return s;
}

function applyTheme(theme: ThemeMode, accentColor?: string): void {
  document.documentElement.setAttribute('data-theme', theme);
  const accent = accentColor || state?.accentColor;
  if (accent && /^#[0-9a-f]{6}$/i.test(accent)) {
    document.documentElement.style.setProperty('--accent', accent);
  }
}

function getSearchEngineMeta(engine: SearchEngineId): { label: string; badge: string } {
  if (engine === 'duckduckgo') return { label: 'DuckDuckGo', badge: 'D' };
  if (engine === 'bing') return { label: 'Bing', badge: 'b' };
  if (engine === 'brave') return { label: 'Brave Search', badge: 'B' };
  if (engine === 'yahoo') return { label: 'Yahoo', badge: 'Y!' };
  if (engine === 'ecosia') return { label: 'Ecosia', badge: 'E' };
  return { label: 'Google', badge: 'G' };
}

function openPopupAt(button: HTMLElement, kind: Parameters<typeof api.openFloatingPopup>[0]): void {
  const r = button.getBoundingClientRect();
  void api.openFloatingPopup(kind, Math.max(8, Math.round(window.innerWidth - r.right - 4)), Math.round(r.bottom + 8));
}

let siteIcons: Record<string, string> = {};

function siteHost(url: string | undefined): string {
  try {
    return new URL(url || '').hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

async function refreshSiteIcons(): Promise<void> {
  const next = await api.getBookmarkIcons().catch(() => null);
  if (!next || Object.keys(next).sort().join() === Object.keys(siteIcons).sort().join()) return;
  siteIcons = next;
  renderBookmarksBar();
}

const SITE_LOGOS: Record<string, string> = {
  'tiktok.com':
    '<svg viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#000"/><path fill="#25f4ee" transform="translate(-.9 -.6)" d="M15.2 4c.4 2.3 1.7 3.7 4 3.9v2.7c-1.5 0-2.8-.4-3.9-1.2v5.8a5.2 5.2 0 1 1-4.5-5.2v2.8a2.4 2.4 0 1 0 1.7 2.300V4z"/><path fill="#fe2c55" transform="translate(.9 .6)" d="M15.2 4c.4 2.3 1.7 3.7 4 3.9v2.7c-1.5 0-2.8-.4-3.9-1.2v5.8a5.2 5.2 0 1 1-4.5-5.2v2.8a2.4 2.4 0 1 0 1.7 2.300V4z"/><path fill="#fff" d="M15.2 4c.4 2.3 1.7 3.7 4 3.9v2.7c-1.5 0-2.8-.4-3.9-1.2v5.8a5.2 5.2 0 1 1-4.5-5.2v2.8a2.4 2.4 0 1 0 1.7 2.300V4z"/></svg>',
  'facebook.com':
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#1877f2"/><path fill="#fff" d="M13.4 23v-8.100h2.800l.5-3.300h-3.300V9.500c0-.9.5-1.800 1.900-1.800h1.500V4.900s-1.400-.2-2.700-.2c-2.700 0-4.4 1.6-4.4 4.600v2.300H6.700v3.300h3V23z"/></svg>',
  'web.whatsapp.com':
    '<svg viewBox="0 0 24 24"><path fill="#25d366" d="M12 1a11 11 0 0 0-9.500 16.500L1 23l5.700-1.500A11 11 0 1 0 12 1"/><path fill="#fff" d="M8.600 6.700c-.3-.6-.5-.6-.8-.6h-.6c-.3 0-.7.1-1 .5-.4.4-1.300 1.200-1.300 3s1.300 3.500 1.500 3.700c.2.3 2.600 4.100 6.300 5.600 3.100 1.200 3.800 1 4.400.9.700-.1 2.200-.9 2.500-1.800.3-.9.3-1.600.2-1.800-.1-.2-.3-.3-.7-.4l-2.500-1.200c-.4-.1-.6-.2-.9.2l-1.200 1.400c-.2.3-.4.3-.8.1-.4-.2-1.500-.6-2.900-1.800-1.100-1-1.800-2.100-2-2.500-.2-.4 0-.6.2-.8l.6-.7.3-.6c.1-.2.1-.5 0-.7z" transform="translate(1.7 1.600) scale(.85)"/></svg>'
};

function bookmarkLogo(url: string): string {
  const host = siteHost(url);
  if (SITE_LOGOS[host]) return SITE_LOGOS[host];
  if (host === 'gemini.google.com') return geminiSpark(15);
  if (siteIcons[host]) return `<img class="bookmark-logo" alt="" src="${escapeHtml(siteIcons[host]).replace(/"/g, '&quot;')}" />`;
  if (KNOWN_LOGOS[host]) return getGoogleAppSvg(KNOWN_LOGOS[host]).replace('width="28" height="28"', 'width="15" height="15"');
  return uiIcon('globe', 14);
}

function renderBookmarksBar(): void {
  if (!state) return;
  const wasHidden = bookmarksBar.classList.contains('hidden');
  bookmarksBar.classList.toggle('hidden', state.showBookmarksBar === false || !state.bookmarks?.length);
  if (wasHidden !== bookmarksBar.classList.contains('hidden')) scheduleBoundsSync();
  bookmarksBar.innerHTML = '';

  for (const bm of state.bookmarks || []) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'bookmark-pill';
    pill.title = bm.url;
    pill.innerHTML = `<span class="svg-wrap">${bookmarkLogo(bm.url)}</span><span>${escapeHtml(bm.title)}</span>`;
    pill.dataset.bmId = bm.id;
    pill.addEventListener('click', () => {
      if (suppressNextBookmarkClick) return;
      void navigateByGlobalMode(bm.url);
    });
    pill.addEventListener('pointerenter', () => api.preconnect(bm.url), { once: true });

    attachPointerSwapDrag<string>(
      pill,
      bm.id,
      '.bookmark-pill',
      (el) => el.dataset.bmId || null,
      (fromId, toId) => {
        const list = (state.bookmarks || []).slice();
        const fromIdx = list.findIndex((b) => b.id === fromId);
        const toIdx = list.findIndex((b) => b.id === toId);
        if (fromIdx < 0 || toIdx < 0) return;
        [list[fromIdx], list[toIdx]] = [list[toIdx], list[fromIdx]];
        state.bookmarks = list;
        renderBookmarksBar();
        void api.reorderBookmarks(list.map((b) => b.id)).then((saved) => {
          state.bookmarks = saved;
        });
      },
      (v) => {
        suppressNextBookmarkClick = v;
      }
    );

    const del = document.createElement('span');
    del.className = 'bookmark-del';
    del.textContent = '×';
    del.title = 'Remove bookmark';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      state.bookmarks = await api.removeBookmark(bm.id);
      renderBookmarksBar();
      updateBookmarkStar();
      scheduleBoundsSync();
    });
    pill.appendChild(del);
    bookmarksBar.appendChild(pill);
  }
}

function updateBookmarkStar(): void {
  if (!state) return;
  const currentUrl = (state.slots[state.selectedSlotId]?.url || '').trim();
  const isStarred = Boolean(currentUrl && state.bookmarks.some((b) => b.url === currentUrl));
  bookmarkStarBtn.innerHTML = uiIcon(isStarred ? 'starFilled' : 'starOutline', 14);
  bookmarkStarBtn.classList.toggle('starred', isStarred);
}

function syncToolbarExtensionActions(): void {
  if (!toolbarExtensionActionsHost || !state) return;
  const targetPartition =
    state.sessionMode === 'isolated'
      ? `persist:slot-${state.selectedSlotId}`
      : 'persist:cybercore-shared';

  const currentPartition = toolbarExtensionActions?.getAttribute('partition');
  if (!toolbarExtensionActions || currentPartition !== targetPartition) {
    toolbarExtensionActionsHost.innerHTML = '';
    const el = document.createElement('browser-action-list') as HTMLElement & {
      partition?: string | null;
      tab?: number | null;
    };
    el.id = 'toolbar-extension-actions';
    el.setAttribute('alignment', 'bottom left');
    el.setAttribute('partition', targetPartition);
    const wcId = state.slots[state.selectedSlotId]?.webContentsId;
    if (typeof wcId === 'number' && wcId > 0) {
      el.setAttribute('tab', String(wcId));
    }
    toolbarExtensionActionsHost.appendChild(el);
    toolbarExtensionActions = el;
    return;
  }

  const wcId = state.slots[state.selectedSlotId]?.webContentsId;
  if (typeof wcId === 'number' && wcId > 0) {
    if (toolbarExtensionActions.getAttribute('tab') !== String(wcId)) {
      toolbarExtensionActions.setAttribute('tab', String(wcId));
    }
  } else {
    toolbarExtensionActions.removeAttribute('tab');
  }
}

function updateGlobalHeaderUI(): void {
  document.documentElement.classList.toggle('is-max', Boolean(state.isMaximized));
  winMaxBtn.title = state.isMaximized ? 'Restore' : 'Maximize';
  const isSingleMode = state.cols === 1 && state.rows === 1;
  extCountBadge.textContent = String(state.extensions.length);

  gridExitPill.classList.toggle('hidden', isSingleMode);
  if (!isSingleMode) {
    gridExitLabel.textContent = `Grid ${state.cols}×${state.rows}`;
  }

  selectedSlotPill.classList.toggle('hidden', isSingleMode);
  selectedSlotPill.textContent = `Tab #${state.selectedSlotId}`;

  const selectedSlot = state.slots[state.selectedSlotId];
  if (selectedSlot && document.activeElement !== globalUrlInput) {
    globalUrlInput.value = formatOmniboxUrl(selectedSlot.url);
  }
  globalBackBtn.disabled = !selectedSlot?.canGoBack;
  globalForwardBtn.disabled = !selectedSlot?.canGoForward;
  globalReloadBtn.innerHTML = selectedSlot?.isLoading ? uiIcon('close', 14) : uiIcon('refresh', 14);
  chromeLoadBar.classList.toggle('hidden', !selectedSlot?.isLoading);

  const seMeta = getSearchEngineMeta(state.searchEngine || 'google');
  if ((state.searchEngine || 'google') === 'google') {
    searchEngineBadge.innerHTML = getGoogleAppSvg('google').replace('width="28" height="28"', 'width="15" height="15"');
  } else {
    searchEngineBadge.textContent = seMeta.badge;
  }
  searchEngineBadge.title = `Search Engine: ${seMeta.label} (Click to switch)`;
  globalUrlInput.placeholder = `Search ${seMeta.label} or type a URL`;

  renderChromeTabStrip();
  updateBookmarkStar();
  renderBookmarksBar();

  const googleAccounts = state.googleAccounts || [];
  const activeAcct =
    googleAccounts.find((a) => a.email.toLowerCase() === (state.activeGoogleEmail || '').toLowerCase()) ||
    googleAccounts[0] ||
    null;
  if (activeAcct) {
    const initial = (activeAcct.name || activeAcct.email || 'U').charAt(0).toUpperCase();
    accountQuickBtn.title = `${activeAcct.name} (${activeAcct.email})`;
    accountQuickBtn.setAttribute('aria-label', `${activeAcct.name} (${activeAcct.email})`);
    if (activeAcct.avatarUrl) {
      accountQuickBtn.innerHTML = `<img src="${escapeHtml(activeAcct.avatarUrl)}" alt="${escapeHtml(initial)}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;display:block;" />`;
      accountQuickBtn.style.padding = '0';
      accountQuickBtn.style.overflow = 'hidden';
    } else {
      accountQuickBtn.textContent = initial;
      accountQuickBtn.style.padding = '';
    }
  } else {
    accountQuickBtn.textContent = 'P';
    accountQuickBtn.style.padding = '';
    accountQuickBtn.title = 'Guest — Sign in to Google';
    accountQuickBtn.setAttribute('aria-label', 'Guest — Sign in to Google');
  }

  if (state.zoomedSlotId !== null) {
    zoomBanner.classList.remove('hidden');
    zoomBannerText.textContent = `Fullscreen: Tab #${state.zoomedSlotId} (All other tabs continue running)`;
  } else {
    zoomBanner.classList.add('hidden');
  }

  syncToolbarExtensionActions();
}

/** Critically damped spring: fast start, soft landing, no wobble (how iPhone pages move). */
function glideCurve(ms: number): number {
  const x = (ms / 1000) * 19;
  return 1 - (1 + x) * Math.exp(-x);
}
const GLIDE_MS = 380;

let tabSlideRun = 0;

function slideTabs(from: number, to: number): void {
  const ids = getVisibleSlotIds();
  const single = state.cols === 1 && state.rows === 1 && state.zoomedSlotId === null;
  const run = ++tabSlideRun;
  if (from === to || !single || modalOpen || geminiPanelOpen || motionOff() || !ids.includes(from) || !ids.includes(to)) {
    api.endTabSlide();
    return;
  }
  api.beginTabSlide(from, to, ids.indexOf(to) > ids.indexOf(from) ? 1 : -1);
  let t0 = 0;
  const step = (now: number) => {
    if (run !== tabSlideRun) return;
    if (!t0) t0 = now;
    if (now - t0 >= GLIDE_MS) {
      api.endTabSlide();
      return;
    }
    api.moveTabSlide(glideCurve(now - t0));
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function selectSlot(slotId: number, notifyMain = true): void {
  if (slotId !== state.selectedSlotId && !findBar.classList.contains('hidden')) closeFindBar();
  slideTabs(state.selectedSlotId, slotId);
  // Opening a sleeping tab is enough to wake it
  if (state.cols === 1 && state.rows === 1 && state.slots[slotId]?.isSleeping) void api.wakeSlot(slotId);
  state.selectedSlotId = slotId;
  if (notifyMain) {
    void api.setSelectedSlot(slotId);
  }

  const isSingleMode = state.cols === 1 && state.rows === 1 && state.zoomedSlotId === null;
  for (const [id, refs] of paneRefs.entries()) {
    refs.frame.classList.toggle('selected', id === slotId);
    if (isSingleMode) {
      refs.frame.classList.toggle('hidden', id !== slotId);
    }
  }

  selectedSlotPill.textContent = `Tab #${slotId}`;
  const slot = state.slots[slotId];
  if (slot && document.activeElement !== globalUrlInput) {
    globalUrlInput.value = formatOmniboxUrl(slot.url);
  }
  globalBackBtn.disabled = !slot?.canGoBack;
  globalForwardBtn.disabled = !slot?.canGoForward;
  globalReloadBtn.innerHTML = slot?.isLoading ? uiIcon('close', 14) : uiIcon('refresh', 14);
  chromeLoadBar.classList.toggle('hidden', !slot?.isLoading);
  renderChromeTabStrip();
  updateBookmarkStar();
  syncToolbarExtensionActions();
  if (isSingleMode) {
    scheduleBoundsSync();
  }
}

function createPaneElement(slotId: number): PaneDomRefs {
  const frame = document.createElement('div');
  frame.className = 'pane-frame';
  frame.dataset.slotId = String(slotId);
  if (slotId === state.selectedSlotId) {
    frame.classList.add('selected');
  }

  const header = document.createElement('div');
  header.className = 'pane-header';

  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = 'pane-slot-badge';
  badge.innerHTML = `<span class="proxy-dot"></span><span>#${slotId}</span>`;
  badge.title =
    state.sessionMode === 'shared'
      ? `Tab #${slotId} (Shared Session persist:cybercore-shared)`
      : `Tab #${slotId} (Isolated Session persist:slot-${slotId})`;
  badge.addEventListener('click', () => {
    selectSlot(slotId);
    void api.focusSlotView(slotId);
  });

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'pane-btn';
  backBtn.innerHTML = uiIcon('arrowLeft', 12);
  backBtn.title = 'Back';
  backBtn.addEventListener('click', () => {
    selectSlot(slotId);
    void api.goBack(slotId);
  });

  const forwardBtn = document.createElement('button');
  forwardBtn.type = 'button';
  forwardBtn.className = 'pane-btn';
  forwardBtn.innerHTML = uiIcon('arrowRight', 12);
  forwardBtn.title = 'Forward';
  forwardBtn.addEventListener('click', () => {
    selectSlot(slotId);
    void api.goForward(slotId);
  });

  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.className = 'pane-btn';
  reloadBtn.innerHTML = uiIcon('refresh', 12);
  reloadBtn.title = 'Reload / Wake Tab';
  reloadBtn.addEventListener('click', () => {
    selectSlot(slotId);
    void api.reloadSlot(slotId);
  });

  const urlForm = document.createElement('form');
  urlForm.className = 'pane-url-form';
  const urlInput = document.createElement('input');
  urlInput.type = 'text';
  urlInput.className = 'pane-url-input';
  urlInput.placeholder = 'Search Google or URL';
  urlInput.spellcheck = false;
  urlInput.addEventListener('focus', () => selectSlot(slotId));
  urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    selectSlot(slotId);
    void api.navigateSlot(slotId, urlInput.value);
    urlInput.blur();
  });
  urlForm.appendChild(urlInput);

  const actionsCluster = document.createElement('div');
  actionsCluster.className = 'pane-actions-cluster';

  const extBtn = document.createElement('button');
  extBtn.type = 'button';
  extBtn.className = 'pane-btn';
  extBtn.innerHTML = uiIcon('puzzle', 12);
  extBtn.title = `Extensions for Tab #${slotId}`;
  extBtn.addEventListener('click', () => {
    selectSlot(slotId);
    void openTabExtensionsMenu(slotId);
  });

  const zoomBtn = document.createElement('button');
  zoomBtn.type = 'button';
  zoomBtn.className = 'pane-btn';
  zoomBtn.innerHTML = uiIcon('maximize', 12);
  zoomBtn.title = `Fullscreen / Restore Tab #${slotId}`;
  zoomBtn.addEventListener('click', () => {
    selectSlot(slotId);
    const nextZoom = state.zoomedSlotId === slotId ? null : slotId;
    void toggleZoom(nextZoom);
  });

  const dotsBtn = document.createElement('button');
  dotsBtn.type = 'button';
  dotsBtn.className = 'pane-btn';
  dotsBtn.innerHTML = uiIcon('dotsVertical', 12);
  dotsBtn.title = `Tab #${slotId} Menu (History, Downloads, Extensions, Proxy, Clear Data)`;
  dotsBtn.addEventListener('click', () => {
    selectSlot(slotId);
    openTabChromeMenu(slotId);
  });

  actionsCluster.append(extBtn, zoomBtn, dotsBtn);
  header.append(badge, backBtn, forwardBtn, reloadBtn, urlForm, actionsCluster);

  const viewport = document.createElement('div');
  viewport.className = 'pane-viewport';
  viewport.addEventListener('mousedown', () => selectSlot(slotId));

  const placeholder = document.createElement('div');
  placeholder.className = 'pane-placeholder';
  viewport.appendChild(placeholder);

  frame.append(header, viewport);

  return {
    frame,
    badge,
    backBtn,
    forwardBtn,
    reloadBtn,
    urlInput,
    extBtn,
    zoomBtn,
    dotsBtn,
    viewport,
    placeholder
  };
}

function updatePaneDomFromState(slotId: number, slot: SlotRuntimeState): void {
  const refs = paneRefs.get(slotId);
  if (!refs) return;

  refs.backBtn.disabled = !slot.canGoBack;
  refs.forwardBtn.disabled = !slot.canGoForward;
  refs.reloadBtn.innerHTML = slot.isLoading ? uiIcon('close', 12) : uiIcon('refresh', 12);
  refs.badge.classList.toggle('has-proxy', Boolean(slot.proxy?.enabled));
  refs.zoomBtn.innerHTML = uiIcon(state.zoomedSlotId === slotId ? 'minimize' : 'maximize', 12);
  refs.zoomBtn.title =
    state.zoomedSlotId === slotId ? 'Restore Grid (Esc)' : `Fullscreen Tab #${slotId}`;

  if (document.activeElement !== refs.urlInput) {
    refs.urlInput.value = slot.url || '';
  }

  if (slot.isHidden) {
    refs.placeholder.innerHTML = `
      <div class="pane-placeholder-title"><span class="inline-title-icon">${uiIcon('lock', 13)}</span> Tab #${slotId} Hidden</div>
      <div class="pane-placeholder-sub">Stealth mode active — login &amp; cookies preserved</div>
      <button class="primary-sm-btn reveal-inline-btn">Reveal Tab</button>
    `;
    refs.placeholder.querySelector('.reveal-inline-btn')?.addEventListener('click', () => {
      void api.setSlotHidden(slotId, false);
    });
  } else if (slot.isSleeping) {
    refs.placeholder.innerHTML = `
      <div class="pane-placeholder-title">Tab #${slotId} Sleeping</div>
      <div class="pane-placeholder-sub">Cookies &amp; login preserved (${escapeHtml(slot.url)})</div>
      <button class="primary-sm-btn wake-inline-btn">Wake Tab</button>
    `;
    refs.placeholder.querySelector('.wake-inline-btn')?.addEventListener('click', () => {
      void api.wakeSlot(slotId);
    });
  } else if (slot.isQueued && !slot.isInitialized) {
    refs.placeholder.innerHTML = `
      <div class="pane-placeholder-title">Tab #${slotId} Loading...</div>
      <div class="pane-placeholder-sub">Smooth staggered start for zero lag</div>
    `;
  } else if (slot.lastError) {
    refs.placeholder.innerHTML = `
      <div class="pane-placeholder-title">Tab #${slotId} Error</div>
      <div class="pane-error-text">${escapeHtml(slot.lastError)}</div>
      <button class="primary-sm-btn retry-inline-btn">Reload</button>
    `;
    refs.placeholder.querySelector('.retry-inline-btn')?.addEventListener('click', () => {
      void api.reloadSlot(slotId);
    });
  } else if (!slot.isInitialized) {
    refs.placeholder.innerHTML = `
      <div class="pane-placeholder-title">Tab #${slotId}</div>
      <div class="pane-placeholder-sub">Starting isolated session...</div>
    `;
  } else {
    refs.placeholder.innerHTML = '';
  }
}

function rebuildGrid(): void {
  gridContainer.innerHTML = '';
  paneRefs.clear();

  const isSingleMode = state.cols === 1 && state.rows === 1 && state.zoomedSlotId === null;
  gridViewport.classList.toggle('chrome-single-mode', isSingleMode);

  const visibleIds = getVisibleSlotIds();
  const minColW = state.cols >= 5 ? 210 : 240;
  const minRowH = state.rows >= 3 ? 190 : 220;

  if (state.zoomedSlotId !== null || isSingleMode) {
    gridContainer.style.gridTemplateColumns = '1fr';
    gridContainer.style.gridTemplateRows = '1fr';
  } else {
    gridContainer.style.gridTemplateColumns = `repeat(${state.cols}, minmax(${minColW}px, 1fr))`;
    gridContainer.style.gridTemplateRows = `repeat(${state.rows}, minmax(${minRowH}px, 1fr))`;
  }

  for (const slotId of visibleIds) {
    const refs = createPaneElement(slotId);
    if (state.zoomedSlotId !== null) {
      if (slotId === state.zoomedSlotId) {
        refs.frame.classList.add('zoomed-active');
      } else {
        refs.frame.classList.add('hidden');
      }
    } else if (isSingleMode && slotId !== state.selectedSlotId) {
      refs.frame.classList.add('hidden');
    }
    paneRefs.set(slotId, refs);
    gridContainer.appendChild(refs.frame);

    const slotData = state.slots[slotId];
    if (slotData) {
      updatePaneDomFromState(slotId, slotData);
    }
  }

  renderChromeTabStrip();
  scheduleBoundsSync();
}

function scheduleBoundsSync(): void {
  if (boundsRafPending) return;
  boundsRafPending = true;
  requestAnimationFrame(() => {
    boundsRafPending = false;
    syncBoundsNow();
  });
}

function syncBoundsNow(): void {
  const viewportRect = gridViewport.getBoundingClientRect();
  const minToolbarY = Math.round(viewportRect.top);
  const bounds: SlotBoundsPayload[] = [];
  const isSingleMode = state.cols === 1 && state.rows === 1 && state.zoomedSlotId === null;

  for (const [slotId, refs] of paneRefs.entries()) {
    if ((state.zoomedSlotId !== null && slotId !== state.zoomedSlotId) || (isSingleMode && slotId !== state.selectedSlotId)) {
      bounds.push({ slotId, x: 0, y: 0, width: 0, height: 0, visible: false });
      continue;
    }

    const rect = refs.viewport.getBoundingClientRect();
    const isInsideViewport =
      rect.width >= 20 &&
      rect.height >= 20 &&
      rect.bottom > viewportRect.top + 4 &&
      rect.top < viewportRect.bottom - 4 &&
      rect.right > viewportRect.left + 4 &&
      rect.left < viewportRect.right - 4;

    if (!isInsideViewport) {
      bounds.push({ slotId, x: 0, y: 0, width: 0, height: 0, visible: false });
      continue;
    }

    const clippedLeft = Math.max(rect.left, viewportRect.left);
    const clippedTop = Math.max(rect.top, viewportRect.top);
    const clippedRight = Math.min(rect.right, viewportRect.right);
    const clippedBottom = Math.min(rect.bottom, viewportRect.bottom);

    bounds.push({
      slotId,
      x: Math.round(clippedLeft),
      y: Math.round(clippedTop),
      width: Math.max(0, Math.round(clippedRight - clippedLeft)),
      height: Math.max(0, Math.round(clippedBottom - clippedTop)),
      visible: clippedRight - clippedLeft >= 20 && clippedBottom - clippedTop >= 20
    });
  }

  let geminiBounds: SidePanelBoundsPayload | null = null;
  if (!geminiSidePanel.classList.contains('hidden')) {
    const gr = geminiPanelViewport.getBoundingClientRect();
    geminiBounds = {
      x: Math.round(gr.left - panelShift),
      y: Math.round(gr.top),
      width: Math.max(0, Math.round(gr.width)),
      height: Math.max(0, Math.round(gr.height)),
      visible: gr.width >= 40 && gr.height >= 40
    };
  } else {
    geminiBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };
  }

  void api.updateSlotBounds(bounds, minToolbarY, geminiBounds);
}

function toggleGeminiPanel(forceOpen?: boolean, mode?: SidePanelMode): void {
  const targetMode = mode || currentSidePanelMode;
  if (mode && mode !== currentSidePanelMode) {
    currentSidePanelMode = mode;
    void api.setSidePanelMode(mode);
  }
  const titleEl = document.getElementById('side-panel-title-text');
  if (titleEl) {
    titleEl.textContent = currentSidePanelMode === 'customize' ? 'Customize Browser' : 'Gemini';
  }
  const wasOpen = geminiPanelOpen;
  geminiPanelOpen = typeof forceOpen === 'boolean' ? forceOpen : !geminiPanelOpen;
  askGeminiBtn.classList.toggle('active', geminiPanelOpen && currentSidePanelMode === 'gemini');
  if (wasOpen !== geminiPanelOpen) slidePanel(geminiPanelOpen);
  else scheduleBoundsSync();
}

let panelRun = 0;
let panelShift = 0;

/** The panel frame and the live page inside it move together, one step per screen refresh. */
function slidePanel(open: boolean): void {
  const run = ++panelRun;
  const apply = (px: number) => {
    panelShift = px;
    geminiSidePanel.style.transform = px ? `translateX(${px}px)` : '';
    api.setPanelShift(px);
  };
  const finish = () => {
    if (!open) geminiSidePanel.classList.add('hidden');
    apply(0);
    scheduleBoundsSync();
  };
  if (motionOff() || modalOpen) {
    geminiSidePanel.classList.toggle('hidden', !open);
    finish();
    return;
  }
  const wasHidden = geminiSidePanel.classList.contains('hidden');
  geminiSidePanel.classList.remove('hidden');
  const width = geminiSidePanel.offsetWidth;
  const start = wasHidden ? width : panelShift;
  const end = open ? 0 : width;
  apply(start);
  scheduleBoundsSync();
  let t0 = 0;
  const step = (now: number) => {
    if (run !== panelRun) return;
    if (!t0) t0 = now;
    if (now - t0 >= GLIDE_MS) {
      finish();
      return;
    }
    apply(Math.round(start + (end - start) * glideCurve(now - t0)));
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function navigateByGlobalMode(rawInput: string): Promise<void> {
  if (interceptV25Url(rawInput)) return;
  if (state.addressMode === 'all') {
    const visibleIds = getVisibleSlotIds();
    await api.navigateAll(visibleIds, rawInput);
    showToast(`Opened across ${visibleIds.length} isolated tabs`);
  } else {
    await api.navigateSlot(state.selectedSlotId, rawInput);
  }
}

async function applyGridDimensions(cols: number, rows: number): Promise<void> {
  if (cols * rows > state.maxSlots) {
    showToast(`Maximum supported simultaneous tabs is ${state.maxSlots}`);
    return;
  }
  state = await api.setGridDimensions(cols, rows);
  updateGlobalHeaderUI();
  rebuildGrid();
}

async function toggleZoom(slotId: number | null): Promise<void> {
  state.zoomedSlotId = slotId;
  await api.setZoomSlot(slotId);
  updateGlobalHeaderUI();
  rebuildGrid();
}

let modalCloseTimer: number | null = null;
let stageRun = 0;
const stage = document.getElementById('stage') as HTMLDivElement;

/** Put a picture of the page where the page was, so it can sink back behind the dialog. */
async function raiseStage(): Promise<void> {
  const run = ++stageRun;
  if (motionOff() || stage.childElementCount > 0) return;
  const shots = await Promise.race([
    api.captureStage().catch(() => []),
    new Promise<[]>((resolve) => window.setTimeout(() => resolve([]), 140))
  ]);
  if (run !== stageRun || !modalOpen || shots.length === 0) return;
  const cards = await Promise.all(
    shots.map(async (shot) => {
      const img = new Image();
      img.src = shot.image;
      img.style.cssText = `left:${shot.x}px;top:${shot.y}px;width:${shot.width}px;height:${shot.height}px`;
      await img.decode().catch(() => undefined);
      return img;
    })
  );
  if (run !== stageRun || !modalOpen) return;
  stage.replaceChildren(...cards);
}

function clearStage(): void {
  stageRun++;
  stage.classList.remove('sunk');
  stage.replaceChildren();
}

async function openModal(
  title: string,
  renderFn: (container: HTMLDivElement) => void,
  variant: 'modal' | 'dropdown' = 'modal'
): Promise<void> {
  modalOpen = true;
  if (modalCloseTimer !== null) {
    window.clearTimeout(modalCloseTimer);
    modalCloseTimer = null;
  }
  modalBackdrop.classList.remove('closing');
  await raiseStage();
  if (!modalOpen) return;
  await api.setOverlayActive(true);
  if (!modalOpen) return;
  modalBackdrop.classList.toggle('dropdown-right', variant === 'dropdown');
  modalDialog.classList.toggle('chrome-dropdown-dialog', variant === 'dropdown');
  modalTitle.textContent = title;
  modalBody.innerHTML = '';
  renderFn(modalBody);
  modalBackdrop.classList.remove('hidden');
  requestAnimationFrame(() => {
    if (modalOpen) stage.classList.add('sunk');
  });
}

function closeModal(): void {
  if (!modalOpen) return;
  modalOpen = false;
  const finish = () => {
    modalCloseTimer = null;
    modalBackdrop.classList.add('hidden');
    modalBackdrop.classList.remove('dropdown-right', 'closing');
    modalDialog.classList.remove('chrome-dropdown-dialog');
    modalBody.innerHTML = '';
    // Never bring tabs back over the privacy lock screen
    if (lockScreen.classList.contains('hidden')) {
      // Drop the picture only after the live page is back in front of it
      const run = ++stageRun;
      void api.setOverlayActive(false).then(() =>
        window.setTimeout(() => {
          if (run === stageRun && !modalOpen) clearStage();
        }, 60)
      );
      // Hand the keyboard back to the page unless the user moved on to a toolbar field
      if (document.activeElement === document.body) void api.focusSlotView(state.selectedSlotId);
    }
    scheduleBoundsSync();
  };
  if (motionOff()) {
    finish();
    return;
  }
  modalBackdrop.classList.add('closing');
  stage.classList.remove('sunk');
  modalCloseTimer = window.setTimeout(finish, stage.childElementCount > 0 ? 240 : 170);
}

function openGoogleAppsModal(): void {
  void openModal(
    'Google Apps',
    (body) => {
      const favLabel = document.createElement('div');
      favLabel.className = 'apps-sec-label';
      favLabel.textContent = 'Your Favorites';
      body.appendChild(favLabel);

      const favGrid = document.createElement('div');
      favGrid.className = 'google-apps-grid';

      const moreLabel = document.createElement('div');
      moreLabel.className = 'apps-sec-label';
      moreLabel.textContent = 'More Google Apps';

      const moreGrid = document.createElement('div');
      moreGrid.className = 'google-apps-grid';

      state.quickLinks.forEach((link, idx) => {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'google-app-tile';
        tile.innerHTML = `
          <span class="google-app-badge" style="background:${escapeHtml(link.color)};">${escapeHtml(link.label.charAt(0))}</span>
          <span>${escapeHtml(link.label)}</span>
        `;
        tile.addEventListener('click', () => {
          closeModal();
          void navigateByGlobalMode(link.url);
        });
        (idx < 9 ? favGrid : moreGrid).appendChild(tile);
      });

      body.appendChild(favGrid);
      if (moreGrid.children.length > 0) {
        body.appendChild(moreLabel);
        body.appendChild(moreGrid);
      }

      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'apps-more-btn';
      moreBtn.textContent = 'More from Google';
      moreBtn.addEventListener('click', () => {
        closeModal();
        void navigateByGlobalMode('https://about.google/products/');
      });
      body.appendChild(moreBtn);
    },
    'dropdown'
  );
}

function openFindBar(): void {
  const opening = findBar.classList.contains('hidden');
  findBar.classList.remove('hidden');
  if (opening) syncBoundsNow();
  findInput.focus();
  findInput.select();
  if (findInput.value.trim()) {
    void api.findInSlot(state.selectedSlotId, findInput.value, true, false);
  }
}

function closeFindBar(): void {
  findBar.classList.add('hidden');
  syncBoundsNow();
  findCount.textContent = '0/0';
  void api.stopFindInSlot(state.selectedSlotId);
}

function openCustomizeModal(): void {
  openModal('Customize Browser', (body) => {
    const label1 = document.createElement('div');
    label1.className = 'list-card-title';
    label1.textContent = 'Browser Theme';
    body.appendChild(label1);

    const swatchGrid = document.createElement('div');
    swatchGrid.className = 'theme-swatch-grid';
    const themes: Array<{ id: ThemeMode; label: string; bg: string; accent: string }> = [
      { id: 'dark', label: 'Obsidian Dark', bg: '#0d1117', accent: '#38bdf8' },
      { id: 'light', label: 'Chrome Light', bg: '#f1f3f4', accent: '#1a73e8' },
      { id: 'midnight', label: 'Midnight Slate', bg: '#090b12', accent: '#818cf8' },
      { id: 'emerald', label: 'Deep Forest', bg: '#07100d', accent: '#10b981' },
      { id: 'crimson', label: 'Ember Noir', bg: '#12090c', accent: '#f43f5e' }
    ];

    for (const t of themes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `theme-swatch-btn ${state.theme === t.id ? 'active' : ''}`;
      btn.innerHTML = `<span class="theme-swatch-dot" style="background:linear-gradient(135deg, ${t.bg} 50%, ${t.accent} 50%);"></span><span>${escapeHtml(t.label)}</span>`;
      btn.addEventListener('click', () => {
        state.theme = t.id;
        applyTheme(t.id, state.accentColor);
        void api.setTheme(t.id);
        openCustomizeModal();
      });
      swatchGrid.appendChild(btn);
    }
    body.appendChild(swatchGrid);

    const accentRow = document.createElement('div');
    accentRow.className = 'menu-deck-row';
    accentRow.innerHTML = `<span class="menu-deck-label">Custom Accent Color</span>`;
    const accentRight = document.createElement('div');
    accentRight.className = 'menu-deck-btns';

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = state.accentColor || '#38bdf8';
    colorInput.addEventListener('input', () => {
      state.accentColor = colorInput.value;
      applyTheme(state.theme, state.accentColor);
      void api.setAccentColor(state.accentColor);
    });

    const resetAccentBtn = document.createElement('button');
    resetAccentBtn.className = 'ghost-sm-btn';
    resetAccentBtn.textContent = 'Reset';
    resetAccentBtn.addEventListener('click', () => {
      state.accentColor = '#38bdf8';
      colorInput.value = '#38bdf8';
      applyTheme(state.theme, '#38bdf8');
      void api.setAccentColor('#38bdf8');
    });

    accentRight.append(colorInput, resetAccentBtn);
    accentRow.appendChild(accentRight);
    body.appendChild(accentRow);

    const bmRow = document.createElement('div');
    bmRow.className = 'menu-deck-row';
    bmRow.innerHTML = `<span class="menu-deck-label">Show Bookmarks Bar (Ctrl+Shift+B)</span>`;
    const bmBtn = document.createElement('button');
    bmBtn.className = 'primary-sm-btn';
    bmBtn.textContent = state.showBookmarksBar ? 'Visible' : 'Hidden';
    bmBtn.addEventListener('click', () => {
      state.showBookmarksBar = !state.showBookmarksBar;
      void api.setShowBookmarksBar(state.showBookmarksBar);
      renderBookmarksBar();
      scheduleBoundsSync();
      openCustomizeModal();
    });
    bmRow.appendChild(bmBtn);
    body.appendChild(bmRow);
  });
}

function openBookmarksModal(): void {
  openModal('Bookmarks Manager', (body) => {
    const currentSlot = state.slots[state.selectedSlotId];
    const addRow = document.createElement('div');
    addRow.className = 'modal-row';
    const titleIn = document.createElement('input');
    titleIn.className = 'modal-input';
    titleIn.style.flex = '1';
    titleIn.placeholder = 'Bookmark title';
    titleIn.value = currentSlot?.title || '';

    const urlIn = document.createElement('input');
    urlIn.className = 'modal-input';
    urlIn.style.flex = '1.5';
    urlIn.placeholder = 'https://...';
    urlIn.value = currentSlot?.url || 'https://www.google.com';

    const addBtn = document.createElement('button');
    addBtn.className = 'primary-sm-btn';
    addBtn.textContent = '+ Save';
    addBtn.addEventListener('click', async () => {
      state.bookmarks = await api.addBookmark(titleIn.value || urlIn.value, urlIn.value);
      renderBookmarksBar();
      updateBookmarkStar();
      openBookmarksModal();
    });

    addRow.append(titleIn, urlIn, addBtn);
    body.appendChild(addRow);

    for (const bm of state.bookmarks) {
      const card = document.createElement('div');
      card.className = 'list-card';
      card.innerHTML = `
        <div class="list-card-meta">
          <div class="list-card-title">${escapeHtml(bm.title)}</div>
          <div class="list-card-sub">${escapeHtml(bm.url)}</div>
        </div>
      `;
      const btns = document.createElement('div');
      btns.className = 'modal-row';
      const openBtn = document.createElement('button');
      openBtn.className = 'primary-sm-btn';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', () => {
        closeModal();
        void navigateByGlobalMode(bm.url);
      });
      const delBtn = document.createElement('button');
      delBtn.className = 'danger-btn';
      delBtn.textContent = 'Remove';
      delBtn.addEventListener('click', async () => {
        state.bookmarks = await api.removeBookmark(bm.id);
        renderBookmarksBar();
        updateBookmarkStar();
        openBookmarksModal();
      });
      btns.append(openBtn, delBtn);
      card.appendChild(btns);
      body.appendChild(card);
    }
  });
}

async function openSecretVaultModal(activeTab: 'files' | 'notes' | 'hidden' | 'pin' = 'files'): Promise<void> {
  const [notes, files] = await Promise.all([api.getSecretNotes(), api.getSecretFiles()]);

  openModal('Secret Vault & Stealth Privacy', (body) => {
    const tabBar = document.createElement('div');
    tabBar.className = 'modal-row';
    const makeTab = (id: 'files' | 'notes' | 'hidden' | 'pin', icon: UiIconName, label: string) => {
      const b = document.createElement('button');
      b.className = activeTab === id ? 'primary-sm-btn' : 'ghost-sm-btn';
      b.innerHTML = `${uiIcon(icon, 13)}<span>${escapeHtml(label)}</span>`;
      b.addEventListener('click', () => void openSecretVaultModal(id));
      return b;
    };
    tabBar.append(
      makeTab('files', 'folder', `Secret Files (${files.length})`),
      makeTab('notes', 'fileText', `Secret Notes (${notes.length})`),
      makeTab('hidden', 'eyeOff', 'Hidden Tabs'),
      makeTab('pin', 'key', state.hasPin ? 'PIN (Active)' : 'Set PIN')
    );
    body.appendChild(tabBar);

    if (activeTab === 'files') {
      const top = document.createElement('div');
      top.className = 'modal-row';
      top.style.justifyContent = 'space-between';
      top.innerHTML = `<span class="list-card-sub">Files are encrypted locally with AES-256-GCM inside your private vault.</span>`;
      const addFileBtn = document.createElement('button');
      addFileBtn.className = 'primary-sm-btn';
      addFileBtn.textContent = '+ Hide / Save File';
      addFileBtn.addEventListener('click', async () => {
        await api.importSecretFile();
        showToast('File encrypted & stored in Secret Vault');
        void openSecretVaultModal('files');
      });
      top.appendChild(addFileBtn);
      body.appendChild(top);

      if (files.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'list-card';
        empty.innerHTML = `<span class="list-card-sub">No secret files saved yet.</span>`;
        body.appendChild(empty);
      } else {
        for (const f of files) {
          const card = document.createElement('div');
          card.className = 'list-card';
          card.innerHTML = `
            <div class="list-card-meta">
              <div class="list-card-title">${escapeHtml(f.name)}</div>
              <div class="list-card-sub">${formatBytes(f.size)} • ${new Date(f.addedAt).toLocaleString()}</div>
            </div>
          `;
          const btns = document.createElement('div');
          btns.className = 'modal-row';
          const expBtn = document.createElement('button');
          expBtn.className = 'primary-sm-btn';
          expBtn.textContent = 'Export';
          expBtn.addEventListener('click', async () => {
            const ok = await api.exportSecretFile(f.id, f.name);
            if (ok) showToast(`Exported ${f.name}`);
          });
          const delBtn = document.createElement('button');
          delBtn.className = 'danger-btn';
          delBtn.textContent = 'Delete';
          delBtn.addEventListener('click', async () => {
            await api.deleteSecretFile(f.id);
            void openSecretVaultModal('files');
          });
          btns.append(expBtn, delBtn);
          card.appendChild(btns);
          body.appendChild(card);
        }
      }
    } else if (activeTab === 'notes') {
      const form = document.createElement('div');
      form.className = 'list-card';
      form.style.flexDirection = 'column';
      form.style.alignItems = 'stretch';
      const titleIn = document.createElement('input');
      titleIn.className = 'modal-input';
      titleIn.placeholder = 'Secret note title (e.g. Private Key / Wallet / Account)';
      const contentIn = document.createElement('textarea');
      contentIn.className = 'modal-input';
      contentIn.rows = 3;
      contentIn.placeholder = 'Write encrypted note...';
      const saveBtn = document.createElement('button');
      saveBtn.className = 'primary-sm-btn';
      saveBtn.textContent = '+ Save Encrypted Note';
      saveBtn.addEventListener('click', async () => {
        if (!contentIn.value.trim() && !titleIn.value.trim()) return;
        await api.upsertSecretNote({ title: titleIn.value, content: contentIn.value });
        showToast('Secret note encrypted & saved');
        void openSecretVaultModal('notes');
      });
      form.append(titleIn, contentIn, saveBtn);
      body.appendChild(form);

      for (const n of notes) {
        const card = document.createElement('div');
        card.className = 'list-card';
        card.innerHTML = `
          <div class="list-card-meta">
            <div class="list-card-title">${escapeHtml(n.title)}</div>
            <div class="list-card-sub" style="white-space:pre-wrap;">${escapeHtml(n.content)}</div>
          </div>
        `;
        const delBtn = document.createElement('button');
        delBtn.className = 'danger-btn';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async () => {
          await api.deleteSecretNote(n.id);
          void openSecretVaultModal('notes');
        });
        card.appendChild(delBtn);
        body.appendChild(card);
      }
    } else if (activeTab === 'hidden') {
      const visibleIds = getVisibleSlotIds();
      for (const id of visibleIds) {
        const slot = state.slots[id];
        const card = document.createElement('div');
        card.className = 'list-card';
        card.innerHTML = `
          <div class="list-card-meta">
            <div class="list-card-title">Tab #${id} ${slot?.isHidden ? '• Hidden' : '• Visible'}</div>
            <div class="list-card-sub">${escapeHtml(slot?.url || 'https://www.google.com')}</div>
          </div>
        `;
        const btn = document.createElement('button');
        btn.className = slot?.isHidden ? 'primary-sm-btn' : 'ghost-sm-btn';
        btn.textContent = slot?.isHidden ? 'Reveal Tab' : 'Hide Tab';
        btn.addEventListener('click', async () => {
          await api.setSlotHidden(id, !slot?.isHidden);
          if (state.slots[id]) state.slots[id].isHidden = !slot?.isHidden;
          void openSecretVaultModal('hidden');
        });
        card.appendChild(btn);
        body.appendChild(card);
      }
    } else if (activeTab === 'pin') {
      const info = document.createElement('div');
      info.className = 'info-banner';
      info.textContent =
        'Set a PIN to lock PRIME X CYBERCORE™ on startup or anytime via Ctrl+Shift+L / Alt+X.';
      body.appendChild(info);

      const row = document.createElement('div');
      row.className = 'modal-row';
      const pinIn = document.createElement('input');
      pinIn.type = 'password';
      pinIn.className = 'modal-input';
      pinIn.style.flex = '1';
      pinIn.placeholder = 'Enter new PIN (4-8 digits)';
      const savePinBtn = document.createElement('button');
      savePinBtn.className = 'primary-sm-btn';
      savePinBtn.textContent = 'Save PIN';
      savePinBtn.addEventListener('click', async () => {
        if (pinIn.value.trim().length < 4) {
          showToast('PIN must be at least 4 characters');
          return;
        }
        const res = await api.setVaultPin(pinIn.value);
        state.hasPin = res.hasPin;
        showToast('Privacy PIN saved');
        void openSecretVaultModal('pin');
      });
      row.append(pinIn, savePinBtn);
      body.appendChild(row);

      const lockActions = document.createElement('div');
      lockActions.className = 'modal-row';
      if (state.hasPin) {
        const lockNowBtn = document.createElement('button');
        lockNowBtn.className = 'primary-sm-btn';
        lockNowBtn.innerHTML = `${uiIcon('lock', 13)}<span>Lock Browser Now</span>`;
        lockNowBtn.addEventListener('click', () => {
          closeModal();
          void lockBrowserNow();
        });
        const removePinBtn = document.createElement('button');
        removePinBtn.className = 'danger-btn';
        removePinBtn.textContent = 'Remove PIN';
        removePinBtn.addEventListener('click', async () => {
          const res = await api.setVaultPin('');
          state.hasPin = res.hasPin;
          showToast('PIN removed');
          void openSecretVaultModal('pin');
        });
        lockActions.append(lockNowBtn, removePinBtn);
      }
      body.appendChild(lockActions);
    }
  });
}

async function lockBrowserNow(): Promise<void> {
  await api.lockVault();
  state.isLocked = true;
  lockError.textContent = '';
  lockPinInput.value = '';
  lockScreen.classList.remove('hidden');
  lockPinInput.focus();
}

function openSettingsAboutModal(): void {
  openModal('Settings & About PRIME X CYBERCORE™', (body) => {
    const seRow = document.createElement('div');
    seRow.className = 'menu-deck-row';
    seRow.innerHTML = `<span class="menu-deck-label">Default Search Engine</span>`;
    const select = document.createElement('select');
    select.className = 'modal-select';
    for (const opt of [
      { id: 'google', label: 'Google (Default)' },
      { id: 'duckduckgo', label: 'DuckDuckGo' },
      { id: 'bing', label: 'Microsoft Bing' },
      { id: 'brave', label: 'Brave Search' },
      { id: 'yahoo', label: 'Yahoo' },
      { id: 'ecosia', label: 'Ecosia' }
    ]) {
      const o = document.createElement('option');
      o.value = opt.id;
      o.textContent = opt.label;
      if (state.searchEngine === opt.id) o.selected = true;
      select.appendChild(o);
    }
    select.addEventListener('change', () => {
      state.searchEngine = select.value as SearchEngineId;
      void api.setSearchEngine(state.searchEngine);
      updateGlobalHeaderUI();
      showToast(`Search engine set to ${select.options[select.selectedIndex].text}`);
    });
    seRow.appendChild(select);
    body.appendChild(seRow);

    const verCard = document.createElement('div');
    verCard.className = 'list-card';
    verCard.innerHTML = `
      <div class="list-card-meta">
        <div class="list-card-title">PRIME X CYBERCORE™ — v${escapeHtml(formatDisplayVersion(state.appVersion || latestUpdateStatus.currentVersion))}</div>
        <div class="list-card-sub">${escapeHtml(latestUpdateStatus.message || 'Chromium 144 • Multi-Tab & MV3 Extension Engine')}</div>
      </div>
    `;
    const updBtn = document.createElement('button');
    updBtn.className = 'primary-sm-btn';
    updBtn.textContent =
      latestUpdateStatus.state === 'downloaded'
        ? `Update & Restart (v${latestUpdateStatus.availableVersion || ''})`
        : 'Check for Updates';
    updBtn.addEventListener('click', async () => {
      if (latestUpdateStatus.state === 'downloaded') {
        await api.quitAndInstallUpdate();
        return;
      }
      updBtn.textContent = 'Checking...';
      const next = await api.checkForUpdates();
      renderUpdateStatus(next);
      showToast(next.message || `Version ${next.currentVersion}`);
      openSettingsAboutModal();
    });
    verCard.appendChild(updBtn);
    body.appendChild(verCard);
  });
}

function openGlobalChromeMenu(): void {
  const activeOp = state.operators.find((o) => o.id === state.activeOperatorId);
  const activeSlot = state.slots[state.selectedSlotId];
  const curZoomPct = Math.round((activeSlot?.zoomFactor || 1) * 100);

  void openModal(
    'PRIME X CYBERCORE™',
    (body) => {
      // 1. Zoom Deck (first control, just like Chrome)
    const zoomDeck = document.createElement('div');
    zoomDeck.className = 'menu-deck-row';
    zoomDeck.innerHTML = `<span class="menu-deck-label">Zoom (Tab #${state.selectedSlotId})</span>`;
    const zoomBtns = document.createElement('div');
    zoomBtns.className = 'menu-deck-btns';

    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.className = 'ghost-sm-btn';
    zoomOutBtn.textContent = '−';
    const zoomLabel = document.createElement('span');
    zoomLabel.className = 'list-card-sub';
    zoomLabel.style.minWidth = '42px';
    zoomLabel.style.textAlign = 'center';
    zoomLabel.textContent = `${curZoomPct}%`;
    const zoomInBtn = document.createElement('button');
    zoomInBtn.className = 'ghost-sm-btn';
    zoomInBtn.textContent = '+';
    const zoomResetBtn = document.createElement('button');
    zoomResetBtn.className = 'ghost-sm-btn';
    zoomResetBtn.textContent = '100%';
    const fullBtn = document.createElement('button');
    fullBtn.className = 'ghost-sm-btn';
    fullBtn.innerHTML = uiIcon(state.zoomedSlotId === state.selectedSlotId ? 'minimize' : 'maximize', 13);
    fullBtn.title = 'Fullscreen Tab';

    const applyZoomDelta = async (nextFactor: number) => {
      const updated = await api.setSlotZoom(state.selectedSlotId, nextFactor);
      if (state.slots[state.selectedSlotId]) state.slots[state.selectedSlotId].zoomFactor = updated;
      zoomLabel.textContent = `${Math.round(updated * 100)}%`;
    };
    zoomOutBtn.addEventListener('click', () => void applyZoomDelta((state.slots[state.selectedSlotId]?.zoomFactor || 1) - 0.1));
    zoomInBtn.addEventListener('click', () => void applyZoomDelta((state.slots[state.selectedSlotId]?.zoomFactor || 1) + 0.1));
    zoomResetBtn.addEventListener('click', () => void applyZoomDelta(1));
    fullBtn.addEventListener('click', () => {
      closeModal();
      void toggleZoom(state.zoomedSlotId === state.selectedSlotId ? null : state.selectedSlotId);
    });
    zoomBtns.append(zoomOutBtn, zoomLabel, zoomInBtn, zoomResetBtn, fullBtn);
    zoomDeck.appendChild(zoomBtns);
    body.appendChild(zoomDeck);

    // 2. Edit Deck (Cut / Copy / Paste)
    const editDeck = document.createElement('div');
    editDeck.className = 'menu-deck-row';
    editDeck.innerHTML = `<span class="menu-deck-label">Edit (Tab #${state.selectedSlotId})</span>`;
    const editBtns = document.createElement('div');
    editBtns.className = 'menu-deck-btns';
    for (const act of [
      { id: 'cut' as const, label: 'Cut' },
      { id: 'copy' as const, label: 'Copy' },
      { id: 'paste' as const, label: 'Paste' }
    ]) {
      const b = document.createElement('button');
      b.className = 'ghost-sm-btn';
      b.textContent = act.label;
      b.addEventListener('click', () => {
        closeModal();
        void api.slotEditCommand(state.selectedSlotId, act.id);
      });
      editBtns.appendChild(b);
    }
    editDeck.appendChild(editBtns);
    body.appendChild(editDeck);

    const list = document.createElement('div');
    list.className = 'chrome-menu-list';

    const addItem = (icon: UiIconName, label: string, hint: string, onClick: () => void) => {
      const btn = document.createElement('button');
      btn.className = 'chrome-menu-item';
      btn.innerHTML = `<span class="chrome-menu-left"><span class="chrome-menu-icon">${uiIcon(icon, 14)}</span><span>${escapeHtml(label)}</span></span><span class="chrome-menu-hint">${escapeHtml(hint)}</span>`;
      btn.addEventListener('click', onClick);
      list.appendChild(btn);
    };

    addItem('search', 'Find in Page', 'Ctrl+F', () => {
      closeModal();
      openFindBar();
    });
    addItem('globe', 'Translate Active Page (বাংলা / Auto)', `Tab #${state.selectedSlotId}`, () => {
      closeModal();
      void api.translateSlot(state.selectedSlotId, 'bn');
    });
    addItem('printer', 'Print Page', 'Ctrl+P', () => {
      closeModal();
      void api.printSlot(state.selectedSlotId);
    });
    addItem('camera', 'Capture Tab Screenshot (PNG)', `Save Tab #${state.selectedSlotId}`, async () => {
      closeModal();
      const res = await api.captureSlotScreenshot(state.selectedSlotId);
      if (res.ok && res.path) showToast(`Saved screenshot: ${res.path}`);
    });

    const sep0 = document.createElement('div');
    sep0.className = 'chrome-menu-sep';
    list.appendChild(sep0);

    addItem('puzzle', 'Extensions (chrome://extensions)', `${state.extensions.length} installed`, () => {
      void openManageExtensionsModal(state.selectedSlotId);
    });
    addItem('bookmark', 'Bookmarks Manager', `${state.bookmarks.length} saved (Ctrl+Shift+B)`, () => {
      openBookmarksModal();
    });
    addItem('clock', 'History', `Tab #${state.selectedSlotId} (Ctrl+H)`, () => {
      void openSlotHistoryModal(state.selectedSlotId);
    });
    addItem('download', 'Downloads', `Tab #${state.selectedSlotId} (Ctrl+J)`, () => {
      void openSlotDownloadsModal(state.selectedSlotId);
    });

    const sep1 = document.createElement('div');
    sep1.className = 'chrome-menu-sep';
    list.appendChild(sep1);

    addItem('lock', 'Secret Vault (Files, Notes & PIN)', 'Encrypted local vault', () => {
      void openSecretVaultModal('files');
    });
    addItem(
      activeSlot?.isHidden ? 'eye' : 'eyeOff',
      activeSlot?.isHidden ? 'Reveal Active Tab' : 'Hide Active Tab (Stealth)',
      `Tab #${state.selectedSlotId} (Ctrl+Shift+H)`,
      async () => {
        await api.setSlotHidden(state.selectedSlotId, !activeSlot?.isHidden);
        closeModal();
      }
    );
    addItem(
      'shield',
      'Session Mode (Isolated vs Shared)',
      state.sessionMode === 'isolated' ? 'Isolated Per-Tab' : 'Shared Login',
      () => {
        void toggleSessionMode();
        closeModal();
      }
    );

    const sep2 = document.createElement('div');
    sep2.className = 'chrome-menu-sep';
    list.appendChild(sep2);

    addItem('palette', 'Customize Browser (Themes & Accent)', state.theme, () => {
      openCustomizeModal();
    });
    addItem('grid', 'Custom Tab Grid (1–15 Tabs)', `Current: ${state.cols}×${state.rows}`, () => {
      openCustomGridModal();
    });
    addItem('users', 'Operators & Saved Workspaces', activeOp?.name || 'Operator 1', () => {
      openWorkspacesModal();
    });
    addItem('terminal', 'Developer Tools (Inspect Tab)', `F12 • Tab #${state.selectedSlotId}`, () => {
      closeModal();
      void api.toggleSlotDevTools(state.selectedSlotId);
    });
    addItem('moon', 'Sleep Other Tabs / Wake All', 'RAM Optimizer', async () => {
      await api.sleepNonSelected(state.selectedSlotId);
      showToast(`Slept other tabs (Tab #${state.selectedSlotId} active)`);
      closeModal();
    });
    addItem('globe', 'Real Chrome Multi-Profile Launcher', 'External fallback', () => {
      openChromeModeModal();
    });
    addItem(
      'settings',
      'Settings & About PRIME X CYBERCORE™',
      latestUpdateStatus.state === 'downloaded'
        ? `Update Ready (v${formatDisplayVersion(latestUpdateStatus.availableVersion || '')})`
        : `v${formatDisplayVersion(state.appVersion || latestUpdateStatus.currentVersion)}`,
      () => {
        openSettingsAboutModal();
      }
    );

    body.appendChild(list);
    },
    'dropdown'
  );
}

function openTabChromeMenu(slotId: number): void {
  const slot = state.slots[slotId];
  openModal(`Tab #${slotId} — Menu`, (body) => {
    const list = document.createElement('div');
    list.className = 'chrome-menu-list';

    const addItem = (icon: UiIconName, label: string, hint: string, onClick: () => void, danger = false) => {
      const btn = document.createElement('button');
      btn.className = 'chrome-menu-item';
      if (danger) {
        btn.style.borderColor = 'rgba(248,113,113,0.45)';
        btn.style.color = 'var(--danger)';
      }
      btn.innerHTML = `<span class="chrome-menu-left"><span class="chrome-menu-icon">${uiIcon(icon, 14)}</span><span>${escapeHtml(label)}</span></span><span class="chrome-menu-hint">${escapeHtml(hint)}</span>`;
      btn.addEventListener('click', onClick);
      list.appendChild(btn);
    };

    addItem('clock', 'History', `${slot?.historyCount ?? 0} pages (Tab #${slotId} only)`, () => {
      void openSlotHistoryModal(slotId);
    });
    addItem('download', 'Downloads', `Tab #${slotId} downloads`, () => {
      void openSlotDownloadsModal(slotId);
    });
    addItem('puzzle', 'Extensions → Manage Extensions', `Load Unpacked / Run Bot`, () => {
      void openManageExtensionsModal(slotId);
    });

    const sep = document.createElement('div');
    sep.className = 'chrome-menu-sep';
    list.appendChild(sep);

    addItem(
      'shield',
      'Proxy Settings',
      slot?.proxy?.enabled ? `${slot.proxy.protocol}://${slot.proxy.host}:${slot.proxy.port}` : 'Direct',
      () => openSlotProxyModal(slotId)
    );
    addItem(
      state.zoomedSlotId === slotId ? 'minimize' : 'maximize',
      state.zoomedSlotId === slotId ? 'Restore to Grid' : 'Fullscreen This Tab',
      'Other tabs keep running',
      () => {
        closeModal();
        void toggleZoom(state.zoomedSlotId === slotId ? null : slotId);
      }
    );
    addItem(slot?.isSleeping ? 'sun' : 'moon', slot?.isSleeping ? 'Wake Tab' : 'Sleep Tab', 'Free RAM, keep cookies', () => {
      if (slot?.isSleeping) void api.wakeSlot(slotId);
      else void api.sleepSlot(slotId);
      closeModal();
    });
    addItem(
      'trash',
      'Clear Tab Cookies, Cache & History',
      `Wipe persist:slot-${slotId}`,
      async () => {
        await api.clearSlotData(slotId);
        showToast(`Cleared all data for Tab #${slotId}`);
        closeModal();
      },
      true
    );

    body.appendChild(list);
  });
}

async function toggleSessionMode(): Promise<void> {
  const nextMode = state.sessionMode === 'shared' ? 'isolated' : 'shared';
  state = await api.setSessionMode(nextMode);
  updateGlobalHeaderUI();
  rebuildGrid();
  showToast(
    nextMode === 'shared'
      ? 'Switched to Shared Session (all tabs + extensions share one login)'
      : 'Switched to Isolated Tabs (each tab has separate cookies & proxy)'
  );
}

async function openTabExtensionsMenu(slotId: number): Promise<void> {
  state.extensions = await api.listExtensions();
  extCountBadge.textContent = String(state.extensions.length);

  openModal(`Tab #${slotId} — Extensions`, (body) => {
    const topRow = document.createElement('div');
    topRow.className = 'modal-row';
    topRow.style.justifyContent = 'space-between';

    const hint = document.createElement('span');
    hint.className = 'list-card-sub';
    hint.textContent =
      state.sessionMode === 'shared'
        ? 'Shared Session (persist:cybercore-shared)'
        : `Isolated Tab #${slotId} (persist:slot-${slotId})`;

    const manageBtn = document.createElement('button');
    manageBtn.className = 'primary-sm-btn';
    manageBtn.textContent = 'Manage Extensions';
    manageBtn.addEventListener('click', () => void openManageExtensionsModal(slotId));

    topRow.append(hint, manageBtn);
    body.appendChild(topRow);

    const activeForTab = state.extensions.filter(
      (e) =>
        e.enabled &&
        (state.sessionMode === 'shared' ||
          !e.targetSlots ||
          e.targetSlots === 'all' ||
          (Array.isArray(e.targetSlots) && e.targetSlots.includes(slotId)))
    );

    if (activeForTab.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'info-banner';
      empty.textContent =
        'No extensions enabled for this tab yet. Click "Manage Extensions" to Load Unpacked.';
      body.appendChild(empty);
      return;
    }

    for (const ext of activeForTab) {
      const card = document.createElement('div');
      card.className = 'list-card';
      const iconHtml = ext.iconDataUrl
        ? `<img class="ext-card-icon" src="${escapeHtml(ext.iconDataUrl)}" alt="" />`
        : '';
      card.innerHTML = `
        <div class="ext-card-header">
          ${iconHtml}
          <div class="list-card-meta">
            <div class="list-card-title">${escapeHtml(ext.name)} ${ext.version ? `v${escapeHtml(ext.version)}` : ''}</div>
            <div class="list-card-sub">${ext.error ? `Error: ${escapeHtml(ext.error)}` : 'Active in this tab'}</div>
          </div>
        </div>
      `;

      const runBtn = document.createElement('button');
      runBtn.className = 'primary-sm-btn';
      runBtn.textContent = ext.popupPath || ext.optionsPath ? 'Open Extension' : 'Active';
      runBtn.addEventListener('click', async () => {
        const res = await api.openExtensionPopup(slotId, ext.path);
        if (!res.ok && res.message) {
          showToast(res.message);
        } else {
          closeModal();
        }
      });

      card.appendChild(runBtn);
      body.appendChild(card);
    }
  });
}

function openExtensionDetailsModal(ext: AppConfigSnapshot['extensions'][number], contextSlotId: number): void {
  openModal(`${ext.name} — Details`, (body) => {
    const topRow = document.createElement('div');
    topRow.className = 'modal-row';
    topRow.style.justifyContent = 'space-between';

    const backBtn = document.createElement('button');
    backBtn.className = 'ghost-sm-btn';
    backBtn.textContent = '← Back to Extensions';
    backBtn.addEventListener('click', () => void openManageExtensionsModal(contextSlotId));

    const headerRight = document.createElement('div');
    headerRight.className = 'modal-row';

    const reloadBtn = document.createElement('button');
    reloadBtn.className = 'ghost-sm-btn';
    reloadBtn.textContent = '↻ Reload';
    reloadBtn.addEventListener('click', async () => {
      state.extensions = await api.reloadExtension(ext.path);
      syncToolbarExtensionActions();
      const updated = state.extensions.find((e) => e.path.toLowerCase() === ext.path.toLowerCase()) || ext;
      showToast(updated.error ? `Reload error: ${updated.error}` : `Reloaded ${updated.name}`);
      openExtensionDetailsModal(updated, contextSlotId);
    });

    headerRight.appendChild(reloadBtn);
    topRow.append(backBtn, headerRight);
    body.appendChild(topRow);

    const card = document.createElement('div');
    card.className = 'list-card';
    card.style.flexDirection = 'column';
    card.style.alignItems = 'stretch';

    const permsHtml =
      ext.permissions && ext.permissions.length > 0
        ? ext.permissions.map((p) => `<span class="ext-perm-pill">${escapeHtml(p)}</span>`).join('')
        : '<span class="list-card-sub">None</span>';
    const hostsHtml =
      ext.hostPermissions && ext.hostPermissions.length > 0
        ? ext.hostPermissions.map((h) => `<span class="ext-perm-pill">${escapeHtml(h)}</span>`).join('')
        : '<span class="list-card-sub">None</span>';

    card.innerHTML = `
      <div class="ext-card-header">
        ${ext.iconDataUrl ? `<img class="ext-card-icon" src="${escapeHtml(ext.iconDataUrl)}" alt="" />` : ''}
        <div class="list-card-meta">
          <div class="list-card-title">${escapeHtml(ext.name)} ${ext.version ? `v${escapeHtml(ext.version)}` : ''}</div>
          ${ext.description ? `<div class="list-card-sub">${escapeHtml(ext.description)}</div>` : ''}
        </div>
      </div>
      <div class="chrome-menu-sep"></div>
      <div class="list-card-sub"><strong>Extension ID:</strong> ${escapeHtml(ext.id || 'Not loaded')}</div>
      <div class="list-card-sub"><strong>Inspect / Background:</strong> ${ext.hasServiceWorker ? 'Service Worker (Manifest V3)' : 'Content / Page'}</div>
      <div class="list-card-sub"><strong>Source Folder:</strong> ${escapeHtml(ext.path)}</div>
      <div><div class="list-card-sub" style="margin-bottom:4px;"><strong>Permissions:</strong></div>${permsHtml}</div>
      <div><div class="list-card-sub" style="margin-bottom:4px;"><strong>Site Access (host_permissions):</strong></div>${hostsHtml}</div>
      ${ext.error ? `<div class="list-card-sub" style="color:var(--danger);"><strong>Error:</strong> ${escapeHtml(ext.error)}</div>` : ''}
    `;

    const actions = document.createElement('div');
    actions.className = 'modal-row';
    actions.style.justifyContent = 'flex-end';

    if (ext.popupPath) {
      const popupBtn = document.createElement('button');
      popupBtn.className = 'primary-sm-btn';
      popupBtn.textContent = 'Open Popup';
      popupBtn.addEventListener('click', async () => {
        const res = await api.openExtensionPopup(contextSlotId, ext.path, false);
        if (!res.ok && res.message) showToast(res.message);
      });
      actions.appendChild(popupBtn);
    }

    if (ext.optionsPath) {
      const optBtn = document.createElement('button');
      optBtn.className = 'ghost-sm-btn';
      optBtn.textContent = 'Extension Options';
      optBtn.addEventListener('click', async () => {
        const res = await api.openExtensionPopup(contextSlotId, ext.path, true);
        if (!res.ok && res.message) showToast(res.message);
      });
      actions.appendChild(optBtn);
    }

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'ghost-sm-btn';
    toggleBtn.textContent = ext.enabled ? 'Turn Off' : 'Turn On';
    toggleBtn.addEventListener('click', async () => {
      state.extensions = await api.toggleExtensionEnabled(ext.path, !ext.enabled);
      syncToolbarExtensionActions();
      const updated = state.extensions.find((e) => e.path.toLowerCase() === ext.path.toLowerCase()) || ext;
      openExtensionDetailsModal(updated, contextSlotId);
    });

    const removeBtn = document.createElement('button');
    removeBtn.className = 'danger-btn';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', async () => {
      state.extensions = await api.removeExtension(ext.path);
      extCountBadge.textContent = String(state.extensions.length);
      syncToolbarExtensionActions();
      showToast(`Removed ${ext.name}`);
      void openManageExtensionsModal(contextSlotId);
    });

    actions.append(toggleBtn, removeBtn);
    card.appendChild(actions);
    body.appendChild(card);
  });
}

async function openManageExtensionsModal(contextSlotId: number): Promise<void> {
  state.extensions = await api.listExtensions();
  extCountBadge.textContent = String(state.extensions.length);
  syncToolbarExtensionActions();

  openModal('Extensions (chrome://extensions)', (body) => {
    const devBar = document.createElement('div');
    devBar.className = 'ext-dev-bar';

    const modeHint = document.createElement('span');
    modeHint.className = 'list-card-sub';
    modeHint.innerHTML =
      state.sessionMode === 'shared'
        ? '<strong>Shared Login Session:</strong> Extensions &amp; all tabs share one login/cookie store.'
        : `<strong>Isolated Tabs:</strong> Load to All Tabs or Only Tab #${contextSlotId}.`;

    const devLabel = document.createElement('label');
    devLabel.className = 'ext-switch';
    const devCheckbox = document.createElement('input');
    devCheckbox.type = 'checkbox';
    devCheckbox.checked = state.developerMode !== false;
    devCheckbox.addEventListener('change', () => {
      state.developerMode = devCheckbox.checked;
      void api.setDeveloperMode(state.developerMode);
      void openManageExtensionsModal(contextSlotId);
    });
    const devSpan = document.createElement('span');
    devSpan.textContent = 'Developer mode';
    devLabel.append(devCheckbox, devSpan);

    devBar.append(modeHint, devLabel);
    body.appendChild(devBar);

    if (state.developerMode !== false) {
      const actionsRow = document.createElement('div');
      actionsRow.className = 'modal-row';

      const addAllBtn = document.createElement('button');
      addAllBtn.className = 'primary-sm-btn';
      addAllBtn.textContent =
        state.sessionMode === 'shared' ? '+ Load Unpacked (All Tabs)' : '+ Load Unpacked (All Tabs)';
      addAllBtn.addEventListener('click', async () => {
        try {
          const added = await api.pickAndAddExtension('all');
          if (added) {
            syncToolbarExtensionActions();
            showToast(added.error ? `Extension error: ${added.error}` : `Loaded ${added.name} across all tabs`);
            void openManageExtensionsModal(contextSlotId);
          }
        } catch (err) {
          showToast(err instanceof Error ? err.message : String(err));
        }
      });
      actionsRow.appendChild(addAllBtn);

      if (state.sessionMode === 'isolated') {
        const addOneBtn = document.createElement('button');
        addOneBtn.className = 'ghost-sm-btn';
        addOneBtn.textContent = `+ Load Unpacked (Only Tab #${contextSlotId})`;
        addOneBtn.addEventListener('click', async () => {
          try {
            const added = await api.pickAndAddExtension(contextSlotId);
            if (added) {
              syncToolbarExtensionActions();
              showToast(
                added.error
                  ? `Extension error: ${added.error}`
                  : `Loaded ${added.name} in Tab #${contextSlotId}`
              );
              void openManageExtensionsModal(contextSlotId);
            }
          } catch (err) {
            showToast(err instanceof Error ? err.message : String(err));
          }
        });
        actionsRow.appendChild(addOneBtn);
      }

      body.appendChild(actionsRow);
    } else {
      const offHint = document.createElement('div');
      offHint.className = 'info-banner';
      offHint.textContent = 'Turn on Developer mode above to Load Unpacked extensions.';
      body.appendChild(offHint);
    }

    if (state.extensions.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'list-card';
      empty.innerHTML = `<span class="list-card-sub">No unpacked extensions added yet.</span>`;
      body.appendChild(empty);
      return;
    }

    for (const ext of state.extensions) {
      const scopeText =
        state.sessionMode === 'shared' || !ext.targetSlots || ext.targetSlots === 'all'
          ? 'All Tabs'
          : `Tabs: ${ext.targetSlots.map((n) => `#${n}`).join(', ')}`;

      const card = document.createElement('div');
      card.className = 'list-card';
      card.innerHTML = `
        <div class="ext-card-header">
          ${ext.iconDataUrl ? `<img class="ext-card-icon" src="${escapeHtml(ext.iconDataUrl)}" alt="" />` : ''}
          <div class="list-card-meta">
            <div class="list-card-title">${escapeHtml(ext.name)} ${ext.version ? `v${escapeHtml(ext.version)}` : ''}</div>
            ${ext.description ? `<div class="list-card-sub">${escapeHtml(ext.description)}</div>` : ''}
            <div class="list-card-sub">${escapeHtml(ext.path)}</div>
            <div class="list-card-sub">Scope: <strong>${escapeHtml(scopeText)}</strong> • ${
              ext.error
                ? `<span style="color:var(--danger);">${escapeHtml(ext.error)}</span>`
                : `<span style="color:var(--success);">${ext.enabled ? `Active (${ext.loadedSlots} tab${ext.loadedSlots === 1 ? '' : 's'})` : 'Off'}</span>`
            }</div>
          </div>
        </div>
      `;

      const btns = document.createElement('div');
      btns.className = 'modal-row';

      if (ext.popupPath || ext.optionsPath) {
        const openBtn = document.createElement('button');
        openBtn.className = 'primary-sm-btn';
        openBtn.textContent = state.sessionMode === 'shared' ? 'Open' : `Open (Tab #${contextSlotId})`;
        openBtn.addEventListener('click', async () => {
          const res = await api.openExtensionPopup(contextSlotId, ext.path);
          if (!res.ok && res.message) showToast(res.message);
        });
        btns.appendChild(openBtn);
      }

      const detailsBtn = document.createElement('button');
      detailsBtn.className = 'ghost-sm-btn';
      detailsBtn.textContent = 'Details';
      detailsBtn.addEventListener('click', () => openExtensionDetailsModal(ext, contextSlotId));

      const reloadBtn = document.createElement('button');
      reloadBtn.className = 'ghost-sm-btn';
      reloadBtn.textContent = '↻ Reload';
      reloadBtn.title = 'Reload unpacked extension from disk';
      reloadBtn.addEventListener('click', async () => {
        state.extensions = await api.reloadExtension(ext.path);
        syncToolbarExtensionActions();
        const reloaded = state.extensions.find((e) => e.path.toLowerCase() === ext.path.toLowerCase());
        showToast(reloaded?.error ? `Reload error: ${reloaded.error}` : `Reloaded ${ext.name}`);
        void openManageExtensionsModal(contextSlotId);
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'ghost-sm-btn';
      toggleBtn.textContent = ext.enabled ? 'Turn Off' : 'Turn On';
      toggleBtn.addEventListener('click', async () => {
        state.extensions = await api.toggleExtensionEnabled(ext.path, !ext.enabled);
        syncToolbarExtensionActions();
        void openManageExtensionsModal(contextSlotId);
      });

      const removeBtn = document.createElement('button');
      removeBtn.className = 'danger-btn';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', async () => {
        state.extensions = await api.removeExtension(ext.path);
        extCountBadge.textContent = String(state.extensions.length);
        syncToolbarExtensionActions();
        showToast(`Removed ${ext.name}`);
        void openManageExtensionsModal(contextSlotId);
      });

      btns.append(detailsBtn, reloadBtn, toggleBtn, removeBtn);
      card.appendChild(btns);
      body.appendChild(card);
    }
  });
}

async function openSlotHistoryModal(slotId: number): Promise<void> {
  const entries: HistoryEntry[] = await api.getSlotHistory(slotId);
  openModal(`Tab #${slotId} History (${entries.length})`, (body) => {
    const topBar = document.createElement('div');
    topBar.className = 'modal-row';
    topBar.style.justifyContent = 'space-between';
    topBar.innerHTML = `<span class="list-card-sub">Isolated session: <strong>persist:slot-${slotId}</strong></span>`;

    const clearAllBtn = document.createElement('button');
    clearAllBtn.className = 'danger-btn';
    clearAllBtn.textContent = 'Clear Tab Data & History';
    clearAllBtn.addEventListener('click', async () => {
      await api.clearSlotData(slotId);
      showToast(`Cleared cookies, cache & history for Tab #${slotId}`);
      closeModal();
    });
    topBar.appendChild(clearAllBtn);
    body.appendChild(topBar);

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'info-banner';
      empty.textContent = 'No history in this tab yet.';
      body.appendChild(empty);
      return;
    }

    for (const entry of entries) {
      const card = document.createElement('div');
      card.className = 'list-card';
      card.innerHTML = `
        <div class="list-card-meta">
          <div class="list-card-title">${escapeHtml(entry.title || entry.url)}</div>
          <div class="list-card-sub">${escapeHtml(entry.url)} • ${escapeHtml(new Date(entry.timestamp).toLocaleString())}</div>
        </div>
      `;
      const goBtn = document.createElement('button');
      goBtn.className = 'primary-sm-btn';
      goBtn.textContent = 'Open';
      goBtn.addEventListener('click', () => {
        void api.navigateSlot(slotId, entry.url);
        closeModal();
      });
      card.appendChild(goBtn);
      body.appendChild(card);
    }
  });
}

async function openSlotDownloadsModal(slotId: number): Promise<void> {
  const downloads: DownloadEntry[] = await api.getSlotDownloads(slotId);
  openModal(`Tab #${slotId} Downloads (${downloads.length})`, (body) => {
    const topBar = document.createElement('div');
    topBar.className = 'modal-row';
    topBar.style.justifyContent = 'space-between';
    topBar.innerHTML = `<span class="list-card-sub">Downloads tracked separately for <strong>Tab #${slotId}</strong></span>`;

    const clearBtn = document.createElement('button');
    clearBtn.className = 'ghost-sm-btn';
    clearBtn.textContent = 'Clear List';
    clearBtn.addEventListener('click', async () => {
      await api.clearSlotDownloads(slotId);
      void openSlotDownloadsModal(slotId);
    });
    topBar.appendChild(clearBtn);
    body.appendChild(topBar);

    if (downloads.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'info-banner';
      empty.textContent = 'No files downloaded in this tab yet.';
      body.appendChild(empty);
      return;
    }

    for (const item of downloads) {
      const card = document.createElement('div');
      card.className = 'list-card';
      const progress =
        item.state === 'completed'
          ? `Completed (${formatBytes(item.totalBytes || item.receivedBytes)})`
          : `${item.state} (${formatBytes(item.receivedBytes)})`;
      card.innerHTML = `
        <div class="list-card-meta">
          <div class="list-card-title">${escapeHtml(item.filename)}</div>
          <div class="list-card-sub">${escapeHtml(progress)} • ${escapeHtml(new Date(item.timestamp).toLocaleString())}</div>
        </div>
      `;
      if (item.savePath && item.state === 'completed') {
        const showBtn = document.createElement('button');
        showBtn.className = 'primary-sm-btn';
        showBtn.textContent = 'Show in Folder';
        showBtn.addEventListener('click', () => void api.showDownloadInFolder(item.savePath));
        card.appendChild(showBtn);
      }
      body.appendChild(card);
    }
  });
}

function openCustomGridModal(): void {
  openModal('Custom Tab Grid (Max 15 Tabs)', (body) => {
    const form = document.createElement('form');
    form.className = 'modal-body';
    form.style.padding = '0';
    form.innerHTML = `
      <div class="info-banner">
        Maximum simultaneous tabs is capped at <strong>15</strong> so network and automated extensions stay smooth without lag.
      </div>
      <div class="modal-row">
        <div class="modal-field">
          <label>Columns (1-15)</label>
          <input id="cg-cols-custom" class="modal-input" type="number" min="1" max="15" value="${state.cols}" />
        </div>
        <div class="modal-field">
          <label>Rows (1-15)</label>
          <input id="cg-rows-custom" class="modal-input" type="number" min="1" max="15" value="${state.rows}" />
        </div>
      </div>
      <div class="modal-row" style="justify-content:flex-end;">
        <button type="submit" class="primary-sm-btn">Apply Grid</button>
      </div>
    `;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const c = Number((form.querySelector('#cg-cols-custom') as HTMLInputElement).value);
      const r = Number((form.querySelector('#cg-rows-custom') as HTMLInputElement).value);
      if (c * r > state.maxSlots || c < 1 || r < 1) {
        showToast(`Total tabs (Columns × Rows) must be between 1 and ${state.maxSlots}`);
        return;
      }
      await applyGridDimensions(c, r);
      closeModal();
    });
    body.appendChild(form);
  });
}

function openSlotProxyModal(slotId: number): void {
  const current = state.slots[slotId]?.proxy || {
    enabled: false,
    protocol: 'http' as ProxyProtocol,
    host: '',
    port: 8080,
    username: '',
    password: '',
    bypassRules: 'localhost,127.0.0.1'
  };

  openModal(`Tab #${slotId} Proxy Settings`, (body) => {
    const form = document.createElement('form');
    form.className = 'modal-body';
    form.style.padding = '0';

    form.innerHTML = `
      <div class="info-banner">
        Proxy applies <strong>only</strong> to <code>persist:slot-${slotId}</code>. Other tabs remain isolated.
      </div>
      <label class="modal-row" style="cursor:pointer;">
        <input type="checkbox" id="proxy-enabled" ${current.enabled ? 'checked' : ''} />
        <strong>Enable proxy for Tab #${slotId}</strong>
      </label>
      <div class="modal-row">
        <div class="modal-field" style="max-width:130px;">
          <label>Protocol</label>
          <select id="proxy-protocol" class="modal-select">
            <option value="http" ${current.protocol === 'http' ? 'selected' : ''}>HTTP</option>
            <option value="https" ${current.protocol === 'https' ? 'selected' : ''}>HTTPS</option>
            <option value="socks5" ${current.protocol === 'socks5' ? 'selected' : ''}>SOCKS5</option>
          </select>
        </div>
        <div class="modal-field">
          <label>Host / IP</label>
          <input id="proxy-host" class="modal-input" type="text" placeholder="127.0.0.1" value="${escapeHtml(current.host || '')}" />
        </div>
        <div class="modal-field" style="max-width:110px;">
          <label>Port</label>
          <input id="proxy-port" class="modal-input" type="number" min="1" max="65535" value="${current.port || 8080}" />
        </div>
      </div>
      <div class="modal-row">
        <div class="modal-field">
          <label>Username (optional)</label>
          <input id="proxy-user" class="modal-input" type="text" value="${escapeHtml(current.username || '')}" />
        </div>
        <div class="modal-field">
          <label>Password (optional)</label>
          <input id="proxy-pass" class="modal-input" type="password" value="${escapeHtml(current.password || '')}" />
        </div>
      </div>
      <div class="modal-row" style="justify-content:flex-end;">
        <button type="button" id="proxy-disable-btn" class="ghost-sm-btn">Reset to Direct</button>
        <button type="submit" class="primary-sm-btn">Save & Apply</button>
      </div>
    `;

    form.querySelector('#proxy-disable-btn')?.addEventListener('click', async () => {
      await api.setSlotProxy(slotId, {
        enabled: false,
        protocol: 'http',
        host: '',
        port: 8080,
        username: '',
        password: '',
        bypassRules: 'localhost,127.0.0.1'
      });
      showToast(`Tab #${slotId} set to Direct`);
      closeModal();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const enabled = (form.querySelector('#proxy-enabled') as HTMLInputElement).checked;
      const protocol = (form.querySelector('#proxy-protocol') as HTMLSelectElement).value as ProxyProtocol;
      const host = (form.querySelector('#proxy-host') as HTMLInputElement).value.trim();
      const port = Number((form.querySelector('#proxy-port') as HTMLInputElement).value);
      const username = (form.querySelector('#proxy-user') as HTMLInputElement).value;
      const password = (form.querySelector('#proxy-pass') as HTMLInputElement).value;

      if (enabled && (!host || !port)) {
        showToast('Enter both proxy host and port');
        return;
      }

      await api.setSlotProxy(slotId, {
        enabled,
        protocol,
        host,
        port: port || 8080,
        username,
        password,
        bypassRules: 'localhost,127.0.0.1'
      });
      showToast(enabled ? `Proxy applied to Tab #${slotId}` : `Proxy disabled for Tab #${slotId}`);
      closeModal();
    });

    body.appendChild(form);
  });
}

function openWorkspacesModal(): void {
  openModal('Operators (1-5) & Workspaces', (body) => {
    const activeOp = state.operators.find((o) => o.id === state.activeOperatorId);

    const opRow = document.createElement('div');
    opRow.className = 'modal-row';
    const opSelect = document.createElement('select');
    opSelect.className = 'modal-select';
    for (const op of state.operators) {
      const opt = document.createElement('option');
      opt.value = op.id;
      opt.textContent = op.name;
      if (op.id === state.activeOperatorId) opt.selected = true;
      opSelect.appendChild(opt);
    }
    opSelect.addEventListener('change', async () => {
      state = await api.switchOperator(opSelect.value);
      openWorkspacesModal();
    });

    const renameInput = document.createElement('input');
    renameInput.className = 'modal-input';
    renameInput.value = activeOp?.name || '';
    renameInput.placeholder = 'Operator name...';

    const renameBtn = document.createElement('button');
    renameBtn.className = 'ghost-sm-btn';
    renameBtn.textContent = 'Rename';
    renameBtn.addEventListener('click', async () => {
      if (!activeOp) return;
      state.operators = await api.renameOperator(activeOp.id, renameInput.value);
      showToast('Operator renamed');
      openWorkspacesModal();
    });

    opRow.append(opSelect, renameInput, renameBtn);
    body.appendChild(opRow);

    const saveForm = document.createElement('form');
    saveForm.className = 'modal-row';
    const presetNameInput = document.createElement('input');
    presetNameInput.className = 'modal-input';
    presetNameInput.style.flex = '1';
    presetNameInput.placeholder = `Save current ${state.cols * state.rows}-tab setup...`;

    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'primary-sm-btn';
    saveBtn.textContent = 'Save Workspace';
    saveForm.append(presetNameInput, saveBtn);
    saveForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      state.presets = await api.saveWorkspacePreset(presetNameInput.value);
      showToast('Workspace saved');
      openWorkspacesModal();
    });
    body.appendChild(saveForm);

    for (const preset of state.presets) {
      const opName = state.operators.find((o) => o.id === preset.operatorId)?.name || preset.operatorId;
      const card = document.createElement('div');
      card.className = 'list-card';
      card.innerHTML = `
        <div class="list-card-meta">
          <div class="list-card-title">${escapeHtml(preset.name)}</div>
          <div class="list-card-sub">${escapeHtml(opName)} • ${preset.cols * preset.rows} tabs (${preset.cols}×${preset.rows})</div>
        </div>
      `;

      const btns = document.createElement('div');
      btns.className = 'modal-row';

      const loadBtn = document.createElement('button');
      loadBtn.className = 'primary-sm-btn';
      loadBtn.textContent = 'Load';
      loadBtn.addEventListener('click', async () => {
        state = await api.loadWorkspacePreset(preset.id);
        updateGlobalHeaderUI();
        rebuildGrid();
        showToast(`Loaded "${preset.name}"`);
        closeModal();
      });

      const delBtn = document.createElement('button');
      delBtn.className = 'danger-btn';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        state.presets = await api.deleteWorkspacePreset(preset.id);
        openWorkspacesModal();
      });

      btns.append(loadBtn, delBtn);
      card.appendChild(btns);
      body.appendChild(card);
    }
  });
}

function openChromeModeModal(): void {
  openModal('Real Chrome Multi-Profile Launcher', (body) => {
    const form = document.createElement('form');
    form.className = 'modal-body';
    form.style.padding = '0';

    form.innerHTML = `
      <div class="info-banner">
        Launches separate real <code>chrome.exe</code> windows with isolated <code>--user-data-dir</code> profiles and tiles them on your screen.
      </div>
      <div class="modal-row">
        <div class="modal-field" style="max-width:110px;">
          <label>Columns</label>
          <input id="cg-cols" class="modal-input" type="number" min="1" max="15" value="${state.cols}" />
        </div>
        <div class="modal-field" style="max-width:110px;">
          <label>Rows</label>
          <input id="cg-rows" class="modal-input" type="number" min="1" max="15" value="${state.rows}" />
        </div>
        <div class="modal-field">
          <label>Default URL</label>
          <input id="cg-url" class="modal-input" type="text" value="https://qxbroker.com" />
        </div>
      </div>
      <label class="modal-row" style="cursor:pointer;">
        <input type="checkbox" id="cg-use-current" checked />
        <span>Use each tab's current PRIME X CYBERCORE™ URL</span>
      </label>
      <div class="modal-row" style="justify-content:flex-end;">
        <button type="submit" class="primary-sm-btn">Launch Chrome Grid</button>
      </div>
    `;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cols = Number((form.querySelector('#cg-cols') as HTMLInputElement).value) || state.cols;
      const rows = Number((form.querySelector('#cg-rows') as HTMLInputElement).value) || state.rows;
      const baseUrl =
        (form.querySelector('#cg-url') as HTMLInputElement).value.trim() || 'https://www.google.com';
      const useCurrent = (form.querySelector('#cg-use-current') as HTMLInputElement).checked;

      const slotUrls: Record<number, string> = {};
      if (useCurrent) {
        const total = Math.min(15, cols * rows);
        for (let i = 1; i <= total; i++) {
          if (state.slots[i]?.url) {
            slotUrls[i] = state.slots[i].url;
          }
        }
      }

      const res = await api.launchExternalChromeGrid({
        cols,
        rows,
        baseUrl,
        slotUrls: useCurrent ? slotUrls : undefined
      });
      showToast(res.message);
      if (res.ok) closeModal();
    });

    body.appendChild(form);
  });
}

function renderUpdateStatus(status: UpdateStatusPayload): void {
  latestUpdateStatus = status;
  menuUpdateDot.classList.toggle('hidden', status.state !== 'downloaded');
}

function bindEvents(): void {
  winMinBtn.addEventListener('click', () => void api.minimizeWindow());
  winMaxBtn.addEventListener('click', async () => {
    state.isMaximized = await api.toggleMaximizeWindow();
    updateGlobalHeaderUI();
    scheduleBoundsSync();
  });
  winCloseBtn.addEventListener('click', () => void api.closeWindow());

  vaultQuickBtn.addEventListener('click', () => void api.navigateSlot(state.selectedSlotId, 'cybercore://settings#privacy'));
  gridExitPill.addEventListener('click', () => void applyGridDimensions(1, 1));
  accountQuickBtn.addEventListener('click', () => openPopupAt(accountQuickBtn, 'account'));

  newTabBtn.addEventListener('click', async () => {
    const beforeLen = state.openTabIds.length;
    state = await api.createTab('cybercore://newtab');
    if (state.openTabIds.length === beforeLen && state.openTabIds.length >= state.maxSlots) {
      showToast(`Maximum ${state.maxSlots} open tabs reached`);
    }
    updateGlobalHeaderUI();
    rebuildGrid();
  });

  askGeminiBtn.addEventListener('click', () => {
    if (geminiPanelOpen && currentSidePanelMode === 'gemini') {
      toggleGeminiPanel(false);
    } else {
      toggleGeminiPanel(true, 'gemini');
    }
  });

  geminiReloadBtn.addEventListener('click', () => void api.reloadGeminiPanel());
  geminiExpandBtn.addEventListener('click', () => {
    toggleGeminiPanel(false);
    const targetUrl = currentSidePanelMode === 'customize' ? 'cybercore://settings' : 'https://gemini.google.com';
    void api.navigateSlot(state.selectedSlotId, targetUrl);
  });
  geminiCloseBtn.addEventListener('click', () => toggleGeminiPanel(false));

  globalBackBtn.addEventListener('click', () => void api.goBack(state.selectedSlotId));
  globalForwardBtn.addEventListener('click', () => void api.goForward(state.selectedSlotId));
  globalReloadBtn.addEventListener('click', () => void api.reloadSlot(state.selectedSlotId));
  globalHomeBtn.addEventListener('click', () => void api.navigateSlot(state.selectedSlotId, 'cybercore://newtab'));

  searchEngineBadge.addEventListener('click', () => void api.navigateSlot(state.selectedSlotId, 'cybercore://settings'));
  bookmarkStarBtn.addEventListener('click', async () => {
    const slot = state.slots[state.selectedSlotId];
    const url = slot?.url || 'https://www.google.com';
    const existing = state.bookmarks.find((b) => b.url === url);
    if (existing) {
      state.bookmarks = await api.removeBookmark(existing.id);
      showToast('Removed bookmark');
    } else {
      state.bookmarks = await api.addBookmark(slot?.title || url, url);
      showToast('Bookmarked!');
    }
    renderBookmarksBar();
    updateBookmarkStar();
    scheduleBoundsSync();
  });

  findInput.addEventListener('input', () => {
    void api.findInSlot(state.selectedSlotId, findInput.value, true, false);
  });
  findInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void api.findInSlot(state.selectedSlotId, findInput.value, !e.shiftKey, true);
    } else if (e.key === 'Escape') {
      closeFindBar();
    }
  });
  findNextBtn.addEventListener('click', () => void api.findInSlot(state.selectedSlotId, findInput.value, true, true));
  findPrevBtn.addEventListener('click', () => void api.findInSlot(state.selectedSlotId, findInput.value, false, true));
  findCloseBtn.addEventListener('click', closeFindBar);

  lockForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await api.unlockVault(lockPinInput.value);
    if (res.ok) {
      state.isLocked = false;
      lockScreen.classList.add('hidden');
      lockError.textContent = '';
      lockPinInput.value = '';
    } else {
      lockError.textContent = 'Incorrect PIN. Please try again.';
      lockPinInput.select();
    }
  });

  let omniboxTimer: number | null = null;
  globalUrlInput.addEventListener('input', () => {
    if (omniboxTimer !== null) window.clearTimeout(omniboxTimer);
    omniboxTimer = window.setTimeout(() => {
      const rect = globalUrlForm.getBoundingClientRect();
      void api.suggestOmnibox(globalUrlInput.value, {
        left: rect.left,
        bottom: rect.bottom,
        width: rect.width
      });
    }, 120);
  });

  globalUrlInput.addEventListener('blur', () => {
    setTimeout(() => void api.closeOmniboxSuggestions(), 150);
  });

  globalUrlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    void api.closeOmniboxSuggestions();
    void api.navigateSlot(state.selectedSlotId, globalUrlInput.value);
    globalUrlInput.blur();
  });

  googleAppsBtn.addEventListener('click', () => openPopupAt(googleAppsBtn, 'apps'));
  extensionsBtn.addEventListener('click', () => openPopupAt(extensionsBtn, 'extensions'));
  globalMenuBtn.addEventListener('click', () => openPopupAt(globalMenuBtn, 'menu'));
  exitZoomBtn.addEventListener('click', () => void toggleZoom(null));

  modalCloseBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      closeModal();
    }
  });

  window.addEventListener('keydown', (e) => {
    // Nothing behind the privacy lock may be reachable from the keyboard
    if (!lockScreen.classList.contains('hidden')) return;
    if (handleV25Keys(e)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.key === 'Escape') {
      if (!findBar.classList.contains('hidden')) {
        closeFindBar();
      } else if (modalOpen) {
        closeModal();
      } else if (state?.zoomedSlotId !== null) {
        void toggleZoom(null);
      }
    } else if (ctrl && e.shiftKey && key === 'b') {
      e.preventDefault();
      state.showBookmarksBar = !state.showBookmarksBar;
      void api.setShowBookmarksBar(state.showBookmarksBar);
      renderBookmarksBar();
      scheduleBoundsSync();
    } else if (ctrl && e.shiftKey && key === 'h') {
      e.preventDefault();
      const cur = state.slots[state.selectedSlotId];
      void api.setSlotHidden(state.selectedSlotId, !cur?.isHidden);
    } else if ((ctrl && e.shiftKey && key === 'l') || (e.altKey && key === 'x')) {
      e.preventDefault();
      if (state.hasPin) {
        void lockBrowserNow();
      } else {
        void openSecretVaultModal('pin');
      }
    } else if (ctrl && !e.shiftKey && !e.altKey && key === 'n') {
      e.preventDefault();
      void api.openNewWindow();
    } else if (ctrl && e.shiftKey && key === 'n') {
      e.preventDefault();
      void api.openIncognitoWindow();
    } else if (ctrl && !e.shiftKey && key === 't' && state.cols === 1 && state.rows === 1) {
      e.preventDefault();
      newTabBtn.click();
    } else if (ctrl && key === 'w' && state.cols === 1 && state.rows === 1) {
      e.preventDefault();
      void closeTabAndRemember(state.selectedSlotId);
    } else if (ctrl && key === 'tab' && state.cols === 1 && state.rows === 1) {
      e.preventDefault();
      const ids = getVisibleSlotIds();
      if (ids.length > 1) {
        const curIdx = ids.indexOf(state.selectedSlotId);
        const step = e.shiftKey ? -1 : 1;
        const nextIdx = (curIdx + step + ids.length) % ids.length;
        selectSlot(ids[nextIdx]);
        void api.focusSlotView(ids[nextIdx]);
      }
    } else if (ctrl && e.shiftKey && key === 't' && state.cols === 1 && state.rows === 1) {
      e.preventDefault();
      const url = closedTabUrls.pop();
      if (url) void openUrlInNewTab(url);
      else showToast('No recently closed tab');
    } else if (ctrl && !e.shiftKey && !e.altKey && /^[1-9]$/.test(key)) {
      e.preventDefault();
      const ids = getVisibleSlotIds();
      const target = key === '9' ? ids[ids.length - 1] : ids[Number(key) - 1];
      if (target) {
        selectSlot(target);
        void api.focusSlotView(target);
      }
    } else if (ctrl && !e.altKey && /^[-=+0]$/.test(key)) {
      e.preventDefault();
      const cur = state.slots[state.selectedSlotId]?.zoomFactor || 1;
      const next = key === '0' ? 1 : cur + (key === '-' ? -0.1 : 0.1);
      void api.setSlotZoom(state.selectedSlotId, next).then((z) => showToast(`Zoom ${Math.round(z * 100)}%`));
    } else if (e.key === 'F5' || (ctrl && !e.altKey && key === 'r')) {
      e.preventDefault();
      void api.reloadSlot(state.selectedSlotId);
    } else if (e.altKey && !ctrl && e.key === 'ArrowLeft') {
      e.preventDefault();
      void api.goBack(state.selectedSlotId);
    } else if (e.altKey && !ctrl && e.key === 'ArrowRight') {
      e.preventDefault();
      void api.goForward(state.selectedSlotId);
    } else if (ctrl && key === 'l') {
      e.preventDefault();
      globalUrlInput.focus();
      globalUrlInput.select();
    } else if (ctrl && key === 'f') {
      e.preventDefault();
      openFindBar();
    } else if (ctrl && key === 'h') {
      e.preventDefault();
      void openSlotHistoryModal(state.selectedSlotId);
    } else if (ctrl && key === 'j') {
      e.preventDefault();
      void openSlotDownloadsModal(state.selectedSlotId);
    } else if (ctrl && key === 'd') {
      e.preventDefault();
      bookmarkStarBtn.click();
    } else if (ctrl && key === 'p') {
      e.preventDefault();
      void api.printSlot(state.selectedSlotId);
    } else if (e.key === 'F12') {
      e.preventDefault();
      void api.toggleSlotDevTools(state.selectedSlotId);
    }
  });

  const resizeObserver = new ResizeObserver(() => scheduleBoundsSync());
  resizeObserver.observe(gridViewport);
  resizeObserver.observe(gridContainer);
  gridViewport.addEventListener('scroll', () => scheduleBoundsSync());
  window.addEventListener('resize', () => scheduleBoundsSync());

  document.querySelectorAll('.gemini-mark').forEach((el) => (el.innerHTML = geminiSpark(16)));
  const setIdle = () => document.documentElement.classList.toggle('px-idle', document.hidden);
  document.addEventListener('visibilitychange', setIdle);
  void refreshSiteIcons();

  let lastFavicons = '';
  api.onSlotUpdated((slotState) => {
    if (slotState.favicon) {
      const key = `${siteHost(slotState.url)} ${slotState.favicon}`;
      const host = siteHost(slotState.url);
      if (key !== lastFavicons && !siteIcons[host] && state.bookmarks.some((b) => siteHost(b.url) === host)) {
        lastFavicons = key;
        void refreshSiteIcons();
      }
    }
    state.slots[slotState.slotId] = slotState;
    updatePaneDomFromState(slotState.slotId, slotState);
    scheduleTabStrip();
    if (slotState.slotId === state.selectedSlotId) {
      if (document.activeElement !== globalUrlInput) {
        globalUrlInput.value = formatOmniboxUrl(slotState.url);
      }
      globalBackBtn.disabled = !slotState.canGoBack;
      globalForwardBtn.disabled = !slotState.canGoForward;
      globalReloadBtn.innerHTML = slotState.isLoading ? uiIcon('close', 14) : uiIcon('refresh', 14);
      chromeLoadBar.classList.toggle('hidden', !slotState.isLoading);
      updateBookmarkStar();
      syncToolbarExtensionActions();
    }
  });

  api.onShortcutsUpdated((shortcuts) => {
    state.newTabShortcuts = shortcuts;
  });

  api.onOpenCustomize(() => {
    toggleGeminiPanel(true, 'customize');
  });

  api.onOpenGeminiPanel(() => {
    toggleGeminiPanel(true, 'gemini');
  });

  api.onOpenSidePanel(({ mode }) => {
    toggleGeminiPanel(true, mode);
  });

  api.onConfigRefresh(async () => {
    state = await api.getSnapshot();
    applyTheme(state.theme, state.accentColor);
    renderBookmarksBar();
    updateGlobalHeaderUI();
  });

  api.onSyncBounds(() => {
    scheduleBoundsSync();
  });

  api.onSnapshotRefresh(async () => {
    state = await api.getSnapshot();
    updateGlobalHeaderUI();
    rebuildGrid();
  });

  api.onOpenModalKind((kind) => {
    if (kind === 'vault') void openSecretVaultModal('files');
    else if (kind === 'history') void openSlotHistoryModal(state.selectedSlotId);
    else if (kind === 'downloads') void openSlotDownloadsModal(state.selectedSlotId);
    else if (kind === 'bookmarks') openBookmarksModal();
    else if (kind === 'extensions') void api.navigateSlot(state.selectedSlotId, 'cybercore://extensions');
    else if (kind === 'customize') toggleGeminiPanel(true, 'customize');
    else if (kind === 'customGrid') openCustomGridModal();
    else if (kind === 'chromeGrid') openChromeModeModal();
    else if (kind === 'proxy') openSlotProxyModal(state.selectedSlotId);
    else if (kind === 'workspaces') openWorkspacesModal();
    else if (kind === 'settings') void api.navigateSlot(state.selectedSlotId, 'cybercore://settings');
  });

  api.onTriggerAction((action) => {
    if (action === 'find') openFindBar();
  });

  api.onSlotSelected((slotId) => {
    selectSlot(slotId, false);
  });

  api.onFoundInPage((payload) => {
    if (payload.slotId === state.selectedSlotId) {
      findCount.textContent = `${payload.activeMatchOrdinal}/${payload.matches}`;
    }
  });

  api.onDownloadUpdated((entry) => {
    if (entry.state === 'completed') {
      showToast(`Tab #${entry.slotId}: Downloaded ${entry.filename}`);
    }
  });

  api.onWindowMaximizedChanged((isMaximized) => {
    state.isMaximized = isMaximized;
    updateGlobalHeaderUI();
    scheduleBoundsSync();
  });

  api.onUpdateStatus((status) => {
    const prevState = latestUpdateStatus.state;
    renderUpdateStatus(status);
    if (status.state === 'downloaded' && prevState !== 'downloaded') {
      showToast(`Update v${status.availableVersion || ''} ready in Menu (⋮) → Settings & About`);
    }
  });
}


// ============================================================================
// PRIME X CYBERCORE™ v2.5.0 — feature layer
// Command Palette (Ctrl+K), Stealth App Dock (Ctrl+Shift+A),
// hidden Cyber Labs (Ctrl+Alt+Shift+L or cybercore://labs), custom wallpaper,
// Ultra-Smooth render profile & Glass (vibrancy) UI.
// ============================================================================

interface StealthApp {
  id: string;
  name: string;
  url: string;
  hidden: boolean;
}

interface LabsSettings {
  ultraSmooth: boolean;
  glassUi: boolean;
  reduceMotion: boolean;
  compactUi: boolean;
  wallpaper: string;
  wallpaperDim: number;
  wallpaperBlur: number;
  dockRequiresPin: boolean;
  focusMode: boolean;
}

const LABS_KEY = 'pxcc.labs.v25';
const DOCK_KEY = 'pxcc.stealthDock.v25';
const LABS_DEFAULTS: LabsSettings = {
  ultraSmooth: true,
  glassUi: true,
  reduceMotion: false,
  compactUi: false,
  wallpaper: '',
  wallpaperDim: 55,
  wallpaperBlur: 0,
  dockRequiresPin: true,
  focusMode: false
};

function loadLabs(): LabsSettings {
  try {
    return { ...LABS_DEFAULTS, ...(JSON.parse(localStorage.getItem(LABS_KEY) || '{}') as Partial<LabsSettings>) };
  } catch {
    return { ...LABS_DEFAULTS };
  }
}

function saveLabs(next: LabsSettings): void {
  try {
    localStorage.setItem(LABS_KEY, JSON.stringify(next));
  } catch {
    showToast('Could not save these settings: storage is full.');
  }
  applyLabs(next);
}

function applyLabs(l: LabsSettings = loadLabs()): void {
  const root = document.documentElement;
  root.classList.toggle('px-ultra-smooth', l.ultraSmooth);
  root.classList.toggle('px-glass', l.glassUi);
  root.classList.toggle('px-reduce-motion', l.reduceMotion);
  root.classList.toggle('px-compact', l.compactUi);
  root.classList.toggle('px-focus', l.focusMode);
  root.classList.toggle('px-has-wallpaper', Boolean(l.wallpaper));
  root.style.setProperty('--px-wallpaper', l.wallpaper ? `url("${l.wallpaper}")` : 'none');
  root.style.setProperty('--px-wallpaper-dim', String(Math.max(0, Math.min(90, l.wallpaperDim)) / 100));
  root.style.setProperty('--px-wallpaper-blur', `${Math.max(0, Math.min(30, l.wallpaperBlur))}px`);
  scheduleBoundsSync();
}

function loadDock(): StealthApp[] {
  try {
    const arr = JSON.parse(localStorage.getItem(DOCK_KEY) || '[]');
    return Array.isArray(arr) ? (arr as StealthApp[]) : [];
  } catch {
    return [];
  }
}

function saveDock(apps: StealthApp[]): void {
  localStorage.setItem(DOCK_KEY, JSON.stringify(apps));
}

function normalizeAppUrl(raw: string): string {
  const t = raw.trim();
  if (!t) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return t;
  return `https://${t}`;
}

async function openUrlInNewTab(url: string): Promise<void> {
  try {
    const before = state.openTabIds.length;
    if (state.cols === 1 && state.rows === 1 && before < state.maxSlots) {
      state = await api.createTab(url);
      updateGlobalHeaderUI();
      rebuildGrid();
      return;
    }
  } catch {
    // fall through to current tab
  }
  await navigateByGlobalMode(url);
}

// ---------------- Command Palette ----------------

interface PaletteItem {
  label: string;
  hint: string;
  group: string;
  run: () => void | Promise<void>;
}

function buildPaletteItems(): PaletteItem[] {
  const items: PaletteItem[] = [];
  const act = (group: string, label: string, hint: string, run: () => void | Promise<void>) =>
    items.push({ group, label, hint, run });

  for (const id of state.openTabIds) {
    const s = state.slots[id];
    if (!s) continue;
    act('Tabs', s.title || s.url || `Tab #${id}`, s.url || '', () => selectSlot(id));
  }
  act('Actions', 'New Tab', 'Ctrl+T', () => newTabBtn.click());
  act('Actions', 'New Window', 'Ctrl+N', () => void api.openNewWindow());
  act('Actions', 'Performance and Task Manager', '', () => openTaskManager());
  act('Actions', 'New Incognito Window', 'Ctrl+Shift+N', () => void api.openIncognitoWindow());
  act('Actions', 'Find in Page', 'Ctrl+F', () => openFindBar());
  act('Actions', 'History', 'Ctrl+H', () => void openSlotHistoryModal(state.selectedSlotId));
  act('Actions', 'Downloads', 'Ctrl+J', () => void openSlotDownloadsModal(state.selectedSlotId));
  act('Actions', 'Bookmarks Manager', '', () => openBookmarksModal());
  act('Actions', 'Toggle Bookmarks Bar', 'Ctrl+Shift+B', () => {
    state.showBookmarksBar = !state.showBookmarksBar;
    void api.setShowBookmarksBar(state.showBookmarksBar);
    renderBookmarksBar();
    scheduleBoundsSync();
  });
  act('Actions', 'Stealth App Dock', 'Ctrl+Shift+A', () => void openStealthDock());
  act('Actions', 'Cyber Labs (hidden settings)', 'Ctrl+Alt+Shift+L', () => openCyberLabs());
  act('Actions', 'Secret Vault & GitHub Sync', 'Ctrl+Shift+L', () => void openSecretVaultModal('files'));
  act('Actions', 'Lock Browser Now', '', () => {
    if (state.hasPin) void lockBrowserNow();
    else void openSecretVaultModal('pin');
  });
  act('Actions', 'Capture Screenshot', '', () => void api.captureSlotScreenshot(state.selectedSlotId));
  act('Actions', 'Print', 'Ctrl+P', () => void api.printSlot(state.selectedSlotId));
  act('Actions', 'Developer Tools', 'F12', () => void api.toggleSlotDevTools(state.selectedSlotId));
  act('Actions', 'Translate Page', '', () => void api.translateSlot(state.selectedSlotId));
  act('Actions', 'Open Gemini Side Panel', '', () => toggleGeminiPanel(true, 'gemini'));
  act('Actions', 'Customize Browser', '', () => toggleGeminiPanel(true, 'customize'));
  act('Actions', 'Extensions', '', () => void api.navigateSlot(state.selectedSlotId, 'cybercore://extensions'));
  act('Actions', 'Settings', '', () => void api.navigateSlot(state.selectedSlotId, 'cybercore://settings'));
  act('Actions', 'Workspaces & Operators', '', () => openWorkspacesModal());
  act('Actions', 'Tab Proxy Settings', '', () => openSlotProxyModal(state.selectedSlotId));
  act('Actions', 'Custom Grid Layout', '', () => openCustomGridModal());
  act('Actions', 'Toggle Focus Mode (hide chrome)', 'Ctrl+Shift+F', () => toggleFocusMode());
  act('Actions', 'Theme: Dark', '', () => { state.theme = 'dark' as ThemeMode; applyTheme(state.theme); void api.setTheme(state.theme); });
  act('Actions', 'Theme: Light', '', () => { state.theme = 'light' as ThemeMode; applyTheme(state.theme); void api.setTheme(state.theme); });
  for (const pct of [80, 100, 125, 150]) {
    act('Actions', `Zoom ${pct}%`, '', () => void api.setSlotZoom(state.selectedSlotId, pct / 100));
  }
  for (const app of loadDock().filter((a) => !a.hidden)) {
    act('Stealth Apps', app.name, app.url, () => void openUrlInNewTab(app.url));
  }
  for (const b of state.bookmarks || []) {
    act('Bookmarks', b.title || b.url, b.url, () => void navigateByGlobalMode(b.url));
  }
  for (const q of state.quickLinks || []) {
    act('Apps', q.label, q.url, () => void openUrlInNewTab(q.url));
  }
  return items;
}

function fuzzyScore(text: string, query: string): number {
  const t = text.toLowerCase();
  const q = query.toLowerCase().trim();
  if (!q) return 1;
  const idx = t.indexOf(q);
  if (idx >= 0) return 100 - idx;
  let ti = 0;
  let score = 0;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found < 0) return 0;
    score += found === ti ? 3 : 1;
    ti = found + 1;
  }
  return score;
}

function openTaskManager(): void {
  void openModal('Performance and task manager', (body) => {
    const table = document.createElement('div');
    table.className = 'tasks';
    const foot = document.createElement('div');
    foot.className = 'modal-row add-site-end';
    const rest = document.createElement('button');
    rest.type = 'button';
    rest.className = 'primary-sm-btn';
    rest.textContent = 'Put other tabs to sleep';
    rest.title = 'Frees memory. A sleeping tab loads again when you open it.';
    rest.addEventListener('click', async () => {
      for (const id of state.openTabIds) if (id !== state.selectedSlotId) await api.sleepSlot(id);
      void draw();
    });
    foot.append(rest);
    body.append(table, foot);

    const draw = async () => {
      const rows = await api.listTasks().catch(() => []);
      if (!table.isConnected) return;
      const cell = (text: string, cls = '') => {
        const d = document.createElement('span');
        d.textContent = text;
        d.className = cls;
        return d;
      };
      const out: HTMLElement[] = [cell('Task', 'th'), cell('Memory', 'th num'), cell('CPU', 'th num'), cell('', 'th')];
      for (const r of rows) {
        out.push(cell(r.name, 'name'), cell(r.sleeping ? 'Asleep' : `${r.memoryMb} MB`, 'num'), cell(r.sleeping ? '' : `${r.cpu.toFixed(1)}%`, 'num'));
        if (r.slotId && state.openTabIds.length > 1) {
          const end = document.createElement('button');
          end.type = 'button';
          end.textContent = 'Close';
          end.addEventListener('click', async () => {
            await closeTabAndRemember(r.slotId);
            void draw();
          });
          out.push(end);
        } else out.push(cell(''));
      }
      table.replaceChildren(...out);
    };
    void draw();
    const timer = window.setInterval(() => {
      if (!table.isConnected) window.clearInterval(timer);
      else if (!table.matches(':hover')) void draw();
    }, 2000);
  });
}

function openCommandPalette(tabsOnly = false): void {
  const all = buildPaletteItems().filter((it) => !tabsOnly || it.group === 'Tabs');
  void openModal(tabsOnly ? 'Search tabs' : 'Command Palette', (body) => {
    body.classList.add('px-palette');
    const input = document.createElement('input');
    input.className = 'modal-input px-palette-input';
    input.placeholder = 'Type a command, tab, bookmark, app… or a URL / search';
    input.spellcheck = false;
    const list = document.createElement('div');
    list.className = 'px-palette-list';
    body.append(input, list);

    let shown: PaletteItem[] = [];
    let active = 0;

    const render = () => {
      const q = input.value;
      shown = all
        .map((it) => ({ it, s: Math.max(fuzzyScore(it.label, q), fuzzyScore(it.hint, q) * 0.6) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, 60)
        .map((x) => x.it);
      if (q.trim()) {
        shown.push({ group: 'Go', label: `Open “${q.trim()}”`, hint: 'Enter', run: () => void navigateByGlobalMode(q.trim()) });
      }
      active = Math.min(active, Math.max(0, shown.length - 1));
      const frag = document.createDocumentFragment();
      shown.forEach((it, i) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `px-palette-row${i === active ? ' active' : ''}`;
        row.innerHTML = `<span class="px-pal-group">${escapeHtml(it.group)}</span><span class="px-pal-label">${escapeHtml(it.label)}</span><span class="px-pal-hint">${escapeHtml(it.hint.slice(0, 60))}</span>`;
        row.addEventListener('click', () => run(i));
        frag.appendChild(row);
      });
      list.replaceChildren(frag);
      (list.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
    };

    const run = (i: number) => {
      const it = shown[i];
      if (!it) return;
      closeModal();
      void it.run();
    };

    input.addEventListener('input', () => { active = 0; render(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(shown.length - 1, active + 1); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); render(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(active); }
    });
    render();
    requestAnimationFrame(() => input.focus());
  });
}

// ---------------- Stealth App Dock ----------------

let dockUnlockedThisSession = false;

async function openStealthDock(): Promise<void> {
  const labs = loadLabs();
  if (labs.dockRequiresPin && state.hasPin && !dockUnlockedThisSession) {
    void openModal('Stealth App Dock — Locked', (body) => {
      const p = document.createElement('p');
      p.className = 'px-muted';
      p.textContent = 'Hidden apps are protected by your vault PIN.';
      const form = document.createElement('form');
      form.className = 'px-row';
      const pin = document.createElement('input');
      pin.type = 'password';
      pin.className = 'modal-input';
      pin.placeholder = 'Vault PIN';
      const btn = document.createElement('button');
      btn.type = 'submit';
      btn.className = 'primary-sm-btn';
      btn.textContent = 'Unlock';
      form.append(pin, btn);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await api.unlockVault(pin.value);
        if (res.ok) {
          dockUnlockedThisSession = true;
          closeModal();
          void openStealthDock();
        } else {
          showToast('Wrong PIN');
          pin.select();
        }
      });
      body.append(p, form);
      requestAnimationFrame(() => pin.focus());
    });
    return;
  }

  void openModal('Stealth App Dock', (body) => {
    const intro = document.createElement('p');
    intro.className = 'px-muted';
    intro.textContent = 'Keep web apps one shortcut away. Hidden apps stay out of the Command Palette; once opened they still show as a tab and in history.';
    body.appendChild(intro);

    const grid = document.createElement('div');
    grid.className = 'px-dock-grid';
    body.appendChild(grid);

    const renderGrid = () => {
      const apps = loadDock();
      grid.replaceChildren();
      if (apps.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'px-muted';
        empty.textContent = 'No apps yet — add WhatsApp, Telegram, ChatGPT, Claude, Notion, Discord… below.';
        grid.appendChild(empty);
      }
      for (const a of apps) {
        const card = document.createElement('div');
        card.className = `px-dock-card${a.hidden ? ' is-hidden' : ''}`;
        let host = a.url;
        try { host = new URL(a.url).hostname; } catch { /* keep raw */ }
        card.innerHTML = `
          <div class="px-dock-fav" aria-hidden="true">${escapeHtml((a.name.trim()[0] || '?').toUpperCase())}</div>
          <div class="px-dock-name">${escapeHtml(a.name)}</div>
          <div class="px-dock-host">${escapeHtml(host)}</div>
          <div class="px-dock-actions">
            <button type="button" data-a="open" class="primary-sm-btn">Open</button>
            <button type="button" data-a="hide" class="pane-btn" title="${a.hidden ? 'Show in Command Palette' : 'Hide from Command Palette'}">${a.hidden ? 'Show' : 'Hide'}</button>
            <button type="button" data-a="del" class="pane-btn" title="Remove">✕</button>
          </div>`;
        card.querySelector('[data-a="open"]')?.addEventListener('click', () => { closeModal(); void openUrlInNewTab(a.url); });
        card.querySelector('[data-a="hide"]')?.addEventListener('click', () => {
          saveDock(loadDock().map((x) => (x.id === a.id ? { ...x, hidden: !x.hidden } : x)));
          renderGrid();
        });
        card.querySelector('[data-a="del"]')?.addEventListener('click', () => {
          saveDock(loadDock().filter((x) => x.id !== a.id));
          renderGrid();
        });
        grid.appendChild(card);
      }
    };
    renderGrid();

    const form = document.createElement('form');
    form.className = 'px-row';
    const name = document.createElement('input');
    name.className = 'modal-input';
    name.placeholder = 'App name';
    const url = document.createElement('input');
    url.className = 'modal-input';
    url.placeholder = 'https://web.whatsapp.com';
    const add = document.createElement('button');
    add.type = 'submit';
    add.className = 'primary-sm-btn';
    add.textContent = 'Add App';
    form.append(name, url, add);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const u = normalizeAppUrl(url.value);
      if (!u) return;
      const apps = loadDock();
      apps.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: name.value.trim() || u, url: u, hidden: false });
      saveDock(apps);
      name.value = '';
      url.value = '';
      renderGrid();
    });
    body.appendChild(form);

    const cur = state.slots[state.selectedSlotId];
    if (cur?.url && /^https?:/i.test(cur.url)) {
      const pinCur = document.createElement('button');
      pinCur.type = 'button';
      pinCur.className = 'apps-more-btn';
      pinCur.textContent = `+ Add current tab (${cur.title || cur.url})`.slice(0, 80);
      pinCur.addEventListener('click', () => {
        const apps = loadDock();
        apps.push({ id: Date.now().toString(36), name: cur.title || cur.url, url: cur.url, hidden: false });
        saveDock(apps);
        renderGrid();
      });
      body.appendChild(pinCur);
    }
  });
}

// ---------------- Cyber Labs (hidden settings) ----------------

/** Downscale to at most 2560px so it fits storage and decodes quickly on every New Tab. */
async function prepareWallpaper(f: File): Promise<string> {
  const bmp = await createImageBitmap(f);
  const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return cv.toDataURL('image/jpeg', 0.86);
}

function toggleFocusMode(): void {
  const l = loadLabs();
  l.focusMode = !l.focusMode;
  saveLabs(l);
  showToast(l.focusMode ? 'Focus Mode on — Ctrl+Shift+F to exit' : 'Focus Mode off');
}

function openCyberLabs(): void {
  void openModal('Cyber Labs', (body) => {
    const l = loadLabs();
    const note = document.createElement('p');
    note.className = 'px-muted';
    note.textContent = 'Changes apply instantly.';
    body.appendChild(note);

    const toggle = (key: keyof LabsSettings, title: string, sub: string) => {
      const row = document.createElement('label');
      row.className = 'px-lab-row';
      row.innerHTML = `<div><b>${escapeHtml(title)}</b><div class="px-muted">${escapeHtml(sub)}</div></div>`;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'px-switch';
      cb.checked = Boolean(l[key]);
      cb.addEventListener('change', () => {
        (l as unknown as Record<string, unknown>)[key] = cb.checked;
        saveLabs(l);
      });
      row.appendChild(cb);
      body.appendChild(row);
    };

    toggle('ultraSmooth', 'Ultra-Smooth Render Profile', 'Keeps browser UI on its own GPU layers');
    toggle('glassUi', 'Translucent toolbar', 'Lets your wallpaper show through the toolbar');
    toggle('reduceMotion', 'Reduce Motion', 'Turn off toolbar, tab and dialog animations');
    toggle('compactUi', 'Compact Density', 'Slimmer tab strip & toolbar — more room for pages');
    toggle('focusMode', 'Focus Mode', 'Hide bookmarks bar & extras (Ctrl+Shift+F)');
    toggle('dockRequiresPin', 'PIN-protect Stealth App Dock', 'Ask for vault PIN before revealing hidden apps');

    const wpTitle = document.createElement('div');
    wpTitle.className = 'apps-sec-label';
    wpTitle.textContent = 'Custom Wallpaper (your own picture)';
    body.appendChild(wpTitle);

    const wpRow = document.createElement('div');
    wpRow.className = 'px-row';
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.className = 'hidden';
    const pick = document.createElement('button');
    pick.type = 'button';
    pick.className = 'primary-sm-btn';
    pick.textContent = l.wallpaper ? 'Change Picture' : 'Choose Picture';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'pane-btn';
    clear.textContent = 'Remove';
    pick.addEventListener('click', () => file.click());
    clear.addEventListener('click', () => { l.wallpaper = ''; saveLabs(l); void api.setWallpaper({ image: null, dim: 0, blur: 0 }); pick.textContent = 'Choose Picture'; showToast('Wallpaper removed'); });
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      if (!f) return;
      void (async () => {
        try {
          l.wallpaper = await prepareWallpaper(f);
          saveLabs(l);
          await api.setWallpaper({ image: l.wallpaper, dim: l.wallpaperDim, blur: l.wallpaperBlur });
          pick.textContent = 'Change Picture';
          showToast('Wallpaper applied');
        } catch {
          showToast('Could not read that picture. Try a JPG, PNG or WebP file.');
        }
        file.value = '';
      })();
    });
    wpRow.append(pick, clear, file);
    body.appendChild(wpRow);

    const slider = (key: 'wallpaperDim' | 'wallpaperBlur', title: string, max: number) => {
      const row = document.createElement('label');
      row.className = 'px-lab-row';
      row.innerHTML = `<div><b>${escapeHtml(title)}</b></div>`;
      const r = document.createElement('input');
      r.type = 'range';
      r.min = '0';
      r.max = String(max);
      r.value = String(l[key]);
      r.addEventListener('input', () => { l[key] = Number(r.value); applyLabs(l); });
      r.addEventListener('change', () => { saveLabs(l); if (l.wallpaper) void api.setWallpaper({ dim: l.wallpaperDim, blur: l.wallpaperBlur }); });
      row.appendChild(r);
      body.appendChild(row);
    };
    slider('wallpaperDim', 'Wallpaper dim', 90);
    slider('wallpaperBlur', 'Wallpaper blur', 30);

    const accTitle = document.createElement('div');
    accTitle.className = 'apps-sec-label';
    accTitle.textContent = 'Signature Accents';
    body.appendChild(accTitle);
    const accRow = document.createElement('div');
    accRow.className = 'px-row';
    for (const c of ['#4c8dff', '#8ab4f8', '#4aa287', '#c58af9', '#e0a13c', '#e2736b', '#9aa0a6']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'px-accent-dot';
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => { state.accentColor = c; applyTheme(state.theme, c); void api.setAccentColor(c); });
      accRow.appendChild(b);
    }
    body.appendChild(accRow);

    const keys = document.createElement('div');
    keys.className = 'px-muted px-keys';
    keys.innerHTML = '<b>Secret shortcuts:</b> Ctrl+K palette · Ctrl+Shift+A stealth dock · Ctrl+Shift+F focus · Ctrl+Shift+H hide tab · Alt+X / Ctrl+Shift+L lock · Ctrl+Alt+Shift+L labs · type <code>cybercore://labs</code> in the omnibox';
    body.appendChild(keys);
  });
}

function handleV25Keys(e: KeyboardEvent): boolean {
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (ctrl && e.altKey && e.shiftKey && key === 'l') { e.preventDefault(); openCyberLabs(); return true; }
  if (ctrl && !e.shiftKey && key === 'k') { e.preventDefault(); openCommandPalette(); return true; }
  if (ctrl && e.shiftKey && key === 'p') { e.preventDefault(); openCommandPalette(); return true; }
  if (ctrl && e.shiftKey && key === 'a') { e.preventDefault(); void openStealthDock(); return true; }
  if (ctrl && e.shiftKey && key === 'f') { e.preventDefault(); toggleFocusMode(); return true; }
  return false;
}

function interceptV25Url(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  if (t === 'cybercore://labs' || t === 'chrome://flags' || t === 'cybercore://flags') { openCyberLabs(); return true; }
  if (t === 'cybercore://dock' || t === 'cybercore://apps') { void openStealthDock(); return true; }
  if (t === 'cybercore://palette' || t === '>') { openCommandPalette(); return true; }
  return false;
}

function bindV25(): void {
  api.onForwardKey((k) => {
    const plainTabKey = k.ctrl && !k.alt && /^(t|w|tab|[0-9=+-])$/i.test(k.key) && !(k.shift && /^t$/i.test(k.key));
    if (!plainTabKey) window.focus();
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: k.key, ctrlKey: k.ctrl, shiftKey: k.shift, altKey: k.alt, cancelable: true })
    );
  });
  applyLabs();
  api.onOpenModalKind((kind) => {
    if (kind === 'palette') openCommandPalette();
    else if (kind === 'tabSearch') openCommandPalette(true);
    else if (kind === 'tasks') openTaskManager();
    else if (kind === 'dock') void openStealthDock();
    else if (kind === 'labs') openCyberLabs();
  });
  api.onTriggerAction((action) => {
    if (action === 'palette') openCommandPalette();
    else if (action === 'focus') toggleFocusMode();
  });
}

async function init(): Promise<void> {
  state = await api.getSnapshot();
  applyTheme(state.theme, state.accentColor);
  updateGlobalHeaderUI();
  bindEvents();
  bindV25();
  rebuildGrid();
  if (state.isLocked) {
    lockScreen.classList.remove('hidden');
    lockPinInput.focus();
  }
  const initialUpdate = await api.getUpdateStatus();
  renderUpdateStatus(initialUpdate);
}

void init();
