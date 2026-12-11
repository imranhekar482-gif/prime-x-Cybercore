import { BrowserWindow, screen, session, WebContents } from 'electron';
import * as path from 'path';
import { getGoogleAppSvg } from './googleIcons';
import { AppStore } from './store';
import { GridManager } from './gridManager';

export type PopupKind = 'menu' | 'apps' | 'account' | 'extensions' | 'omnibox';

export interface OmniboxSuggestionItem {
  label: string;
  sublabel?: string;
  url: string;
  kind: 'search' | 'url' | 'history' | 'bookmark';
}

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
    dark: { bg: '#17181d', surface: '#20222a', hover: '#2c2f3a', pillBg: 'rgba(125,211,252,0.14)', pillText: '#bae6fd' }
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
        ? { width: 342, height: 618 }
        : kind === 'apps'
          ? { width: 344, height: 472 }
          : kind === 'extensions'
            ? { width: 326, height: 340 }
            : { width: 332, height: 392 };

    const winBounds = this.parentWin.getBounds();
    const display = screen.getDisplayMatching(winBounds);
    const work = display.workArea;

    const x = Math.max(
      work.x + 8,
      Math.min(work.x + work.width - dims.width - 8, winBounds.x + winBounds.width - dims.width - anchorRightOffset)
    );
    const y = Math.max(
      work.y + 8,
      Math.min(work.y + work.height - dims.height - 8, winBounds.y + anchorTopOffset)
    );

    if (this.popupWin && !this.popupWin.isDestroyed()) {
      this.popupWin.setBounds({ x: Math.round(x), y: Math.round(y), width: dims.width, height: dims.height });
      void this.popupWin.loadURL(`cybercore://popup/${kind}?t=${Date.now()}`);
      this.popupWin.show();
      this.popupWin.focus();
      return;
    }

    const popup = new BrowserWindow({
      width: dims.width,
      height: dims.height,
      x: Math.round(x),
      y: Math.round(y),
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

    popup.once('ready-to-show', () => {
      if (!popup.isDestroyed()) {
        popup.show();
        popup.focus();
      }
    });

    void popup.loadURL(`cybercore://popup/${kind}?t=${Date.now()}`);
  }

  public close(): void {
    if (this.popupWin && !this.popupWin.isDestroyed()) {
      this.popupWin.hide();
      this.popupWin.close();
    }
    this.popupWin = null;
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
  .brand-banner {
    display: flex; align-items: center; justify-content: space-between;
    padding: 6px 11px; border-radius: 9px;
    background: ${pal.pillBg}; color: ${pal.pillText};
    font-size: 11.5px; font-weight: 600;
  }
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
    background: linear-gradient(135deg, #8b5cf6, #22d3ee 55%, #34d399); color: #0b0c10;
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

    if (kind === 'account') {
      return `${commonHead}
        <div class="scroll-body acct-card">
          <div style="font-size:11.5px;color:${pal.muted};">${isIsolated ? `Isolated Tab #${data.selectedSlotId} Session` : 'Shared Browser Session'}</div>
          <div class="acct-av">P</div>
          <div style="font-size:17px;font-weight:600;">Hi, Prime User!</div>
          <button class="acct-manage" onclick="act('navigate', 'https://myaccount.google.com')">Manage your Google Account</button>
          <div class="group-card" style="width:100%;">
            <button class="row-btn" onclick="act('navigate', 'https://accounts.google.com/AddSession')"><span>+ Add another account</span></button>
            <button class="row-btn" onclick="act('navigate', 'https://one.google.com/about')"><span>Get a Google One plan</span></button>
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
    const gridPresets = [
      { c: 1, r: 1, label: '1' },
      { c: 2, r: 1, label: '2' },
      { c: 3, r: 1, label: '3' },
      { c: 2, r: 2, label: '4' },
      { c: 5, r: 1, label: '5' },
      { c: 4, r: 2, label: '8' },
      { c: 5, r: 2, label: '10' },
      { c: 5, r: 3, label: '15' }
    ];
    const gridPillsHtml = gridPresets
      .map(
        (g) =>
          `<button class="grid-pill ${data.cols === g.c && data.rows === g.r ? 'active' : ''}" onclick="act('grid', '${g.c}x${g.r}')">${g.label}</button>`
      )
      .join('');

    return `${commonHead}
      <div class="scroll-body">
        <div class="brand-banner">
          <span>PRIME X CYBERCORE™ v2.5</span>
          <span style="font-size:11px;opacity:0.85;">${isIsolated ? 'Isolated' : 'Shared'}</span>
        </div>

        <div class="quick-tiles">
          <button class="q-tile" onclick="act('newTab')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="9" x2="12" y2="15"/><line x1="9" y1="12" x2="15" y2="12"/></svg>
            <span>New tab</span>
          </button>
          <button class="q-tile" onclick="act('openIncognito')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 10H7l1.5-4.5A1.5 1.5 0 0 1 9.9 4h4.2a1.5 1.5 0 0 1 1.4 1L17 10z"/><line x1="3" y1="11.5" x2="21" y2="11.5"/><circle cx="8" cy="16.5" r="2.5"/><circle cx="16" cy="16.5" r="2.5"/></svg>
            <span>Incognito</span>
          </button>
          <button class="q-tile" onclick="act('navigate', 'cybercore://extensions')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19.4 7.85c-.05.32.06.65.29.88l1.57 1.57a2.4 2.4 0 0 1 0 3.4l-1.61 1.61a.98.98 0 0 1-.84.28c-.47-.07-.8-.48-.97-.93a2.5 2.5 0 1 0-3.21 3.22c.44.16.85.5.92.96a.98.98 0 0 1-.27.84l-1.61 1.61a2.4 2.4 0 0 1-3.41 0L8.7 19.72a1.03 1.03 0 0 0-.88-.29c-.49.07-.84.5-1.02.97a2.5 2.5 0 1 1-3.24-3.24c.47-.18.9-.53.97-1.02a1.03 1.03 0 0 0-.29-.88L2.68 13.7a2.4 2.4 0 0 1 0-3.4l1.53-1.53c.24-.24.58-.35.92-.3.51.07.87.52 1.07 1a2.5 2.5 0 1 0 3.26-3.26c-.48-.19-.93-.55-1.01-1.07-.05-.34.06-.68.3-.92l1.53-1.52a2.4 2.4 0 0 1 3.4 0l1.57 1.57c.23.23.56.34.88.29.49-.07.84-.5 1.02-.97a2.5 2.5 0 1 1 3.24 3.24c-.47.18-.9.53-.97 1.02Z"/></svg>
            <span>Extensions</span>
          </button>
        </div>

        <div class="sec-title">Your Browser</div>
        <div class="group-card">
          <button class="row-btn" onclick="act('toggleSession')">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg></span><span>PRIME USER (${isIsolated ? 'Isolated' : 'Shared'})</span></span>
            <span class="row-hint">Switch</span>
          </button>
          <button class="row-btn" onclick="act('modal', 'vault')">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span><span>Secret Vault &amp; Passwords</span></span>
            <span class="row-hint">Ctrl+Shift+L</span>
          </button>
          <button class="row-btn" onclick="act('modal', 'history')">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></span><span>History</span></span>
            <span class="row-hint">Ctrl+H</span>
          </button>
          <button class="row-btn" onclick="act('modal', 'downloads')">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span><span>Downloads</span></span>
            <span class="row-hint">Ctrl+J</span>
          </button>
          <button class="row-btn" onclick="act('modal', 'bookmarks')">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span><span>Bookmarks and lists</span></span>
            <span class="row-hint">Ctrl+Shift+B</span>
          </button>
          <div class="grid-row">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;">
              <span>Multi-Tab Grid (${data.openTabIds.length} open)</span>
              <span class="row-hint" style="cursor:pointer;color:${pal.accent}" onclick="act('grid', 'auto')">Tile Open Tabs</span>
            </div>
            <div class="grid-pills">${gridPillsHtml}</div>
          </div>
          <button class="row-btn" onclick="act('navigate', 'cybercore://extensions')">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19.4 7.85c-.05.32.06.65.29.88l1.57 1.57a2.4 2.4 0 0 1 0 3.4l-1.61 1.61a.98.98 0 0 1-.84.28c-.47-.07-.8-.48-.97-.93a2.5 2.5 0 1 0-3.21 3.22c.44.16.85.5.92.96a.98.98 0 0 1-.27.84l-1.61 1.61a2.4 2.4 0 0 1-3.41 0L8.7 19.72a1.03 1.03 0 0 0-.88-.29c-.49.07-.84.5-1.02.97a2.5 2.5 0 1 1-3.24-3.24c.47-.18.9-.53.97-1.02a1.03 1.03 0 0 0-.29-.88L2.68 13.7a2.4 2.4 0 0 1 0-3.4l1.53-1.53c.24-.24.58-.35.92-.3.51.07.87.52 1.07 1a2.5 2.5 0 1 0 3.26-3.26c-.48-.19-.93-.55-1.01-1.07-.05-.34.06-.68.3-.92l1.53-1.52a2.4 2.4 0 0 1 3.4 0l1.57 1.57c.23.23.56.34.88.29.49-.07.84-.5 1.02-.97a2.5 2.5 0 1 1 3.24 3.24c-.47.18-.9.53-.97 1.02Z"/></svg></span><span>Extensions</span></span>
            <span class="row-hint">${data.extensions.length} installed</span>
          </button>
          <button class="row-btn" onclick="act('clearTabData')">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></span><span>Delete browsing data</span></span>
            <span class="row-hint">Active Tab</span>
          </button>
        </div>

        <div class="sec-title">Tools and actions</div>
        <div class="group-card">
          <div class="zoom-row">
            <span class="row-left"><span class="row-ico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></span><span>Zoom</span></span>
            <div class="zoom-ctrls">
              <button class="circle-btn" onclick="act('zoom', -0.1)">−</button>
              <span style="min-width:40px;text-align:center;font-size:12px;">${zoomPct}%</span>
              <button class="circle-btn" onclick="act('zoom', 0.1)">+</button>
              <button class="circle-btn" title="Fullscreen" onclick="act('fullscreen')">⛶</button>
            </div>
          </div>
          <div class="sep"></div>
          <button class="row-btn" onclick="act('modal', 'palette')"><span>Command Palette</span><span class="row-hint">Ctrl+K</span></button>
          <button class="row-btn" onclick="act('modal', 'dock')"><span>Stealth App Dock</span><span class="row-hint">Ctrl+Shift+A</span></button>
          <button class="row-btn" onclick="act('print')"><span>Print</span><span class="row-hint">Ctrl+P</span></button>
          <button class="row-btn" onclick="act('openGemini')"><span>Open Gemini in Side Panel</span><span class="row-hint">✦</span></button>
          <button class="row-btn" onclick="act('translate')"><span>Translate (বাংলা / Auto)</span></button>
          <button class="row-btn" onclick="act('find')"><span>Find in page</span><span class="row-hint">Ctrl+F</span></button>
          <button class="row-btn" onclick="act('openCustomize')"><span>Customize Browser (Themes)</span><span class="row-hint">${data.theme}</span></button>
          <button class="row-btn" onclick="act('screenshot')"><span>Capture Screenshot (PNG)</span></button>
          <button class="row-btn" onclick="act('devTools')"><span>Developer Tools</span><span class="row-hint">F12</span></button>
          <button class="row-btn" onclick="act('modal', 'proxy')"><span>Tab Proxy Settings</span></button>
          <button class="row-btn" onclick="act('modal', 'workspaces')"><span>Operators &amp; Workspaces</span></button>
        </div>
      </div>

      <div class="footer-bar">
        <button class="foot-btn" onclick="act('navigate', 'cybercore://settings')">⚙ Settings</button>
        <button class="foot-btn" onclick="act('navigate', 'cybercore://about')">About v2.5</button>
        <button class="foot-btn" onclick="act('exit')">Exit</button>
      </div>
    ${commonScript}`;
  }
}
