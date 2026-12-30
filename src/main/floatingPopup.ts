import { app, BrowserWindow, screen, session, WebContents } from 'electron';
import * as path from 'path';
import { getGoogleAppSvg } from './googleIcons';
import { AppStore } from './store';
import { GridManager } from './gridManager';

export type PopupKind = 'menu' | 'apps' | 'account' | 'extensions' | 'omnibox' | 'translate';

export interface OmniboxSuggestionItem {
  label: string;
  sublabel?: string;
  url: string;
  kind: 'search' | 'url' | 'history' | 'bookmark';
}

const MAX_PANES = 15;
/** Clear space left of the main menu, where its side menus open. */
const FLY_WIDTH = 316;
const POPUP_PARTITION = 'persist:cybercore-popup-ui';

function resolvePopupPalette(theme: string) {
  if (theme === 'light') {
    return {
      bg: '#ffffff',
      surface: '#f1f3f4',
      hover: '#e8eaed',
      text: '#202124',
      muted: '#5f6368',
      border: '#dadce0',
      pillBg: '#e8f0fe',
      pillText: '#1967d2',
      accent: '#1a73e8'
    };
  }
  const map: Record<string, { bg: string; surface: string; hover: string; pillBg: string; pillText: string }> = {
    midnight: { bg: '#1e2236', surface: '#272c45', hover: '#313757', pillBg: 'rgba(129,140,248,0.2)', pillText: '#c7d2fe' },
    emerald: { bg: '#172822', surface: '#1e342c', hover: '#274339', pillBg: 'rgba(16,185,129,0.2)', pillText: '#a7f3d0' },
    crimson: { bg: '#2c1b22', surface: '#38222b', hover: '#472c37', pillBg: 'rgba(244,63,94,0.2)', pillText: '#fecdd3' },
    dark: { bg: '#242426', surface: '#2f2f31', hover: '#3d3d40', pillBg: 'rgba(76,141,255,0.2)', pillText: '#cfe0ff' }
  };
  const c = map[theme] || map.dark;
  return {
    ...c,
    text: '#f1f3f4',
    muted: '#c4c7c5',
    border: 'rgba(255, 255, 255, 0.12)',
    accent: '#a8c7fa'
  };
}

export class FloatingPopupController {
  private parentWin: BrowserWindow;
  private store: AppStore;
  private gridManager: GridManager;
  private popupWin: BrowserWindow | null = null;
  private omniboxWin: BrowserWindow | null = null;
  private omniboxItems: OmniboxSuggestionItem[] = [];
  private omniboxSelectedIdx = -1;
  private currentKind: PopupKind | null = null;
  private openRun = 0;
  private leavingTimer: NodeJS.Timeout | null = null;
  private protocolReady = false;

  constructor(parentWin: BrowserWindow, store: AppStore, gridManager: GridManager) {
    this.parentWin = parentWin;
    this.store = store;
    this.gridManager = gridManager;
    this.ensureProtocol();
  }

  public getWebContents(): WebContents | null {
    return this.popupWin && !this.popupWin.isDestroyed() ? this.popupWin.webContents : null;
  }

  public getOmniboxWebContents(): WebContents | null {
    return this.omniboxWin && !this.omniboxWin.isDestroyed() ? this.omniboxWin.webContents : null;
  }

  public showOmniboxSuggestions(
    anchor: { left: number; bottom: number; width: number },
    items: OmniboxSuggestionItem[],
    selectedIdx = -1
  ): void {
    if (this.parentWin.isDestroyed() || items.length === 0) {
      this.closeOmnibox();
      return;
    }
    this.omniboxItems = items.slice(0, 8);
    this.omniboxSelectedIdx = selectedIdx;
    const height = Math.min(340, 14 + this.omniboxItems.length * 38);
    const winBounds = this.parentWin.getBounds();
    const x = Math.round(winBounds.x + anchor.left);
    const y = Math.round(winBounds.y + anchor.bottom + 4);
    const width = Math.max(300, Math.round(anchor.width));

    if (this.omniboxWin && !this.omniboxWin.isDestroyed()) {
      this.omniboxWin.setBounds({ x, y, width, height });
      void this.omniboxWin.loadURL(`cybercore://popup/omnibox?t=${Date.now()}`);
      this.omniboxWin.showInactive();
      return;
    }

    const win = new BrowserWindow({
      width,
      height,
      x,
      y,
      parent: this.parentWin,
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      focusable: false,
      hasShadow: true,
      show: false,
      webPreferences: {
        partition: POPUP_PARTITION,
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    this.omniboxWin = win;
    win.on('closed', () => {
      if (this.omniboxWin === win) this.omniboxWin = null;
    });
    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) win.showInactive();
    });
    void win.loadURL(`cybercore://popup/omnibox?t=${Date.now()}`);
  }

  public closeOmnibox(): void {
    if (this.omniboxWin && !this.omniboxWin.isDestroyed()) {
      this.omniboxWin.hide();
      this.omniboxWin.close();
    }
    this.omniboxWin = null;
  }

  private ensureProtocol(): void {
    if (this.protocolReady) return;
    this.protocolReady = true;
    const ses = session.fromPartition(POPUP_PARTITION);
    if (ses.protocol.isProtocolHandled('cybercore')) return;

    ses.protocol.handle('cybercore', (request) => {
      try {
        const u = new URL(request.url);
        if (u.hostname === 'popup') {
          const kind = (u.pathname.replace(/^\/+/, '') || 'menu') as PopupKind;
          return new Response(this.renderPopupHtml(kind), {
            headers: { 'content-type': 'text/html; charset=utf-8' }
          });
        }
      } catch {
        // Ignore
      }
      return new Response('Not Found', { status: 404 });
    });
  }

