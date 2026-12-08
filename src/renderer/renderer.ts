import type { GridApi } from '../main/preload';
import type {
  AppConfigSnapshot,
  DownloadEntry,
  HistoryEntry,
  ProxyConfig,
  ProxyProtocol,
  SlotBoundsPayload,
  SlotRuntimeState,
  UpdateStatusPayload
} from '../shared/types';

declare global {
  interface Window {
    gridApi: GridApi;
  }
}

const api = window.gridApi;

let state: AppConfigSnapshot;
let boundsRafPending = false;
let modalOpen = false;
let latestUpdateStatus: UpdateStatusPayload = { state: 'idle', currentVersion: '1.0.2' };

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
const gridSummaryBadge = document.getElementById('grid-summary-badge') as HTMLButtonElement;
const updateActionBtn = document.getElementById('update-action-btn') as HTMLButtonElement;
const updateBtnLabel = document.getElementById('update-btn-label') as HTMLSpanElement;
const themeToggleBtn = document.getElementById('theme-toggle-btn') as HTMLButtonElement;
const themeIcon = document.getElementById('theme-icon') as HTMLSpanElement;
const winMinBtn = document.getElementById('win-min-btn') as HTMLButtonElement;
const winMaxBtn = document.getElementById('win-max-btn') as HTMLButtonElement;
const winCloseBtn = document.getElementById('win-close-btn') as HTMLButtonElement;

const selectedSlotPill = document.getElementById('selected-slot-pill') as HTMLSpanElement;
const globalUrlForm = document.getElementById('global-url-form') as HTMLFormElement;
const globalUrlInput = document.getElementById('global-url-input') as HTMLInputElement;
const modeSelectedBtn = document.getElementById('mode-selected-btn') as HTMLButtonElement;
const modeAllBtn = document.getElementById('mode-all-btn') as HTMLButtonElement;

const toolbarExtensionActions = document.getElementById('toolbar-extension-actions') as HTMLElement & {
  partition?: string | null;
  tab?: number | null;
};
const googleAppsBtn = document.getElementById('google-apps-btn') as HTMLButtonElement;
const extensionsBtn = document.getElementById('extensions-btn') as HTMLButtonElement;
const extCountBadge = document.getElementById('ext-count-badge') as HTMLSpanElement;
const globalMenuBtn = document.getElementById('global-menu-btn') as HTMLButtonElement;

const zoomBanner = document.getElementById('zoom-banner') as HTMLDivElement;
const zoomBannerText = document.getElementById('zoom-banner-text') as HTMLSpanElement;
const exitZoomBtn = document.getElementById('exit-zoom-btn') as HTMLButtonElement;

const gridViewport = document.getElementById('grid-viewport') as HTMLElement;
const gridContainer = document.getElementById('grid-container') as HTMLDivElement;

const modalBackdrop = document.getElementById('modal-backdrop') as HTMLDivElement;
const modalTitle = document.getElementById('modal-title') as HTMLHeadingElement;
const modalBody = document.getElementById('modal-body') as HTMLDivElement;
const modalCloseBtn = document.getElementById('modal-close-btn') as HTMLButtonElement;
const toastContainer = document.getElementById('toast-container') as HTMLDivElement;

function showToast(message: string): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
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

function getVisibleSlotIds(): number[] {
  const count = state.cols * state.rows;
  return Array.from({ length: count }, (_, idx) => idx + 1);
}

function applyTheme(theme: 'dark' | 'light'): void {
  document.documentElement.setAttribute('data-theme', theme);
  themeIcon.textContent = theme === 'dark' ? '☀' : '🌙';
  themeToggleBtn.title = theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme';
}