  public toggle(kind: PopupKind, anchorRightOffset = 12, anchorTopOffset = 76): void {
    if (this.popupWin && !this.popupWin.isDestroyed() && this.popupWin.isVisible() && this.currentKind === kind) {
      this.close();
      return;
    }
    this.open(kind, anchorRightOffset, anchorTopOffset);
  }

  public open(kind: PopupKind, anchorRightOffset = 12, anchorTopOffset = 76): void {
    if (this.parentWin.isDestroyed()) return;
    this.currentKind = kind;

    const dims =
      kind === 'menu'
        ? { width: 344 + FLY_WIDTH, height: 790 }
        : kind === 'apps'
          ? { width: 344, height: 472 }
          : kind === 'extensions'
            ? { width: 326, height: 340 }
            : kind === 'translate'
              ? { width: 348, height: 276 }
              : kind === 'account'
              ? { width: 336, height: Math.min(540, 380 + Math.max(0, this.gridManager.getActiveGoogleAccounts().accounts.length) * 46) }
              : { width: 332, height: 392 };

    const winBounds = this.parentWin.getBounds();
    const display = screen.getDisplayMatching(winBounds);
    const work = display.workArea;

    dims.height = Math.min(dims.height, work.y + work.height - Math.max(work.y, winBounds.y + anchorTopOffset) - 8);

    const x = Math.max(
      work.x + 8,
      Math.min(work.x + work.width - dims.width - 8, winBounds.x + winBounds.width - dims.width - anchorRightOffset)
    );
    const y = Math.max(
      work.y + 8,
      Math.min(work.y + work.height - dims.height - 8, winBounds.y + anchorTopOffset)
    );

    const popup = this.ensurePopupWindow();
    const bounds = { x: Math.round(x), y: Math.round(y), width: dims.width, height: dims.height };
    const run = ++this.openRun;
    // Already on screen (zoom or grid buttons refresh the menu): swap content without replaying the motion
    const refresh = popup.isVisible() && this.leavingTimer === null;
    if (this.leavingTimer) {
      clearTimeout(this.leavingTimer);
      this.leavingTimer = null;
    }
    popup.setBounds(bounds);
    void popup
      .loadURL(`cybercore://popup/${kind}?t=${Date.now()}`)
      .then(async () => {
        if (popup.isDestroyed() || run !== this.openRun || this.currentKind !== kind) return;
        popup.show();
        popup.focus();
        await popup.webContents.executeJavaScript(
          `document.documentElement.classList.add(${refresh ? "'still'" : "'go'"})`
        );
      })
      .catch(() => undefined);
  }

  /** Starting a window takes about half a second, so one is kept ready and reused. */
  public prewarm(): void {
    if (this.parentWin.isDestroyed() || (this.popupWin && !this.popupWin.isDestroyed())) return;
    void this.ensurePopupWindow().loadURL('cybercore://popup/menu?warm=1').catch(() => undefined);
  }