function syncToolbarExtensionActions(): void {
  if (!toolbarExtensionActions || !state) return;
  const targetPartition =
    state.sessionMode === 'isolated'
      ? `persist:slot-${state.selectedSlotId}`
      : 'persist:cybercore-shared';
  if (toolbarExtensionActions.getAttribute('partition') !== targetPartition) {
    toolbarExtensionActions.setAttribute('partition', targetPartition);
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
  const total = state.cols * state.rows;
  const modeLabel = state.sessionMode === 'isolated' ? 'Isolated' : 'Shared';
  gridSummaryBadge.textContent = `${total} ${total === 1 ? 'Tab' : 'Tabs'} • ${modeLabel}`;
  gridSummaryBadge.title =
    state.sessionMode === 'shared'
      ? 'Shared Login Session active (all tabs + extensions share cookies). Click to switch to Isolated Tabs.'
      : 'Isolated Per-Tab Sessions active. Click to switch to Shared Login Session.';
  extCountBadge.textContent = String(state.extensions.length);

  document.querySelectorAll<HTMLButtonElement>('.preset-btn').forEach((btn) => {
    const c = Number(btn.dataset.cols);
    const r = Number(btn.dataset.rows);
    btn.classList.toggle('active', c === state.cols && r === state.rows);
  });

  modeSelectedBtn.classList.toggle('active', state.addressMode === 'selected');
  modeAllBtn.classList.toggle('active', state.addressMode === 'all');

  selectedSlotPill.textContent = `Tab #${state.selectedSlotId}`;
  selectedSlotPill.title =
    state.sessionMode === 'shared'
      ? 'Active tab (Shared Session)'
      : `Active isolated session (persist:slot-${state.selectedSlotId})`;

  const selectedSlot = state.slots[state.selectedSlotId];
  if (selectedSlot && document.activeElement !== globalUrlInput) {
    globalUrlInput.value = selectedSlot.url || '';
  }

  if (state.zoomedSlotId !== null) {
    zoomBanner.classList.remove('hidden');
    zoomBannerText.textContent = `Fullscreen: Tab #${state.zoomedSlotId} (All other tabs continue running)`;
  } else {
    zoomBanner.classList.add('hidden');
  }

  winMaxBtn.innerHTML = state.isMaximized ? '&#x2750;' : '&#x25A1;';
  syncToolbarExtensionActions();
}

function selectSlot(slotId: number, notifyMain = true): void {
  state.selectedSlotId = slotId;
  if (notifyMain) {
    void api.setSelectedSlot(slotId);
  }

  for (const [id, refs] of paneRefs.entries()) {
    refs.frame.classList.toggle('selected', id === slotId);
  }

  selectedSlotPill.textContent = `Tab #${slotId}`;
  const slot = state.slots[slotId];
  if (slot && document.activeElement !== globalUrlInput) {
    globalUrlInput.value = slot.url || '';
  }
  syncToolbarExtensionActions();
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
  backBtn.innerHTML = '&#x2190;';
  backBtn.title = 'Back';
  backBtn.addEventListener('click', () => {
    selectSlot(slotId);
    void api.goBack(slotId);
  });

  const forwardBtn = document.createElement('button');
  forwardBtn.type = 'button';
  forwardBtn.className = 'pane-btn';
  forwardBtn.innerHTML = '&#x2192;';
  forwardBtn.title = 'Forward';
  forwardBtn.addEventListener('click', () => {
    selectSlot(slotId);
    void api.goForward(slotId);
  });

  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.className = 'pane-btn';
  reloadBtn.innerHTML = '&#x21BB;';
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
  extBtn.textContent = '🧩';
  extBtn.title = `Extensions for Tab #${slotId}`;
  extBtn.addEventListener('click', () => {
    selectSlot(slotId);
    void openTabExtensionsMenu(slotId);
  });

  const zoomBtn = document.createElement('button');
  zoomBtn.type = 'button';
  zoomBtn.className = 'pane-btn';
  zoomBtn.textContent = '⛶';
  zoomBtn.title = `Fullscreen / Restore Tab #${slotId}`;
  zoomBtn.addEventListener('click', () => {
    selectSlot(slotId);
    const nextZoom = state.zoomedSlotId === slotId ? null : slotId;
    void toggleZoom(nextZoom);
  });

  const dotsBtn = document.createElement('button');
  dotsBtn.type = 'button';
  dotsBtn.className = 'pane-btn';
  dotsBtn.textContent = '⋮';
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
  refs.reloadBtn.innerHTML = slot.isLoading ? '&#x2715;' : '&#x21BB;';
  refs.badge.classList.toggle('has-proxy', Boolean(slot.proxy?.enabled));
  refs.zoomBtn.textContent = state.zoomedSlotId === slotId ? '⤡' : '⛶';
  refs.zoomBtn.title =
    state.zoomedSlotId === slotId ? 'Restore Grid (Esc)' : `Fullscreen Tab #${slotId}`;

  if (document.activeElement !== refs.urlInput) {
    refs.urlInput.value = slot.url || '';
  }

  if (slot.isSleeping) {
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

  const total = state.cols * state.rows;
  const minColW = state.cols >= 5 ? 210 : 240;
  const minRowH = state.rows >= 3 ? 190 : 220;

  if (state.zoomedSlotId !== null) {
    gridContainer.style.gridTemplateColumns = '1fr';
    gridContainer.style.gridTemplateRows = '1fr';
  } else {
    gridContainer.style.gridTemplateColumns = `repeat(${state.cols}, minmax(${minColW}px, 1fr))`;
    gridContainer.style.gridTemplateRows = `repeat(${state.rows}, minmax(${minRowH}px, 1fr))`;
  }

  for (let slotId = 1; slotId <= total; slotId++) {
    const refs = createPaneElement(slotId);
    if (state.zoomedSlotId !== null) {
      if (slotId === state.zoomedSlotId) {
        refs.frame.classList.add('zoomed-active');
      } else {
        refs.frame.classList.add('hidden');
      }
    }
    paneRefs.set(slotId, refs);
    gridContainer.appendChild(refs.frame);

    const slotData = state.slots[slotId];
    if (slotData) {
      updatePaneDomFromState(slotId, slotData);
    }
  }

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

  for (const [slotId, refs] of paneRefs.entries()) {
    if (state.zoomedSlotId !== null && slotId !== state.zoomedSlotId) {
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

  void api.updateSlotBounds(bounds, minToolbarY);
}

async function navigateByGlobalMode(rawInput: string): Promise<void> {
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

function openModal(title: string, renderFn: (container: HTMLDivElement) => void): void {
  modalOpen = true;
  void api.setOverlayActive(true);
  modalTitle.textContent = title;
  modalBody.innerHTML = '';
  renderFn(modalBody);
  modalBackdrop.classList.remove('hidden');
}

function closeModal(): void {
  if (!modalOpen) return;
  modalOpen = false;
  modalBackdrop.classList.add('hidden');
  modalBody.innerHTML = '';
  void api.setOverlayActive(false);
}

function openGoogleAppsModal(): void {
  openModal('Google Quick Apps', (body) => {
    const info = document.createElement('div');
    info.className = 'info-banner';
    info.textContent = `Opens in ${state.addressMode === 'all' ? 'All Open Tabs' : `Tab #${state.selectedSlotId}`} with isolated Google session.`;
    body.appendChild(info);

    const list = document.createElement('div');
    list.className = 'chrome-menu-list';
    for (const link of state.quickLinks) {
      const item = document.createElement('button');
      item.className = 'chrome-menu-item';
      item.innerHTML = `<span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${escapeHtml(link.color)};margin-right:8px;"></span>${escapeHtml(link.label)}</span><span class="chrome-menu-hint">${escapeHtml(link.url)}</span>`;
      item.addEventListener('click', () => {
        closeModal();
        void navigateByGlobalMode(link.url);
      });
      list.appendChild(item);
    }
    body.appendChild(list);
  });
}

function openGlobalChromeMenu(): void {
  const activeOp = state.operators.find((o) => o.id === state.activeOperatorId);
  openModal('PRIME X CYBERCORE™ Menu', (body) => {
    const list = document.createElement('div');
    list.className = 'chrome-menu-list';

    const addItem = (label: string, hint: string, onClick: () => void) => {
      const btn = document.createElement('button');
      btn.className = 'chrome-menu-item';
      btn.innerHTML = `<span>${escapeHtml(label)}</span><span class="chrome-menu-hint">${escapeHtml(hint)}</span>`;
      btn.addEventListener('click', onClick);
      list.appendChild(btn);
    };

    addItem('🧩 Manage Extensions (chrome://extensions)', `${state.extensions.length} installed`, () => {
      void openManageExtensionsModal(state.selectedSlotId);
    });
    addItem(
      '🔐 Session Mode (Shared vs Isolated)',
      state.sessionMode === 'shared' ? 'Shared Login (Chrome-style)' : 'Isolated Per-Tab',
      () => {
        void toggleSessionMode();
        closeModal();
      }
    );
    addItem('🕒 Active Tab History', `Tab #${state.selectedSlotId}`, () => {
      void openSlotHistoryModal(state.selectedSlotId);
    });
    addItem('⬇ Active Tab Downloads', `Tab #${state.selectedSlotId}`, () => {
      void openSlotDownloadsModal(state.selectedSlotId);
    });

    const sep1 = document.createElement('div');
    sep1.className = 'chrome-menu-sep';
    list.appendChild(sep1);

    addItem('📐 Custom Tab Grid (1–15 Tabs)', `Current: ${state.cols}×${state.rows}`, () => {
      openCustomGridModal();
    });
    addItem('👥 Operators & Saved Workspaces', activeOp?.name || 'Operator 1', () => {
      openWorkspacesModal();
    });
    addItem('☾ Sleep Other Tabs (Keep Active Tab)', `Save RAM`, async () => {
      await api.sleepNonSelected(state.selectedSlotId);
      showToast(`Slept other tabs (Tab #${state.selectedSlotId} active)`);
      closeModal();
    });
    addItem('☀ Wake All Open Tabs', `Staggered load`, async () => {
      const visible = getVisibleSlotIds();
      await api.wakeVisible(visible);
      showToast(`Waking ${visible.length} tabs`);
      closeModal();
    });

    const sep2 = document.createElement('div');
    sep2.className = 'chrome-menu-sep';
    list.appendChild(sep2);

    addItem('🌐 Real Chrome Multi-Profile Mode', 'Fallback for Chrome-only extensions', () => {
      openChromeModeModal();
    });
    addItem('🔄 Check for Browser Updates', latestUpdateStatus.message || `v${latestUpdateStatus.currentVersion}`, async () => {
      if (latestUpdateStatus.state === 'downloaded') {
        await api.quitAndInstallUpdate();
        return;
      }
      const next = await api.checkForUpdates();
      renderUpdateStatus(next);
      showToast(next.message || `Version ${next.currentVersion}`);
    });

    body.appendChild(list);
  });
}

function openTabChromeMenu(slotId: number): void {
  const slot = state.slots[slotId];
  openModal(`Tab #${slotId} — Menu`, (body) => {
    const list = document.createElement('div');
    list.className = 'chrome-menu-list';

    const addItem = (label: string, hint: string, onClick: () => void, danger = false) => {
      const btn = document.createElement('button');
      btn.className = 'chrome-menu-item';
      if (danger) {
        btn.style.borderColor = 'rgba(248,113,113,0.45)';
        btn.style.color = 'var(--danger)';
      }
      btn.innerHTML = `<span>${escapeHtml(label)}</span><span class="chrome-menu-hint">${escapeHtml(hint)}</span>`;
      btn.addEventListener('click', onClick);
      list.appendChild(btn);
    };

    addItem('🕒 History', `${slot?.historyCount ?? 0} pages (Tab #${slotId} only)`, () => {
      void openSlotHistoryModal(slotId);
    });
    addItem('⬇ Downloads', `Tab #${slotId} downloads`, () => {
      void openSlotDownloadsModal(slotId);
    });
    addItem('🧩 Extensions → Manage Extensions', `Load Unpacked / Run Bot`, () => {
      void openManageExtensionsModal(slotId);
    });

    const sep = document.createElement('div');
    sep.className = 'chrome-menu-sep';
    list.appendChild(sep);

    addItem(
      '🛡 Proxy Settings',
      slot?.proxy?.enabled ? `${slot.proxy.protocol}://${slot.proxy.host}:${slot.proxy.port}` : 'Direct',
      () => openSlotProxyModal(slotId)
    );
    addItem(
      state.zoomedSlotId === slotId ? '⤡ Restore to Grid' : '⛶ Fullscreen This Tab',
      'Other tabs keep running',
      () => {
        closeModal();
        void toggleZoom(state.zoomedSlotId === slotId ? null : slotId);
      }
    );
    addItem(slot?.isSleeping ? '☀ Wake Tab' : '☾ Sleep Tab', 'Free RAM, keep cookies', () => {
      if (slot?.isSleeping) void api.wakeSlot(slotId);
      else void api.sleepSlot(slotId);
      closeModal();
    });
    addItem(
      '🧹 Clear Tab Cookies, Cache & History',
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
  updateActionBtn.classList.remove('ready', 'downloading');

  if (status.state === 'downloaded') {
    updateActionBtn.classList.add('ready');
    updateBtnLabel.textContent = `Update & Restart (v${status.availableVersion || ''})`;
    updateActionBtn.title = 'Click to install downloaded update and restart';
  } else if (status.state === 'downloading' || status.state === 'available') {
    updateActionBtn.classList.add('downloading');
    updateBtnLabel.textContent =
      typeof status.percent === 'number' ? `Updating ${status.percent}%` : 'Updating...';
  } else if (status.state === 'checking') {
    updateBtnLabel.textContent = 'Checking...';
  } else {
    updateBtnLabel.textContent = `v${status.currentVersion || '1.0.2'}`;
    updateActionBtn.title = status.message || 'Check for Updates';
  }
}

function bindEvents(): void {
  winMinBtn.addEventListener('click', () => void api.minimizeWindow());
  winMaxBtn.addEventListener('click', async () => {
    state.isMaximized = await api.toggleMaximizeWindow();
    updateGlobalHeaderUI();
    scheduleBoundsSync();
  });
  winCloseBtn.addEventListener('click', () => void api.closeWindow());

  themeToggleBtn.addEventListener('click', () => {
    const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
    state.theme = nextTheme;
    applyTheme(nextTheme);
    void api.setTheme(nextTheme);
  });

  globalUrlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    void navigateByGlobalMode(globalUrlInput.value);
    globalUrlInput.blur();
  });

  modeSelectedBtn.addEventListener('click', () => {
    state.addressMode = 'selected';
    void api.setAddressMode('selected');
    updateGlobalHeaderUI();
  });

  modeAllBtn.addEventListener('click', () => {
    state.addressMode = 'all';
    void api.setAddressMode('all');
    updateGlobalHeaderUI();
  });

  document.querySelectorAll<HTMLButtonElement>('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cols = Number(btn.dataset.cols);
      const rows = Number(btn.dataset.rows);
      void applyGridDimensions(cols, rows);
    });
  });

  gridSummaryBadge.addEventListener('click', () => void toggleSessionMode());
  googleAppsBtn.addEventListener('click', () => openGoogleAppsModal());
  extensionsBtn.addEventListener('click', () => void openManageExtensionsModal(state.selectedSlotId));
  globalMenuBtn.addEventListener('click', () => openGlobalChromeMenu());
  exitZoomBtn.addEventListener('click', () => void toggleZoom(null));

  modalCloseBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      closeModal();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modalOpen) {
        closeModal();
      } else if (state?.zoomedSlotId !== null) {
        void toggleZoom(null);
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      globalUrlInput.focus();
      globalUrlInput.select();
    }
  });

  const resizeObserver = new ResizeObserver(() => scheduleBoundsSync());
  resizeObserver.observe(gridViewport);
  resizeObserver.observe(gridContainer);
  gridViewport.addEventListener('scroll', () => scheduleBoundsSync());
  window.addEventListener('resize', () => scheduleBoundsSync());

  api.onSlotUpdated((slotState) => {
    state.slots[slotState.slotId] = slotState;
    updatePaneDomFromState(slotState.slotId, slotState);
    if (slotState.slotId === state.selectedSlotId) {
      if (document.activeElement !== globalUrlInput) {
        globalUrlInput.value = slotState.url || '';
      }
      syncToolbarExtensionActions();
    }
  });

  api.onSlotSelected((slotId) => {
    selectSlot(slotId, false);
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

  updateActionBtn.addEventListener('click', async () => {
    if (latestUpdateStatus.state === 'downloaded') {
      await api.quitAndInstallUpdate();
      return;
    }
    updateBtnLabel.textContent = 'Checking...';
    const next = await api.checkForUpdates();
    renderUpdateStatus(next);
    if (next.message) {
      showToast(next.message);
    }
  });

  api.onUpdateStatus((status) => {
    const prevState = latestUpdateStatus.state;
    renderUpdateStatus(status);
    if (status.state === 'downloaded' && prevState !== 'downloaded') {
      showToast(`Update v${status.availableVersion || ''} ready! Click "Update & Restart".`);
    } else if (status.state === 'error' && status.message) {
      showToast(`Update notice: ${status.message}`);
    }
  });
}

async function init(): Promise<void> {
  state = await api.getSnapshot();
  applyTheme(state.theme);
  updateGlobalHeaderUI();
  bindEvents();
  rebuildGrid();
  const initialUpdate = await api.getUpdateStatus();
  renderUpdateStatus(initialUpdate);
}

void init();