  private ensurePopupWindow(): BrowserWindow {
    if (this.popupWin && !this.popupWin.isDestroyed()) return this.popupWin;
    const popup = new BrowserWindow({
      width: 342,
      height: 618,
      parent: this.parentWin,
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      skipTaskbar: true,
      hasShadow: true,
      show: false,
      webPreferences: {
        partition: POPUP_PARTITION,
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    this.popupWin = popup;

    popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    popup.webContents.on('will-navigate', (ev, url) => {
      if (!url.startsWith('cybercore://popup/')) {
        ev.preventDefault();
      }
    });

    popup.on('blur', () => {
      this.close();
    });

    popup.on('closed', () => {
      if (this.popupWin === popup) {
        this.popupWin = null;
        this.currentKind = null;
      }
    });

    return popup;
  }

  public close(): void {
    const popup = this.popupWin;
    this.openRun++;
    if (popup && !popup.isDestroyed() && popup.isVisible() && this.leavingTimer === null) {
      void popup.webContents.executeJavaScript("document.documentElement.classList.add('leaving')").catch(() => undefined);
      this.leavingTimer = setTimeout(() => {
        this.leavingTimer = null;
        if (!popup.isDestroyed()) popup.hide();
      }, 130);
    }
    this.currentKind = null;
    this.closeOmnibox();
  }

  private renderPopupHtml(kind: PopupKind): string {
    const data = this.store.getState();
    const pal = resolvePopupPalette(data.theme);
    const activeSlot = this.gridManager.ensureSlotRecord(data.selectedSlotId || 1).state;
    const zoomPct = Math.round((activeSlot.zoomFactor || 1) * 100);
    const isHidden = Boolean(activeSlot.isHidden);
    const isIsolated = data.sessionMode !== 'shared';

    const commonHead = `<!DOCTYPE html>
<html><head><meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' cybercore:; img-src data: https: cybercore:;" />
<style>
  @keyframes popSlide {
    from { transform: scale(0.84); }
    to { transform: none; }
  }
  /* Waits invisibly until the window is on screen, then plays */
  .shell { opacity: 0; animation-play-state: paused !important; }
  .go .shell { opacity: 1; animation-play-state: running !important; }
  .still .shell { opacity: 1; animation: none !important; }
  .leaving { pointer-events: none; }
  .leaving .shell { animation: popOut 0.12s ease-in forwards !important; animation-play-state: running !important; }
  @keyframes popOut { to { opacity: 0; transform: scale(0.94); } }
  @keyframes popFade { from { opacity: 0; } to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .shell { animation: none !important; } }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; background: transparent;
    font-family: 'Segoe UI', Roboto, Arial, sans-serif;
    color: ${pal.text}; user-select: none; overflow: hidden;
  }
  .shell {
    width: calc(100% - 10px); height: calc(100% - 10px);
    margin: 4px 5px;
    background: ${pal.bg};
    border: 1px solid ${pal.border};
    border-radius: 14px;
    box-shadow: 0 12px 28px rgba(0,0,0,0.45);
    display: flex; flex-direction: column; overflow: hidden;
    transform-origin: top right;
    animation: popSlide 0.46s linear(0, 0.04817, 0.1608, 0.3015, 0.4461, 0.5804, 0.6966, 0.792, 0.8665, 0.9223, 0.962, 0.9887, 1.005, 1.015, 1.019, 1.02, 1.019, 1.016, 1.013, 1.01, 1.008, 1.006, 1.004, 1.002, 1.001, 1.001, 1, 0.9998, 1), popFade 0.12s ease-out;
  }
  .scroll-body { flex: 1; overflow-y: auto; padding: 8px 9px; display: flex; flex-direction: column; gap: 5px; }
  .scroll-body::-webkit-scrollbar { width: 5px; }
  .scroll-body::-webkit-scrollbar-thumb { background: ${pal.border}; border-radius: 99px; }
  /* Main menu, Chrome's order and size */
  .shell:has(.m-page) { width: 334px; margin-left: auto; height: auto; max-height: calc(100% - 10px); }
  .m-page { overflow-y: auto; padding: 6px 0; }
  .fly {
    position: fixed; right: 336px; width: 312px; max-height: calc(100% - 10px); display: none;
    background: ${pal.bg}; border: 1px solid ${pal.border}; border-radius: 14px; box-shadow: 0 10px 24px rgba(0,0,0,0.4);
    transform-origin: right 20px;
  }
  .fly.on { display: block; animation: flyIn 0.2s cubic-bezier(0.22, 1, 0.36, 1); }
  .leaving .fly { display: none; }
  @keyframes flyIn { from { transform: translateX(10px) scale(0.97); opacity: 0; } to { transform: none; opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .fly.on { animation: none; } }
  .m-row.open { background: ${pal.hover}; }
  .m-page::-webkit-scrollbar { width: 8px; }
  .m-page::-webkit-scrollbar-thumb { background: ${pal.border}; border-radius: 99px; }
  .m-row {
    width: 100%; height: 36px; padding: 0 16px; border: 0; background: none; color: ${pal.text};
    display: flex; align-items: center; gap: 14px; font: 400 13.5px 'Segoe UI Variable Text', 'Segoe UI', sans-serif; text-align: left; cursor: default;
  }
  button.m-row:hover, button.m-row:focus-visible { background: ${pal.hover}; outline: none; }
  .m-row svg { width: 18px; height: 18px; flex-shrink: 0; fill: none; stroke: ${pal.muted}; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .m-row > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .m-row > small { font-size: 12px; color: ${pal.muted}; }
  .m-row > svg.go { width: 14px; height: 14px; }
  .m-sep { height: 1px; background: ${pal.border}; margin: 6px 0; }
  .m-user { margin: 2px 8px; width: calc(100% - 16px); height: 46px; padding: 0 10px; border-radius: 10px; background: ${pal.surface}; }
  .m-user i { width: 28px; height: 28px; border-radius: 50%; background: #2f6bea; color: #fff; font: 600 13px 'Segoe UI'; display: grid; place-items: center; }
  .m-zoom { height: 40px; }
  .m-zoom button { width: 34px; height: 30px; border: 0; border-radius: 8px; background: none; color: ${pal.text}; font-size: 17px; display: grid; place-items: center; }
  .m-zoom button:hover { background: ${pal.hover}; }
  .m-zoom b { min-width: 46px; text-align: center; font-weight: 400; font-size: 13px; }
  .m-zoom button svg { width: 16px; height: 16px; stroke: ${pal.text}; }
  .m-zoom .full { margin-left: 4px; border-left: 1px solid ${pal.border}; border-radius: 0 8px 8px 0; width: 42px; }
  .m-note { padding: 6px 16px 10px; font-size: 12.5px; line-height: 1.45; color: ${pal.muted}; }
  .m-nums { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; padding: 2px 16px 12px; }
  .m-nums button { height: 42px; border: 0; border-radius: 10px; background: ${pal.surface}; color: ${pal.text}; font: 500 15px 'Segoe UI'; }
  .m-nums button:hover { background: ${pal.hover}; }
  .m-nums button.now { background: #2f6bea; color: #fff; }
  .m-own { display: flex; gap: 8px; padding: 4px 16px 10px; }
  .m-own input { flex: 1; min-width: 0; height: 38px; border-radius: 10px; border: 1px solid ${pal.border}; background: ${pal.surface}; color: ${pal.text}; padding: 0 12px; font: 500 14px 'Segoe UI'; outline-color: #4c8dff; }
  .m-own button { height: 38px; padding: 0 18px; border: 0; border-radius: 10px; background: #2f6bea; color: #fff; font: 600 13.5px 'Segoe UI'; }
  .quick-tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
  .q-tile {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 4px; padding: 8px 4px; border-radius: 10px;
    border: 1px solid ${pal.border}; background: ${pal.surface}; color: ${pal.text};
    font-size: 11px; font-weight: 500; cursor: pointer;
    transition: background 0.12s, transform 0.1s;
  }
  .q-tile:hover { background: ${pal.hover}; }
  .q-tile:active { transform: scale(0.96); }
  .sec-title { font-size: 11px; font-weight: 700; color: ${pal.muted}; padding: 4px 4px 1px; }
  .group-card {
    background: ${pal.surface}; border-radius: 12px; overflow: hidden;
    flex-shrink: 0;
    display: flex; flex-direction: column;
  }
  .row-btn {
    width: 100%; border: none; background: transparent; color: ${pal.text};
    padding: 6.5px 10px; display: flex; align-items: center; justify-content: space-between;
    font-size: 12px; cursor: pointer; text-align: left;
    transition: background 0.1s;
  }
  .row-btn:hover { background: ${pal.hover}; }
  .row-left { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
  .row-ico { width: 16px; height: 16px; color: ${pal.muted}; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .row-hint { font-size: 11px; color: ${pal.muted}; white-space: nowrap; }
  .sep { height: 1px; background: ${pal.border}; margin: 1px 0; }
  .zoom-row {
    display: flex; align-items: center; justify-content: space-between;
    padding: 7px 11px; font-size: 12.5px;
  }
  .zoom-ctrls { display: inline-flex; align-items: center; gap: 6px; }
  .circle-btn {
    width: 24px; height: 24px; border-radius: 50%; border: 1px solid ${pal.border};
    background: ${pal.bg}; color: ${pal.text}; font-size: 14px; font-weight: 600;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  }
  .circle-btn:hover { background: ${pal.hover}; }
  .grid-row {
    padding: 7px 11px; display: flex; flex-direction: column; gap: 6px;
  }
  .grid-pills { display: flex; gap: 4px; flex-wrap: wrap; }
  .grid-pill {
    padding: 3px 8px; border-radius: 6px; border: 1px solid ${pal.border};
    background: ${pal.bg}; color: ${pal.text}; font-size: 11px; font-weight: 600; cursor: pointer;
  }
  .grid-pill.active { background: #1a73e8; border-color: #1a73e8; color: #fff; }
  .grid-pill:hover:not(.active) { background: ${pal.hover}; }
  .footer-bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 8px 12px; border-top: 1px solid ${pal.border}; background: ${pal.bg};
  }
  .foot-btn {
    border: none; background: transparent; color: ${pal.text};
    font-size: 12px; font-weight: 500; cursor: pointer;
    display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border-radius: 7px;
  }
  .foot-btn:hover { background: ${pal.hover}; }
  .apps-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; background: ${pal.surface}; padding: 10px; border-radius: 12px; }
  .app-cell {
    display: flex; flex-direction: column; align-items: center; gap: 5px;
    padding: 9px 4px; border-radius: 10px; cursor: pointer; font-size: 11.5px; color: ${pal.text};
    border: none; background: transparent;
  }
  .app-cell:hover { background: ${pal.hover}; }
  .more-google-btn {
    align-self: center; margin-top: 4px; padding: 7px 18px; border-radius: 999px;
    border: 1px solid ${pal.border}; background: ${pal.surface}; color: ${pal.accent};
    font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .acct-card { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 14px; text-align: center; }
  .acct-av {
    width: 58px; height: 58px; border-radius: 50%;
    background: #2f6bea; color: #fff;
    font-size: 24px; font-weight: 700; display: flex; align-items: center; justify-content: center;
  }
  .acct-manage {
    padding: 7px 18px; border-radius: 999px; border: 1px solid ${pal.border};
    background: transparent; color: ${pal.accent}; font-size: 12.5px; font-weight: 600; cursor: pointer;
  }
  .acct-manage:hover { background: ${pal.hover}; }
</style></head><body><div class="shell">`;

    const commonScript = `<script>
  const api = window.gridApi;
  function act(cmd, arg) {
    if (api && api.popupExec) {
      api.popupExec({ cmd, arg });
    }
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') act('close');
  });
</script></div></body></html>`;

    if (kind === 'apps') {
      const items = data.quickLinks || [];
      const favHtml = items
        .slice(0, 9)
        .map(
          (l) =>
            `<button class="app-cell" onclick="act('navigate', ${JSON.stringify(l.url).replace(/"/g, '&quot;')})">${getGoogleAppSvg(l.id, l.label, l.color)}<span>${l.label}</span></button>`
        )
        .join('');
      const moreHtml = items
        .slice(9)
        .map(
          (l) =>
            `<button class="app-cell" onclick="act('navigate', ${JSON.stringify(l.url).replace(/"/g, '&quot;')})">${getGoogleAppSvg(l.id, l.label, l.color)}<span>${l.label}</span></button>`
        )
        .join('');

      return `${commonHead}
        <div class="scroll-body">
          <div class="sec-title">Your Favorites</div>
          <div class="apps-grid">${favHtml}</div>
          ${moreHtml ? `<div class="sec-title">More Google Apps</div><div class="apps-grid">${moreHtml}</div>` : ''}
          <button class="more-google-btn" onclick="act('navigate', 'https://about.google/products/')">More from Google</button>
        </div>
      ${commonScript}`;
    }

    if (kind === 'omnibox') {
      const rows = this.omniboxItems
        .map((item, idx) => {
          const ico = item.kind === 'bookmark' ? '★' : item.kind === 'history' ? '🕒' : item.kind === 'url' ? '🌐' : '🔍';
          const bgStyle = idx === this.omniboxSelectedIdx ? `background:${pal.hover};` : '';
          const escUrl = JSON.stringify(item.url).replace(/"/g, '&quot;');
          const escLbl = item.label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          const escSub = (item.sublabel || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          return `<button class="row-btn" style="padding:7px 12px;${bgStyle}" onmousedown="event.preventDefault();act('omniboxPick', ${escUrl})">
            <span class="row-left" style="gap:9px;overflow:hidden">
              <span class="row-ico">${ico}</span>
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escLbl}</span>
            </span>
            ${escSub ? `<span class="row-hint" style="max-width:140px;overflow:hidden;text-overflow:ellipsis">${escSub}</span>` : ''}
          </button>`;
        })
        .join('');
      return `${commonHead}
        <div class="scroll-body" style="padding:4px 0;gap:1px">${rows}</div>
      ${commonScript}`;
    }

    if (kind === 'extensions') {
      const exts = data.extensions || [];
      const extRows =
        exts.length === 0
          ? `<div style="padding:18px 10px;text-align:center;font-size:12px;color:${pal.muted}">No extensions installed yet.<br/>Click Manage extensions below to Load unpacked or install from Chrome Web Store.</div>`
          : exts
              .map((ext) => {
                const pinned = ext.pinned !== false;
                const escPath = JSON.stringify(ext.path).replace(/"/g, '&quot;');
                const iconEl = ext.iconDataUrl
                  ? `<img src="${ext.iconDataUrl}" style="width:18px;height:18px;border-radius:4px;object-fit:cover"/>`
                  : `<span style="width:18px;height:18px;border-radius:4px;background:${pal.pillBg};color:${pal.pillText};display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700">${(ext.name || 'E').slice(0, 1).toUpperCase()}</span>`;
                return `<div class="row-btn" style="padding:7px 10px;cursor:default">
                  <button style="border:0;background:transparent;color:inherit;display:flex;align-items:center;gap:9px;flex:1;min-width:0;cursor:pointer;text-align:left;font-size:12px" onclick="act('extPopup', ${escPath})">
                    ${iconEl}
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ext.name}</span>
                  </button>
                  <div style="display:inline-flex;align-items:center;gap:4px">
                    <button class="circle-btn" title="${pinned ? 'Unpin from toolbar' : 'Pin to toolbar'}" style="width:24px;height:24px;font-size:11px;${pinned ? `color:${pal.accent}` : `opacity:0.5`}" onclick="act('extPin', ${escPath})">📌</button>
                    <button class="circle-btn" title="Details" style="width:24px;height:24px;font-size:12px" onclick="act('navigate', 'cybercore://extensions')">⋮</button>
                  </div>
                </div>`;
              })
              .join('');

      return `${commonHead}
        <div class="scroll-body">
          <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 6px 2px">
            <span style="font-size:14px;font-weight:600">Extensions</span>
            <button class="foot-btn" style="padding:2px 6px" onclick="act('close')">✕</button>
          </div>
          <div style="font-size:11px;color:${pal.muted};padding:0 6px 4px">Loaded Chrome Manifest extensions</div>
          <div class="group-card">${extRows}</div>
        </div>
        <div class="footer-bar">
          <button class="foot-btn" style="width:100%;justify-content:flex-start" onclick="act('navigate', 'cybercore://extensions')">⚙ Manage extensions</button>
        </div>
      ${commonScript}`;
    }

    if (kind === 'translate') {
      const slotId = data.selectedSlotId || 1;
      const curLang = this.gridManager.getSlotTranslateLang(slotId);
      const targetLang = data.translateTargetLang || 'bn';
      const alwaysEn = Boolean(data.translateAlwaysEnglish);
      const langs = [
        { code: 'bn', label: 'Bangla (বাংলা)' },
        { code: 'hi', label: 'Hindi (हिन्दी)' },
        { code: 'ar', label: 'Arabic (العربية)' },
        { code: 'ur', label: 'Urdu (اردو)' },
        { code: 'es', label: 'Spanish' },
        { code: 'fr', label: 'French' },
        { code: 'de', label: 'German' },
        { code: 'ja', label: 'Japanese' },
        { code: 'ko', label: 'Korean' },
        { code: 'zh-CN', label: 'Chinese' },
        { code: 'pt', label: 'Portuguese' },
        { code: 'ru', label: 'Russian' },
        { code: 'tr', label: 'Turkish' },
        { code: 'id', label: 'Indonesian' }
      ];
      const activeLangLabel = langs.find((l) => l.code === targetLang)?.label || 'Bangla (বাংলা)';
      const selOpts = langs
        .map((l) => `<option value="${l.code}" ${targetLang === l.code ? 'selected' : ''}>${l.label}</option>`)
        .join('');
      const isOrig = curLang === '__original__';
      return `${commonHead}
        <div class="scroll-body" style="padding:14px;gap:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:14px;">
              ${getGoogleAppSvg('translate').replace('width="28" height="28"', 'width="20" height="20"')}
              <span>Google Translate</span>
            </div>
            <button onclick="act('close')" style="border:0;background:none;color:${pal.muted};cursor:pointer;font-size:16px;line-height:1;">×</button>
          </div>
          <div style="display:flex;gap:8px;">
            <button onclick="act('translateLang', '__original__')" style="flex:1;padding:8px 10px;border-radius:9px;border:1px solid ${isOrig ? pal.accent : pal.border};background:${isOrig ? pal.pillBg : pal.surface};color:${isOrig ? pal.pillText : pal.text};font-size:12.5px;font-weight:600;cursor:pointer;">English (Original)</button>
            <button onclick="act('translateLang', '${targetLang}')" style="flex:1;padding:8px 10px;border-radius:9px;border:1px solid ${!isOrig ? pal.accent : pal.border};background:${!isOrig ? pal.pillBg : pal.surface};color:${!isOrig ? pal.pillText : pal.text};font-size:12.5px;font-weight:600;cursor:pointer;">${activeLangLabel}</button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="font-size:12px;color:${pal.muted};white-space:nowrap;">More languages:</span>
            <select onchange="act('translateLang', this.value)" style="flex:1;height:32px;border-radius:8px;border:1px solid ${pal.border};background:${pal.surface};color:${pal.text};padding:0 8px;font-size:12.5px;outline:none;">${selOpts}</select>
          </div>
          <div class="group-card" style="width:100%;">
            <button class="row-btn" onclick="act('translateAlways')"><span>Always translate English</span><span class="row-hint">${alwaysEn ? '✓ On' : 'Off'}</span></button>
            <button class="row-btn" onclick="act('translateNeverSite')"><span>Never translate this site</span></button>
            <button class="row-btn" onclick="act('navigate', 'cybercore://settings#languages')"><span>Open language settings</span></button>
          </div>
        </div>
      ${commonScript}`;
    }

    if (kind === 'account') {
      const escHtml = (v: string): string =>
        String(v || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      const { accounts, activeEmail } = this.gridManager.getActiveGoogleAccounts();
      const active =
        accounts.find((a) => a.email.toLowerCase() === activeEmail.toLowerCase()) || accounts[0] || null;

      if (!active) {
        return `${commonHead}
          <div class="scroll-body acct-card">
            <div style="font-size:11.5px;color:${pal.muted};">${isIsolated ? `Isolated Tab #${data.selectedSlotId} Session` : 'Shared Browser Session'}</div>
            <div class="acct-av">P</div>
            <div style="font-size:17px;font-weight:600;">Guest</div>
            <div style="font-size:12px;color:${pal.muted};margin-top:-6px;">Not signed in to Google</div>
            <button class="acct-manage" onclick="act('navigate', 'https://accounts.google.com/ServiceLogin')">Sign in with Google</button>
            <div class="group-card" style="width:100%;">
              <button class="row-btn" onclick="act('toggleSession')"><span>Session: ${isIsolated ? 'Isolated Per-Tab' : 'Shared Login'}</span><span class="row-hint">Switch</span></button>
            </div>
            <div style="font-size:11px;color:${pal.muted};display:flex;gap:10px;">
              <span style="cursor:pointer" onclick="act('navigate', 'https://policies.google.com/privacy')">Privacy Policy</span>
              <span>•</span>
              <span style="cursor:pointer" onclick="act('navigate', 'https://policies.google.com/terms')">Terms of Service</span>
            </div>
          </div>
        ${commonScript}`;
      }

      const initial = escHtml((active.name || active.email || 'U').charAt(0).toUpperCase());
      const avatarHtml = active.avatarUrl
        ? `<div class="acct-av" style="overflow:hidden;padding:0;"><img src="${escHtml(active.avatarUrl)}" alt="${initial}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" /></div>`
        : `<div class="acct-av">${initial}</div>`;
      const switcherRows = accounts
        .map((acct) => {
          const isCurrent = acct.email.toLowerCase() === active.email.toLowerCase();
          const acctInit = escHtml((acct.name || acct.email || 'U').charAt(0).toUpperCase());
          const miniAv = acct.avatarUrl
            ? `<img src="${escHtml(acct.avatarUrl)}" alt="${acctInit}" style="width:24px;height:24px;border-radius:50%;object-fit:cover;flex-shrink:0;" />`
            : `<span style="width:24px;height:24px;border-radius:50%;background:${pal.accent};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;flex-shrink:0;">${acctInit}</span>`;
          return `<button class="row-btn" onclick="act('switchAccount', '${escHtml(acct.email)}')" style="gap:10px;">
            ${miniAv}
            <span style="flex:1;min-width:0;text-align:left;">
              <span style="display:block;font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(acct.name)}</span>
              <span style="display:block;font-size:11px;color:${pal.muted};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escHtml(acct.email)}</span>
            </span>
            <span class="row-hint">${isCurrent ? '✓ Active' : 'Switch'}</span>
          </button>`;
        })
        .join('');

      return `${commonHead}
        <div class="scroll-body acct-card">
          <div style="font-size:11.5px;color:${pal.muted};">${isIsolated ? `Isolated Tab #${data.selectedSlotId} Session` : 'Shared Browser Session'}</div>
          ${avatarHtml}
          <div style="font-size:16.5px;font-weight:600;">${escHtml(active.name)}</div>
          <div style="font-size:12px;color:${pal.muted};margin-top:-7px;">${escHtml(active.email)}</div>
          <button class="acct-manage" onclick="act('navigate', 'https://myaccount.google.com/?authuser=${active.authUser}')">Manage your Google Account</button>
          <div class="group-card" style="width:100%;">
            ${switcherRows}
            <button class="row-btn" onclick="act('navigate', 'https://accounts.google.com/AddSession')"><span>+ Add another account</span></button>
            <button class="row-btn" onclick="act('toggleSession')"><span>Session: ${isIsolated ? 'Isolated Per-Tab' : 'Shared Login'}</span><span class="row-hint">Switch</span></button>
            <button class="row-btn" onclick="act('navigate', 'https://accounts.google.com/Logout')"><span>Sign out of all accounts</span></button>
          </div>
          <div style="font-size:11px;color:${pal.muted};display:flex;gap:10px;">
            <span style="cursor:pointer" onclick="act('navigate', 'https://policies.google.com/privacy')">Privacy Policy</span>
            <span>•</span>
            <span style="cursor:pointer" onclick="act('navigate', 'https://policies.google.com/terms')">Terms of Service</span>
          </div>
        </div>
      ${commonScript}`;
    }

    // Default: Chrome-exact 3-Dot Menu
    const icons: Record<string, string> = {
      tab: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 9v6M9 12h6"/>',
      window: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/>',
      incognito: '<path d="M3 11h18M6.5 11 8 5.5h8l1.5 5.5"/><circle cx="7.5" cy="16.5" r="2.8"/><circle cx="16.5" cy="16.5" r="2.8"/><path d="M10.3 16a2 2 0 0 1 3.4 0"/>',
      key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.3 11.7 8.2-8.2M16 7l3 3"/>',
      history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.4M3.5 4v4.4h4.4M12 7.5V12l3 2"/>',
      download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 20h14"/>',
      star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.700l5.9-.8Z"/>',
      grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
      puzzle: '<path d="M9 5a2 2 0 1 1 4 0v1.500h4A1.5 1.5 0 0 1 18.5 8v3.500H20a2 2 0 1 1 0 4h-1.500V19a1.5 1.5 0 0 1-1.5 1.500h-4V19a2 2 0 1 0-4 0v1.500H5.500A1.5 1.5 0 0 1 4 19v-4h1a2 2 0 1 0 0-4H4V8a1.5 1.5 0 0 1 1.5-1.500H9Z"/>',
      trash: '<path d="M4 6.500h16M9 6.500V4h6v2.500M6 6.5 7 20h10l1-13.500M10 10.500v6M14 10.500v6"/>',
      zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
      print: '<path d="M7 8V3.500h10V8M7 17H4V9.500A1.5 1.5 0 0 1 5.5 8h13A1.5 1.5 0 0 1 20 9.500V17h-3M7 14h10v6.500H7z"/>',
      find: '<path d="M4 6h16M4 12h7M4 18h6"/><circle cx="16" cy="15" r="3.5"/><path d="m21 20-2.5-2.5"/>',
      translate: '<path d="M3.5 6h10M8.5 3.500V6c0 4-2 7-5 8.500M6 9.500c1 2.5 3.5 4.5 6 5M11.5 20.500l4.5-10 4.5 10M13 17.500h6"/>',
      spark: '<path d="M12 3c.5 5 4 8.5 9 9-5 .5-8.5 4-9 9-.5-5-4-8.5-9-9 5-.5 8.5-4 9-9Z"/>',
      tools: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
      brush: '<path d="M4 20c3 0 5-1 5-3.500A2.5 2.5 0 0 0 6.5 14C4.5 14 5 17.5 4 20ZM9.5 14 19 4.500a1.4 1.4 0 0 1 2 2L11.5 16"/>',
      chart: '<path d="M4 20h16M7 16v-4M12 16V6M17 16v-7"/>',
      code: '<path d="m8 8-4.5 4L8 16M16 8l4.5 4L16 16M13.5 5l-3 14"/>',
      camera: '<path d="M4 8.500A1.5 1.5 0 0 1 5.5 7H8l1.5-2.500h5L16 7h2.500A1.5 1.5 0 0 1 20 8.500v9a1.5 1.5 0 0 1-1.5 1.500h-13A1.5 1.5 0 0 1 4 17.500Z"/><circle cx="12" cy="13" r="3.5"/>',
      dock: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 16h2M11 16h2M15 16h2"/>',
      globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.500c5 5 5 12 0 17-5-5-5-12 0-17Z"/>',
      people: '<circle cx="9" cy="8.5" r="3.5"/><path d="M3 19.500c0-3.5 2.5-5.5 6-5.500s6 2 6 5.500M16 5.500a3.5 3.5 0 0 1 0 6M18 14.500c2 .8 3 2.5 3 5"/>',
      command: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m7 10 2.5 2L7 14M12 14h5"/>',
      flask: '<path d="M9 3.500h6M10 3.500V9l-5 9a1.7 1.7 0 0 0 1.5 2.500h11A1.7 1.7 0 0 0 19 18l-5-9V3.500M7.5 15h9"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2.2 2.200M16.2 16.200l2.2 2.200M5.6 18.400l2.2-2.200M16.2 7.800l2.2-2.2"/>',
      info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
      exit: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>'
    };
    const svg = (name: string) => `<svg viewBox="0 0 24 24">${icons[name]}</svg>`;
    const row = (icon: string, label: string, onclick: string, hint = '') =>
      `<button class="m-row" onclick="${onclick}">${svg(icon)}<span>${label}</span>${hint ? `<small>${hint}</small>` : ''}</button>`;
    const into = (icon: string, label: string, page: string) =>
      `<button class="m-row" data-fly="${page}" aria-haspopup="menu">${svg(icon)}<span>${label}</span><svg class="go" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>`;
    const sep = '<div class="m-sep"></div>';
    const paneCount = Math.min(data.paneCount ?? MAX_PANES, data.cols * data.rows);
    const nums = Array.from(
      { length: MAX_PANES },
      (_, i) => `<button class="${paneCount === i + 1 ? 'now' : ''}" onclick="act('gridCount', ${i + 1})">${i + 1}</button>`
    ).join('');

    return `${commonHead}
      <div id="p-main" class="m-page">
        ${row('tab', 'New tab', "act('newTab')", 'Ctrl+T')}
        ${row('window', 'New window', "act('newWindow')", 'Ctrl+N')}
        ${row('incognito', 'New Incognito window', "act('openIncognito')", 'Ctrl+Shift+N')}
        ${sep}
        <button class="m-row m-user" title="Switch between one login for all tabs and a separate login per tab" onclick="act('toggleSession')"><i>P</i><span>${isIsolated ? 'Separate login per tab' : 'One login for all tabs'}</span><small>Switch</small></button>
        ${row('key', 'Passwords and vault', "act('modal', 'vault')", 'Ctrl+Shift+L')}
        ${row('history', 'History', "act('modal', 'history')", 'Ctrl+H')}
        ${row('download', 'Downloads', "act('modal', 'downloads')", 'Ctrl+J')}
        ${row('star', 'Bookmarks and lists', "act('modal', 'bookmarks')")}
        ${into('grid', 'Multi-tab view', 'grid')}
        ${row('puzzle', 'Extensions', "act('navigate', 'cybercore://extensions')")}
        ${row('trash', "Delete this tab's browsing data", "act('clearTabData')")}
        ${sep}
        <div class="m-row m-zoom">${svg('zoom')}<span>Zoom</span>
          <button aria-label="Zoom out" onclick="act('zoom', -0.1)">−</button><b>${zoomPct}%</b><button aria-label="Zoom in" onclick="act('zoom', 0.1)">+</button>
          <button class="full" aria-label="Full page" title="Full page" onclick="act('fullscreen')"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
        </div>
        ${sep}
        ${row('print', 'Print', "act('print')", 'Ctrl+P')}
        ${row('translate', 'Translate...', "act('openTranslate')")}
        ${row('find', 'Find in page', "act('find')", 'Ctrl+F')}
        ${into('tools', 'More tools', 'tools')}
        ${sep}
        ${row('gear', 'Settings', "act('navigate', 'cybercore://settings')")}
        ${row('info', 'About PRIME X CYBERCORE', "act('navigate', 'cybercore://about')")}
        ${row('exit', 'Exit', "act('exit')")}
      </div>
      </div>

      <div id="p-tools" class="m-page fly" role="menu" aria-label="More tools">
        ${row('zoom', 'Search tabs', "act('modal', 'tabSearch')")}
        ${row('brush', 'Customize browser', "act('openCustomize')")}
        ${row('spark', 'Gemini side panel', "act('openGemini')")}
        ${row('camera', 'Save screenshot', "act('screenshot')")}
        ${sep}
        ${row('chart', 'Performance and task manager', "act('modal', 'tasks')")}
        ${row('code', 'Developer tools', "act('devTools')", 'F12')}
        ${sep}
        ${row('command', 'Command palette', "act('modal', 'palette')", 'Ctrl+K')}
        ${row('dock', 'Hidden apps', "act('modal', 'dock')", 'Ctrl+Shift+A')}
        ${row('flask', 'Hidden settings', "act('modal', 'labs')")}
        ${row('globe', 'Proxy for this tab', "act('modal', 'proxy')")}
        ${row('people', 'Workspaces', "act('modal', 'workspaces')")}
      </div>

      <div id="p-grid" class="m-page fly" role="menu" aria-label="Multi-tab view">
        <div class="m-note">How many tabs to show side by side. 1 goes back to the normal view.</div>
        <div class="m-nums">${nums}</div>
        <form class="m-own" onsubmit="event.preventDefault(); act('gridCount', Number(this.n.value))">
          <input name="n" type="number" min="1" max="${MAX_PANES}" required placeholder="Type a number, 1 to ${MAX_PANES}" aria-label="Number of tabs" /><button>Show</button>
        </form>
        ${sep}
        ${row('grid', `Show all open tabs (${data.openTabIds.length})`, "act('grid', 'auto')")}
        ${row('tools', 'Choose columns and rows', "act('modal', 'customGrid')")}
      </div>
      <script>
        // Side menus open on hover, like Chrome's. A short delay lets the pointer travel across to them.
        (() => {
          let timer = 0;
          const main = document.getElementById('p-main');
          const isOpen = () => document.querySelector('.fly.on');
          const show = (row) => {
            clearTimeout(timer);
            const fly = row && document.getElementById('p-' + row.dataset.fly);
            if (fly && fly.classList.contains('on')) return fly;
            document.querySelectorAll('.fly.on, .m-row.open').forEach((e) => e.classList.remove('on', 'open'));
            if (!fly) return null;
            row.classList.add('open');
            fly.classList.add('on');
            const top = row.getBoundingClientRect().top - 7;
            fly.style.top = Math.max(4, Math.min(top, innerHeight - fly.offsetHeight - 8)) + 'px';
            return fly;
          };
          const later = (row, ms) => { clearTimeout(timer); timer = setTimeout(() => show(row), ms); };
          main.addEventListener('pointerover', (e) => {
            const row = e.target.closest('.m-row');
            if (!row) return;
            if (row.dataset.fly) later(row, isOpen() ? 140 : 60);
            else if (isOpen()) later(null, 240);
          });
          main.addEventListener('scroll', () => show(null));
          document.querySelectorAll('.fly').forEach((f) => f.addEventListener('pointerenter', () => clearTimeout(timer)));
          document.querySelectorAll('[data-fly]').forEach((row) => row.addEventListener('click', () => show(row)));
          // The space beside the menu is see-through; a click there closes the menu
          document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.shell, .fly')) act('close'); });
          document.addEventListener('keydown', (e) => {
            const at = document.activeElement;
            const inFly = at.closest && at.closest('.fly');
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              if (at.tagName === 'INPUT') return;
              if (at.dataset && at.dataset.fly) { const f = show(at); if (f) f.querySelector('button').focus(); }
              else if (inFly) { const row = document.querySelector('.m-row.open'); show(null); if (row) row.focus(); }
              e.preventDefault();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              const list = [...(inFly || main).querySelectorAll('button')];
              const step = e.key === 'ArrowDown' ? 1 : -1;
              const n = list.indexOf(at);
              list[n < 0 ? (step > 0 ? 0 : list.length - 1) : (n + step + list.length) % list.length].focus();
              e.preventDefault();
            }
          });
        })();
      </script>
    ${commonScript}`;
  }
}
