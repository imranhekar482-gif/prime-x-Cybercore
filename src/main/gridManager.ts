import { app, BrowserWindow, clipboard, dialog, Menu, MenuItemConstructorOptions, nativeImage, screen, session, WebContentsView } from 'electron';
import { execFile } from 'child_process';
import { ElectronChromeExtensions } from 'electron-chrome-extensions';
import * as fs from 'fs';
import * as path from 'path';
import {
  DownloadEntry,
  ExtensionRecord,
  GoogleAccountInfo,
  ProxyConfig,
  SearchEngineId,
  SessionMode,
  SidePanelBoundsPayload,
  SidePanelMode,
  SlotBoundsPayload,
  SlotRuntimeState,
  WorkspacePreset
} from '../shared/types';
import { AppStore } from './store';
import { readWallpaper, readWallpaperImage } from './wallpaper';
import { renderNewTabHtml } from './newTabPage';
import {
  renderCustomizeSidePanelHtml,
  renderExtensionsPageHtml,
  renderIncognitoPageHtml,
  renderSettingsAboutHtml
} from './chromePages';
import { GithubVaultService } from './githubVault';

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36';
const FIREFOX_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0';

function isGoogleAuthHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === 'accounts.google.com' ||
    h.endsWith('.accounts.google.com') ||
    h === 'accounts.youtube.com' ||
    h === 'signin.google.com' ||
    h === 'myaccount.google.com'
  );
}

function parseUrlHost(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return '';
  }
}

interface UpdaterBridge {
  getStatus: () => {
    state: 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'unconfigured' | 'error';
    currentVersion: string;
    availableVersion?: string;
    percent?: number;
    message?: string;
  };
  check: () => Promise<UpdaterBridge['getStatus'] extends () => infer R ? R : never>;
  install: () => void;
}

function getUpdaterBridge(): UpdaterBridge | null {
  return ((globalThis as unknown as Record<string, unknown>).__cybercoreUpdaterBridge as UpdaterBridge) || null;
}

export const MAX_SLOTS = 15;
export const SHARED_PARTITION = 'persist:cybercore-shared';
const STAGGER_BATCH_SIZE = 3;
const STAGGER_DELAY_MS = 120;

interface ManagedSlot {
  slotId: number;
  partition: string;
  view: WebContentsView | null;
  /** Developer tools docked to the right of the page, like Chrome */
  devView?: WebContentsView | null;
  bounds: SlotBoundsPayload | null;
  state: SlotRuntimeState;
  extensionsLoaded: Set<string>;
}

interface SessionExtensionsShim {
  extensions?: {
    loadExtension(extPath: string, options?: { allowFileAccess?: boolean }): Promise<Electron.Extension>;
    removeExtension(id: string): void;
    getAllExtensions(): Electron.Extension[];
  };
}

export function normalizeUrlInput(rawInput: string, searchEngine: SearchEngineId = 'google'): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return 'cybercore://newtab';
  }
  if (/^(https?:\/\/|cybercore:\/\/|about:|file:\/\/|view-source:https?:\/\/)/i.test(trimmed)) {
    return trimmed;
  }
  const looksLikeDomainOrIp =
    /^localhost(:\d+)?(\/.*)?$/i.test(trimmed) ||
    /^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(trimmed) ||
    (!/\s/.test(trimmed) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i.test(trimmed));

  if (looksLikeDomainOrIp) {
    return `https://${trimmed}`;
  }
  return searchUrlFor(trimmed, searchEngine);
}

/** Address of a web search for this text */
export function searchUrlFor(text: string, searchEngine: SearchEngineId = 'google'): string {
  const q = encodeURIComponent(text.trim());
  if (searchEngine === 'duckduckgo') return `https://duckduckgo.com/?q=${q}`;
  if (searchEngine === 'bing') return `https://www.bing.com/search?q=${q}`;
  if (searchEngine === 'brave') return `https://search.brave.com/search?q=${q}`;
  if (searchEngine === 'yahoo') return `https://search.yahoo.com/search?p=${q}`;
  if (searchEngine === 'ecosia') return `https://www.ecosia.org/search?q=${q}`;
  return `https://www.google.com/search?q=${q}`;
}

import type { OpenPageIcon } from './bookmarkIcons';
import { openMiniWindow } from './miniWindow';
import { buildPageMenu, type PageMenuHost } from './pageMenu';
import { prepareMenuIcons } from './menuIcons';
import { lookupSite, type SiteInfo } from './siteLookup';

/** Columns and rows that fit this many panes */
export function gridFor(count: number): { cols: number; rows: number } {
  const n = Math.max(1, Math.min(MAX_SLOTS, Math.round(count) || 1));
  const cols = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : n === 9 ? 3 : 5;
  return { cols, rows: Math.ceil(n / cols) };
}

export interface TaskRow {
  slotId: number;
  name: string;
  memoryMb: number;
  cpu: number;
  sleeping: boolean;
}

export interface StageShot {
  x: number;
  y: number;
  width: number;
  height: number;
  image: string;
}

function loadErrorScript(host: string, code: string, light: boolean): string {
  const reasons: Record<string, string> = {
    ERR_INTERNET_DISCONNECTED: 'You are offline. Check your internet connection.',
    ERR_NAME_NOT_RESOLVED: 'This address could not be found. Check it for typing mistakes.',
    ERR_CONNECTION_REFUSED: 'The site refused to connect.',
    ERR_CONNECTION_TIMED_OUT: 'The site took too long to respond.',
    ERR_TIMED_OUT: 'The site took too long to respond.',
    ERR_PROXY_CONNECTION_FAILED: 'The proxy for this tab is not responding. Check Tab Proxy Settings.'
  };
  const data = JSON.stringify({ host, code, reason: reasons[code] || 'The page could not be loaded.', light });
  return `(() => {
    if (location.protocol !== 'chrome-error:') return;
    const d = ${data};
    document.title = d.host;
    const b = document.body;
    b.replaceChildren();
    b.style.cssText = 'margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;font-family:Segoe UI,sans-serif;background:' + (d.light ? '#f4f5f8;color:#202124' : '#1c1c1e;color:#f2f2f7');
    const add = (tag, text, css) => { const e = document.createElement(tag); e.textContent = text; e.style.cssText = css; b.append(e); return e; };
    add('h1', "Can't open " + d.host, 'margin:0;font-size:24px;font-weight:600');
    add('p', d.reason, 'margin:0;font-size:15px');
    add('p', d.code, 'margin:0;font-size:12px;opacity:.65');
    add('button', 'Try again', 'margin-top:12px;padding:10px 20px;border:0;border-radius:11px;font:600 14px Segoe UI;background:#2f6bea;color:#fff;cursor:pointer').onclick = () => location.reload();
    // Come back by itself as soon as the internet does
    addEventListener('online', () => location.reload(), { once: true });
  })()`;
}

export class GridManager {
  private win: BrowserWindow;
  private store: AppStore;
  private slots = new Map<number, ManagedSlot>();
  private webContentsToSlot = new Map<number, number>();
  private initQueue: number[] = [];
  private queueRunning = false;
  private slotInits = new Map<number, Promise<void>>();
  private overlayActive = false;
  private zoomedSlotId: number | null = null;
  private minToolbarY = 80;
  private loginHandlerAttached = false;
  private downloadAttachedSlots = new Set<number>();
  private extensionBridges = new Map<Electron.Session, ElectronChromeExtensions>();
  private sessionExtensionsLoaded = new WeakMap<Electron.Session, Set<string>>();
  private cyberProtocolSessions = new WeakSet<Electron.Session>();
  private cleanHeaderSessions = new WeakSet<Electron.Session>();
  private uaSwitchHookAttached = false;
  private sessionGoogleAccounts = new WeakMap<Electron.Session, GoogleAccountInfo[]>();
  private activeGoogleEmail = new WeakMap<Electron.Session, string>();
  private googleRefreshTimers = new WeakMap<Electron.Session, NodeJS.Timeout>();
  private slotTranslatedLang = new Map<number, string>();
  private geminiView: WebContentsView | null = null;
  private geminiPartition: string | null = null;
  private geminiBounds: SidePanelBoundsPayload | null = null;
  private sidePanelMode: SidePanelMode = 'gemini';
  private sidePanelLoadedMode: SidePanelMode | null = null;
  private auxWindows = new Set<BrowserWindow>();
  private githubVault: GithubVaultService | null = null;

  public attachGithubVault(vault: GithubVaultService): void {
    this.githubVault = vault;
  }

  public getSidePanelMode(): SidePanelMode {
    return this.sidePanelMode;
  }

  public setSidePanelMode(mode: SidePanelMode): void {
    const changed = this.sidePanelMode !== mode;
    this.sidePanelMode = mode;
    if (this.geminiView && !this.geminiView.webContents.isDestroyed()) {
      if (mode === 'customize') {
        void this.geminiView.webContents.loadURL('cybercore://customize').catch(() => undefined);
        this.sidePanelLoadedMode = 'customize';
      } else if (changed || this.sidePanelLoadedMode !== 'gemini') {
        void this.geminiView.webContents.loadURL('https://gemini.google.com').catch(() => undefined);
        this.sidePanelLoadedMode = 'gemini';
      }
    }
  }

  private tabSlide: { from: number; to: number; direction: number; base: Electron.Rectangle } | null = null;
  private tabSlideTimer: NodeJS.Timeout | null = null;
  private panelShift = 0;

  constructor(win: BrowserWindow, store: AppStore) {
    this.win = win;
    this.store = store;
    ElectronChromeExtensions.handleCRXProtocol(session.defaultSession);
    this.seedDefaultExtensions();
    this.attachProxyLoginHandler();
    setTimeout(prepareMenuIcons, 2500);
    if (this.getSessionMode() === 'shared') {
      const sharedSes = this.getSharedSession();
      this.attachCyberProtocolToSession(sharedSes);
      this.ensureExtensionBridge(sharedSes);
      void this.loadAllEnabledExtensionsIntoSession(sharedSes);
    } else {
      const selectedId = this.store.getState().selectedSlotId || 1;
      const ses = this.getSlotSession(selectedId);
      this.attachCyberProtocolToSession(ses);
      this.ensureExtensionBridge(ses);
    }
  }

  private seedDefaultExtensions(): void {
    if (this.store.getState().defaultExtensionsSeeded) return;
    const candidates = [
      path.join(process.resourcesPath || '', 'default-extensions'),
      path.join(__dirname, '..', '..', 'build', 'default-extensions')
    ];
    const baseDir = candidates.find((p) => p && fs.existsSync(p));
    if (!baseDir) return;
    for (const folder of ['chrome-remote-desktop', 'google-docs-offline']) {
      const extDir = path.resolve(baseDir, folder);
      if (fs.existsSync(path.join(extDir, 'manifest.json'))) {
        try {
          const meta = this.readExtensionManifestMeta(extDir);
          const rec: ExtensionRecord = {
            id: folder,
            name: meta.name,
            version: meta.version,
            description: meta.description,
            iconDataUrl: meta.iconDataUrl,
            popupPath: meta.popupPath,
            hasServiceWorker: meta.hasServiceWorker,
            path: extDir,
            enabled: true,
            pinned: false,
            loadedSlots: 0,
            targetSlots: 'all'
          };
          this.store.upsertExtension(rec);
        } catch {
          // Ignore if invalid
        }
      }
    }
    this.store.markDefaultExtensionsSeeded();
  }

  private attachSessionPermissions(ses: Electron.Session): void {
    const allowedPerms = new Set([
      'media',
      'mediaKeySystem',
      'clipboard-read',
      'clipboard-sanitized-write',
      'notifications',
      'fullscreen',
      'pointerLock'
    ]);
    ses.setPermissionCheckHandler((_wc, permission) => {
      if (permission === 'media') {
        return this.store.getState().voicePermissionsAllowed !== false;
      }
      return allowedPerms.has(permission);
    });
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
      if (permission === 'media') {
        callback(this.store.getState().voicePermissionsAllowed !== false);
        return;
      }
      callback(allowedPerms.has(permission));
    });
  }

  private attachCleanBrowserHeaders(ses: Electron.Session): void {
    if (ses === session.defaultSession || this.cleanHeaderSessions.has(ses)) return;
    this.cleanHeaderSessions.add(ses);

    const setHeader = (headers: Record<string, string | string[]>, name: string, value: string): void => {
      const lower = name.toLowerCase();
      for (const k of Object.keys(headers)) {
        if (k.toLowerCase() === lower) {
          delete headers[k];
        }
      }
      headers[name] = value;
    };

    const deleteHeader = (headers: Record<string, string | string[]>, name: string): void => {
      const lower = name.toLowerCase();
      for (const k of Object.keys(headers)) {
        if (k.toLowerCase() === lower) {
          delete headers[k];
        }
      }
    };

    const hasHeader = (headers: Record<string, string | string[]>, name: string): boolean => {
      const lower = name.toLowerCase();
      return Object.keys(headers).some((k) => k.toLowerCase() === lower);
    };

    if (!this.uaSwitchHookAttached) {
      this.uaSwitchHookAttached = true;
      app.on('web-contents-created', (_event, wc) => {
        if (!wc.session || !this.cleanHeaderSessions.has(wc.session)) return;
        wc.on('did-start-navigation', (_e, navUrl, _inPlace, isMainFrame) => {
          if (!isMainFrame) return;
          const host = parseUrlHost(navUrl);
          if (!host) return;
          const isAuth = isGoogleAuthHost(host);
          wc.session.setUserAgent(isAuth ? FIREFOX_UA : CHROME_UA);
          app.userAgentFallback = isAuth ? FIREFOX_UA : CHROME_UA;
        });
      });
    }

    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      const headers = { ...details.requestHeaders };
      const reqHost = parseUrlHost(details.url);
      const refHost = parseUrlHost(details.referrer);

      if (isGoogleAuthHost(reqHost) || isGoogleAuthHost(refHost)) {
        for (const k of Object.keys(headers)) {
          if (k.toLowerCase().startsWith('sec-ch-ua')) {
            delete headers[k];
          }
        }
        setHeader(headers, 'User-Agent', FIREFOX_UA);
      } else {
        setHeader(headers, 'User-Agent', CHROME_UA);
        if (hasHeader(headers, 'Sec-CH-UA')) {
          setHeader(headers, 'Sec-CH-UA', '"Not:A-Brand";v="99", "Google Chrome";v="144", "Chromium";v="144"');
        }
        if (hasHeader(headers, 'Sec-CH-UA-Full-Version-List')) {
          setHeader(
            headers,
            'Sec-CH-UA-Full-Version-List',
            '"Not:A-Brand";v="99.0.0.0", "Google Chrome";v="144.0.0.0", "Chromium";v="144.0.0.0"'
          );
        }
        if (hasHeader(headers, 'Sec-CH-UA-Mobile')) {
          setHeader(headers, 'Sec-CH-UA-Mobile', '?0');
        }
        if (hasHeader(headers, 'Sec-CH-UA-Platform')) {
          setHeader(headers, 'Sec-CH-UA-Platform', '"Windows"');
        }
      }
      deleteHeader(headers, 'X-Requested-With');
      callback({ requestHeaders: headers });
    });

    try {
      const stealthPreloadPath = path.join(__dirname, 'stealthPreload.js');
      if (fs.existsSync(stealthPreloadPath)) {
        const existing = ses.getPreloads();
        if (!existing.includes(stealthPreloadPath)) {
          ses.setPreloads([...existing, stealthPreloadPath]);
        }
      }
    } catch {
      // Ignore preload registration errors
    }
  }

  private attachCyberProtocolToSession(ses: Electron.Session): void {
    if (ses === session.defaultSession) return;
    this.attachCleanBrowserHeaders(ses);
    if (this.cyberProtocolSessions.has(ses)) return;
    this.attachSessionPermissions(ses);
    if (ses.protocol.isProtocolHandled('cybercore')) {
      this.cyberProtocolSessions.add(ses);
      return;
    }
    this.cyberProtocolSessions.add(ses);

    try {
      ses.protocol.handle('cybercore', async (request) => {
      try {
        const urlObj = new URL(request.url);
        const st = this.store.getState();
        const isApiRoute = urlObj.hostname === 'api' || urlObj.pathname.startsWith('/__api/');

        if (!isApiRoute) {
        if (urlObj.hostname === 'newtab' && urlObj.pathname === '/__wallpaper') {
          const meta = readWallpaper();
          const img = meta ? readWallpaperImage() : null;
          if (!meta || !img) return new Response(null, { status: 404 });
          return new Response(new Uint8Array(img), {
            headers: { 'content-type': meta.mime, 'cache-control': 'private, max-age=31536000, immutable' }
          });
        }

        if (urlObj.hostname === 'newtab') {
          return new Response(renderNewTabHtml(this.store), {
            headers: { 'content-type': 'text/html; charset=utf-8' }
          });
        }

        if (urlObj.hostname === 'extensions') {
          return new Response(
            renderExtensionsPageHtml({
              theme: st.theme,
              accentColor: st.accentColor,
              developerMode: st.developerMode,
              pinNewExtensions: st.pinNewExtensions !== false,
              selectedSlotId: st.selectedSlotId || 1,
              extensions: this.getExtensionStatuses()
            }),
            { headers: { 'content-type': 'text/html; charset=utf-8' } }
          );
        }

        if (urlObj.hostname === 'settings' || urlObj.hostname === 'about') {
          const rawCfg = this.githubVault?.getPublicConfig();
          const vaultCfg = rawCfg
            ? {
                configured: rawCfg.connected,
                owner: rawCfg.owner,
                repo: rawCfg.repo,
                branch: rawCfg.branch,
                folder: rawCfg.folder,
                hasToken: rawCfg.connected
              }
            : { configured: false, owner: '', repo: '', branch: 'main', folder: 'vault', hasToken: false };
          return new Response(
            renderSettingsAboutHtml({
              initialSection: urlObj.hostname === 'about' ? 'about' : 'you',
              theme: st.theme,
              accentColor: st.accentColor,
              searchEngine: st.searchEngine,
              showBookmarksBar: st.showBookmarksBar,
              voicePermissionsAllowed: st.voicePermissionsAllowed !== false,
              translateEnabled: st.translateEnabled !== false,
              translateTargetLang: st.translateTargetLang || 'bn',
              translateAlwaysEnglish: Boolean(st.translateAlwaysEnglish),
              translateNeverSites: st.translateNeverSites || [],
              sessionMode: st.sessionMode,
              appVersion: app.getVersion(),
              updateStatus: getUpdaterBridge()?.getStatus() || {
                state: 'idle',
                currentVersion: app.getVersion(),
                message: 'Up to date'
              },
              githubVault: vaultCfg,
              vaultEntries: []
            }),
            { headers: { 'content-type': 'text/html; charset=utf-8' } }
          );
        }

        if (urlObj.hostname === 'customize') {
          return new Response(
            renderCustomizeSidePanelHtml({
              theme: st.theme,
              accentColor: st.accentColor,
              showBookmarksBar: st.showBookmarksBar,
              showShortcuts: st.showShortcuts !== false,
              shortcutsCompact: Boolean(st.shortcutsCompact)
            }),
            { headers: { 'content-type': 'text/html; charset=utf-8' } }
          );
        }

        if (urlObj.hostname === 'incognito') {
          return new Response(renderIncognitoPageHtml(st.searchEngine), {
            headers: { 'content-type': 'text/html; charset=utf-8' }
          });
        }
        }

        if (isApiRoute) {
          const origin = request.headers.get('origin') || '';
          const ref = request.referrer || '';
          if (request.method === 'OPTIONS') {
            return new Response(null, {
              status: 204,
              headers: {
                'access-control-allow-origin': origin.startsWith('cybercore://') ? origin : '*',
                'access-control-allow-methods': 'GET, POST, OPTIONS',
                'access-control-allow-headers': 'content-type'
              }
            });
          }
          const externalOrigin = Boolean(origin && !origin.startsWith('cybercore://') && origin !== 'null');
          const externalRef = Boolean(ref && !ref.startsWith('cybercore://'));
          if (externalOrigin || externalRef) {
            return new Response('Forbidden', { status: 403 });
          }
          const apiPath = urlObj.pathname.startsWith('/__api/')
            ? urlObj.pathname.slice('/__api'.length)
            : urlObj.pathname;

          const innerRes = await (async (): Promise<Response> => {
            if ((apiPath === '/site-lookup' || apiPath === '/preconnect') && request.method === 'POST') {
              const { text } = JSON.parse((await request.text()) || '{}') as { text?: string };
              if (apiPath === '/preconnect') this.preconnect(text || '');
              const info = apiPath === '/site-lookup' ? await this.lookupSite(text || '') : null;
              return new Response(JSON.stringify(info), {
                headers: { 'content-type': 'application/json; charset=utf-8' }
              });
            }
            if (apiPath === '/shortcuts' && request.method === 'POST') {
            const rawBody = await request.text();
            const body = JSON.parse(rawBody || '{}') as {
              action?: string;
              id?: string;
              ids?: string[];
              title?: string;
              url?: string;
              icon?: string;
            };
            let updated = this.store.getNewTabShortcuts();
            if (body.action === 'add' && body.url) {
              updated = this.store.addNewTabShortcut(body.title || '', body.url, body.icon);
            } else if (body.action === 'update' && body.id) {
              updated = this.store.updateNewTabShortcut(body.id, body.title || '', body.url || '', body.icon);
            } else if (body.action === 'remove' && body.id) {
              updated = this.store.removeNewTabShortcut(body.id);
            } else if (body.action === 'reorder' && Array.isArray(body.ids)) {
              updated = this.store.reorderNewTabShortcuts(body.ids);
            }
            if (!this.win.isDestroyed()) {
              this.win.webContents.send('ui:shortcutsUpdated', updated);
            }
            return new Response(JSON.stringify(updated), {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if ((apiPath === '/open-customize' || apiPath === '/open-customize-panel') && request.method === 'POST') {
            this.setSidePanelMode('customize');
            if (!this.win.isDestroyed()) {
              this.win.webContents.send('ui:openSidePanel', { mode: 'customize' });
            }
            return new Response('{"ok":true}', {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/open-labs' && request.method === 'POST') {
            if (!this.win.isDestroyed()) this.win.webContents.send('ui:openModalKind', 'labs');
            return new Response('{"ok":true}', {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/open-gemini' && request.method === 'POST') {
            this.setSidePanelMode('gemini');
            if (!this.win.isDestroyed()) {
              this.win.webContents.send('ui:openSidePanel', { mode: 'gemini' });
            }
            return new Response('{"ok":true}', {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/voice-listen' && request.method === 'POST') {
            if (this.store.getState().voicePermissionsAllowed === false) {
              return new Response(JSON.stringify({ ok: false, error: 'Voice permissions disabled in Settings' }), {
                headers: { 'content-type': 'application/json; charset=utf-8' }
              });
            }
            const text = await this.captureWindowsSpeech();
            return new Response(JSON.stringify({ ok: Boolean(text), text }), {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/ai-ask' && request.method === 'POST') {
            const body = JSON.parse((await request.text()) || '{}') as { q?: string };
            const query = (body.q || '').trim();
            if (!query) {
              return new Response(JSON.stringify({ ok: false, error: 'Empty question' }), {
                headers: { 'content-type': 'application/json; charset=utf-8' }
              });
            }
            const ans = await this.answerInlineAiQuery(ses, query);
            return new Response(JSON.stringify(ans), {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/suggest' && request.method === 'POST') {
            const body = JSON.parse((await request.text()) || '{}') as { q?: string };
            const q = (body.q || '').trim();
            let suggestions: string[] = [];
            if (q) {
              try {
                const resp = await ses.fetch(
                  `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(q)}`,
                  { headers: { 'User-Agent': CHROME_UA } }
                );
                if (resp.ok) {
                  const parsed = (await resp.json()) as [string, string[]];
                  if (Array.isArray(parsed?.[1])) {
                    suggestions = parsed[1].slice(0, 7);
                  }
                }
              } catch {
                // Ignore suggest errors
              }
            }
            return new Response(JSON.stringify({ suggestions }), {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/customize' && request.method === 'POST') {
            const body = JSON.parse((await request.text()) || '{}') as {
              theme?: 'dark' | 'light' | 'midnight' | 'emerald' | 'crimson';
              accentColor?: string;
              showBookmarksBar?: boolean;
              showShortcuts?: boolean;
              shortcutsCompact?: boolean;
            };
            if (body.theme) this.store.setTheme(body.theme);
            if (body.accentColor) this.store.setAccentColor(body.accentColor);
            if (typeof body.showBookmarksBar === 'boolean') this.store.setShowBookmarksBar(body.showBookmarksBar);
            if (typeof body.showShortcuts === 'boolean') this.store.setShowShortcuts(body.showShortcuts);
            if (typeof body.shortcutsCompact === 'boolean') this.store.setShortcutsCompact(body.shortcutsCompact);
            this.refreshOpenNewTabs();
            if (!this.win.isDestroyed()) {
              this.win.webContents.send('ui:configRefresh');
            }
            return new Response('{"ok":true}', {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/extensions' && request.method === 'POST') {
            const body = JSON.parse((await request.text()) || '{}') as {
              action?: string;
              path?: string;
              value?: boolean;
              enabled?: boolean;
              pinned?: boolean;
              target?: 'all' | number;
            };
            let result: Record<string, unknown> = { ok: true };
            if (body.action === 'dev-mode') {
              this.store.setDeveloperMode(Boolean(body.value));
              result = { developerMode: this.store.getState().developerMode };
            } else if (body.action === 'pin-new') {
              this.store.setPinNewExtensions(Boolean(body.value));
              result = { pinNewExtensions: this.store.getState().pinNewExtensions !== false };
            } else if (body.action === 'pin' && body.path) {
              this.store.toggleExtensionPin(body.path, body.pinned);
              result = { extensions: this.getExtensionStatuses() };
            } else if (body.action === 'toggle' && body.path) {
              const exts = await this.toggleExtensionEnabled(body.path, Boolean(body.enabled));
              result = { extensions: exts };
            } else if (body.action === 'reload' && body.path) {
              const exts = await this.reloadExtension(body.path);
              result = { extensions: exts };
            } else if (body.action === 'remove' && body.path) {
              const exts = this.removeExtension(body.path);
              result = { extensions: exts };
            } else if (body.action === 'update-all') {
              for (const ext of [...this.store.getExtensions()]) {
                await this.reloadExtension(ext.path);
              }
              result = { extensions: this.getExtensionStatuses() };
            } else if (body.action === 'popup' && body.path) {
              const slotId = this.store.getState().selectedSlotId || 1;
              await this.openExtensionPopup(slotId, body.path, false);
              result = { ok: true };
            } else if (body.action === 'pick-and-add') {
              const picked = await dialog.showOpenDialog(this.win, {
                title: 'Select One or More Unpacked Chrome Extension Folders',
                properties: ['openDirectory', 'multiSelections']
              });
              if (!picked.canceled && picked.filePaths.length > 0) {
                let lastAdded = null;
                const errors: string[] = [];
                for (const dir of picked.filePaths) {
                  try {
                    lastAdded = await this.addAndLoadExtension(dir, body.target || 'all');
                  } catch (e) {
                    errors.push(e instanceof Error ? e.message : String(e));
                  }
                }
                result = {
                  added: lastAdded,
                  ...(errors.length > 0 ? { error: errors.join('; ') } : {}),
                  extensions: this.getExtensionStatuses()
                };
              }
            } else if (body.action === 'pack') {
              const picked = await dialog.showOpenDialog(this.win, {
                title: 'Select Extension Folder to Pack (.zip)',
                properties: ['openDirectory']
              });
              if (!picked.canceled && picked.filePaths.length > 0) {
                const srcDir = path.resolve(picked.filePaths[0]);
                const saveTo = await dialog.showSaveDialog(this.win, {
                  title: 'Save Packed Extension Archive',
                  defaultPath: `${path.basename(srcDir)}.zip`
                });
                if (!saveTo.canceled && saveTo.filePath) {
                  await new Promise<void>((resolve, reject) => {
                    execFile(
                      'powershell.exe',
                      [
                        '-NoProfile',
                        '-Command',
                        `Compress-Archive -Path '${srcDir.replace(/'/g, "''")}\\*' -DestinationPath '${saveTo.filePath!.replace(/'/g, "''")}' -Force`
                      ],
                      (err) => (err ? reject(err) : resolve())
                    );
                  });
                  result = { message: `Packed extension to ${path.basename(saveTo.filePath)}` };
                }
              }
            }
            if (!this.win.isDestroyed()) {
              this.win.webContents.send('ui:configRefresh');
            }
            return new Response(JSON.stringify(result), {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/settings' && request.method === 'POST') {
            const body = JSON.parse((await request.text()) || '{}') as { action?: string; value?: unknown };
            if (body.action === 'session-mode' && (body.value === 'shared' || body.value === 'isolated')) {
              await this.setSessionMode(body.value);
            } else if (body.action === 'open-incognito') {
              this.openIncognitoWindow();
            } else if (body.action === 'open-gemini') {
              this.setSidePanelMode('gemini');
              if (!this.win.isDestroyed()) this.win.webContents.send('ui:openSidePanel', { mode: 'gemini' });
            } else if (body.action === 'bookmarks-bar') {
              this.store.setShowBookmarksBar(Boolean(body.value));
            } else if (body.action === 'search-engine' && typeof body.value === 'string') {
              this.store.setSearchEngine(body.value as SearchEngineId);
              this.refreshOpenNewTabs();
            } else if (body.action === 'voice-perm') {
              this.store.setVoicePermissionsAllowed(Boolean(body.value));
            } else if (body.action === 'translate-enabled') {
              this.store.setTranslateEnabled(Boolean(body.value));
            } else if (body.action === 'translate-lang' && typeof body.value === 'string') {
              this.store.setTranslateTargetLang(body.value);
            } else if (body.action === 'translate-always') {
              this.store.setTranslateAlwaysEnglish(Boolean(body.value));
            } else if (body.action === 'translate-never-remove' && typeof body.value === 'string') {
              const list = this.store.removeTranslateNeverSite(body.value);
              return new Response(JSON.stringify({ ok: true, translateNeverSites: list }), {
                headers: { 'content-type': 'application/json; charset=utf-8' }
              });
            } else if (body.action === 'clear-history') {
              for (const id of this.store.getState().openTabIds) {
                this.store.clearSlotHistory(id);
              }
            } else if (body.action === 'clear-cache') {
              for (const s of this.getActiveSessions()) {
                await s.clearCache();
                await s.clearStorageData({ storages: ['cookies', 'localstorage', 'cachestorage', 'serviceworkers'] });
              }
            }
            if (!this.win.isDestroyed()) {
              this.win.webContents.send('ui:configRefresh');
            }
            return new Response('{"ok":true}', {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }

          if (apiPath === '/github-vault' && request.method === 'POST') {
            if (!this.githubVault) {
              return new Response(JSON.stringify({ error: 'Vault service unavailable' }), {
                headers: { 'content-type': 'application/json; charset=utf-8' }
              });
            }
            try {
              const body = JSON.parse((await request.text()) || '{}') as {
                action?: string;
                owner?: string;
                repo?: string;
                branch?: string;
                folder?: string;
                token?: string;
              };
              if (body.action === 'save') {
                const rawCfg = this.githubVault.saveConfig({
                  owner: body.owner || '',
                  repo: body.repo || '',
                  branch: body.branch || 'main',
                  folder: body.folder || 'vault',
                  token: body.token
                });
                const config = {
                  configured: rawCfg.connected,
                  owner: rawCfg.owner,
                  repo: rawCfg.repo,
                  branch: rawCfg.branch,
                  folder: rawCfg.folder,
                  hasToken: rawCfg.connected
                };
                const entries = await this.githubVault.listEntries().catch(() => []);
                return new Response(JSON.stringify({ config, entries }), {
                  headers: { 'content-type': 'application/json; charset=utf-8' }
                });
              }
              if (body.action === 'clear') {
                this.githubVault.clearConfig();
                return new Response(JSON.stringify({ ok: true }), {
                  headers: { 'content-type': 'application/json; charset=utf-8' }
                });
              }
              if (body.action === 'list') {
                const entries = await this.githubVault.listEntries();
                return new Response(JSON.stringify({ entries }), {
                  headers: { 'content-type': 'application/json; charset=utf-8' }
                });
              }
              if (body.action === 'upload-file') {
                const res = await dialog.showOpenDialog(this.win, {
                  title: 'Select File to Upload to Cloud Vault',
                  properties: ['openFile', 'multiSelections']
                });
                if (res.canceled || res.filePaths.length === 0) {
                  return new Response(JSON.stringify({ message: 'Cancelled' }), {
                    headers: { 'content-type': 'application/json; charset=utf-8' }
                  });
                }
                for (const fp of res.filePaths) {
                  await this.githubVault.uploadLocalFile(fp);
                }
                const entries = await this.githubVault.listEntries().catch(() => []);
                return new Response(
                  JSON.stringify({ message: `Uploaded ${res.filePaths.length} file(s)`, entries }),
                  { headers: { 'content-type': 'application/json; charset=utf-8' } }
                );
              }
              if (body.action === 'upload-folder') {
                const res = await dialog.showOpenDialog(this.win, {
                  title: 'Select Folder to Upload to Cloud Vault',
                  properties: ['openDirectory']
                });
                if (res.canceled || res.filePaths.length === 0) {
                  return new Response(JSON.stringify({ message: 'Cancelled' }), {
                    headers: { 'content-type': 'application/json; charset=utf-8' }
                  });
                }
                const summary = await this.githubVault.uploadLocalFolder(res.filePaths[0]);
                const entries = await this.githubVault.listEntries().catch(() => []);
                return new Response(
                  JSON.stringify({
                    message: `Uploaded ${summary.uploaded} file(s) from folder`,
                    entries
                  }),
                  { headers: { 'content-type': 'application/json; charset=utf-8' } }
                );
              }
            } catch (err) {
              return new Response(
                JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
                { headers: { 'content-type': 'application/json; charset=utf-8' } }
              );
            }
          }

          if (apiPath === '/updates' && request.method === 'POST') {
            const body = JSON.parse((await request.text()) || '{}') as { action?: string };
            const bridge = getUpdaterBridge();
            if (body.action === 'install') {
              bridge?.install();
              return new Response(
                JSON.stringify({
                  status: bridge?.getStatus() || { state: 'idle', currentVersion: app.getVersion() }
                }),
                { headers: { 'content-type': 'application/json; charset=utf-8' } }
              );
            }
            const status = bridge
              ? await bridge.check()
              : { state: 'up-to-date' as const, currentVersion: app.getVersion(), message: 'Up to date' };
            return new Response(JSON.stringify({ status }), {
              headers: { 'content-type': 'application/json; charset=utf-8' }
            });
          }
          return new Response('Not Found', { status: 404 });
          })();
          if (origin.startsWith('cybercore://')) {
            innerRes.headers.set('access-control-allow-origin', origin);
          }
          return innerRes;
        }
      } catch {
        // Ignore malformed requests
      }
      return new Response('Not Found', { status: 404 });
      });
    } catch {
      // Ignore if protocol was already registered
    }
  }

  public getSessionMode(): SessionMode {
    return this.store.getState().sessionMode || 'isolated';
  }

  public getSharedSession(): Electron.Session {
    return session.fromPartition(SHARED_PARTITION);
  }

  public getPartitionName(slotId: number): string {
    if (this.getSessionMode() === 'shared') {
      return SHARED_PARTITION;
    }
    return `persist:slot-${slotId}`;
  }

  private getSlotSession(slotId: number): Electron.Session {
    return session.fromPartition(this.getPartitionName(slotId));
  }

  public getActiveSessions(): Electron.Session[] {
    if (this.getSessionMode() === 'shared') {
      return [this.getSharedSession()];
    }
    const seen = new Set<Electron.Session>();
    for (const slot of this.slots.values()) {
      if (slot.state.isInitialized) {
        seen.add(this.getSlotSession(slot.slotId));
      }
    }
    if (seen.size === 0) {
      seen.add(this.getSlotSession(1));
    }
    return Array.from(seen);
  }

  private getLoadedSetForSession(ses: Electron.Session): Set<string> {
    let set = this.sessionExtensionsLoaded.get(ses);
    if (!set) {
      set = new Set<string>();
      this.sessionExtensionsLoaded.set(ses, set);
    }
    return set;
  }

  private ensureExtensionBridge(ses: Electron.Session): ElectronChromeExtensions {
    const existing = this.extensionBridges.get(ses) || ElectronChromeExtensions.fromSession(ses);
    if (existing) {
      this.extensionBridges.set(ses, existing);
      return existing;
    }

    const bridge = new ElectronChromeExtensions({
      session: ses,
      createTab: async (details) => {
        const requestedUrl = details.url ? details.url : 'cybercore://newtab';
        const wantActive = details.active !== false;

        // Try placing into an idle visible grid slot that shares THIS exact session
        const data = this.store.getState();
        const visibleTotal = Math.min(MAX_SLOTS, Math.max(1, data.cols * data.rows));
        for (let id = 1; id <= visibleTotal; id++) {
          if (this.getSlotSession(id) !== ses) continue;
          const candidate = this.ensureSlotRecord(id);
          const currentUrl = (candidate.state.url || '').replace(/\/+$/, '');
          const isIdleDefault =
            !candidate.state.isSleeping &&
            (currentUrl === '' ||
              currentUrl === 'about:blank' ||
              currentUrl === 'cybercore://newtab' ||
              currentUrl === 'https://www.google.com' ||
              currentUrl === 'https://www.google.com/?gws_rd=ssl');

          if (isIdleDefault && (!details.windowId || details.windowId === this.win.id)) {
            candidate.state.url = requestedUrl;
            this.store.setSlotUrl(id, requestedUrl);
            if (!candidate.view) {
              await this.initializeSlotView(id);
            } else {
              await candidate.view.webContents.loadURL(requestedUrl).catch(() => undefined);
            }
            if (candidate.view) {
              if (wantActive) {
                this.selectSlotFromExtension(id);
              }
              return [candidate.view.webContents, this.win];
            }
          }
        }

        // Otherwise open a clean tab BrowserWindow sharing the exact same session
        const tabWin = new BrowserWindow({
          width: 1220,
          height: 820,
          autoHideMenuBar: true,
          title: 'PRIME X CYBERCORE™',
          backgroundColor: '#050811',
          webPreferences: {
            session: ses,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
          }
        });
        this.auxWindows.add(tabWin);
        tabWin.once('closed', () => {
          this.auxWindows.delete(tabWin);
        });
        await tabWin.loadURL(requestedUrl).catch(() => undefined);
        if (wantActive) {
          tabWin.focus();
        }
        return [tabWin.webContents, tabWin];
      },
      selectTab: (tab, win) => {
        if (win === this.win) {
          const slotId = this.webContentsToSlot.get(tab.id);
          if (slotId) {
            this.selectSlotFromExtension(slotId);
          }
          if (!tab.isDestroyed()) {
            tab.focus();
          }
        } else if (win && !win.isDestroyed()) {
          win.show();
          win.focus();
        }
      },
      removeTab: (tab, win) => {
        if (tab.isDestroyed()) return;
        if (win && win !== this.win && !win.isDestroyed()) {
          win.close();
          return;
        }
        const slotId = this.webContentsToSlot.get(tab.id);
        if (slotId) {
          const slot = this.slots.get(slotId);
          if (slot?.view && !slot.view.webContents.isDestroyed()) {
            void slot.view.webContents.loadURL('about:blank').catch(() => undefined);
          }
        }
      },
      createWindow: async (details) => {
        const win = new BrowserWindow({
          width: details.width || 1180,
          height: details.height || 780,
          autoHideMenuBar: true,
          title: 'PRIME X CYBERCORE™',
          backgroundColor: '#050811',
          webPreferences: {
            session: ses,
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
          }
        });
        this.auxWindows.add(win);
        win.once('closed', () => {
          this.auxWindows.delete(win);
        });
        const firstUrl = Array.isArray(details.url) ? details.url[0] : details.url;
        if (firstUrl) {
          await win.loadURL(firstUrl).catch(() => undefined);
        }
        bridge.addTab(win.webContents, win);
        return win;
      },
      removeWindow: (win) => {
        if (win !== this.win && !win.isDestroyed()) {
          win.close();
        }
      },
      requestPermissions: async () => true
    });

    this.extensionBridges.set(ses, bridge);
    return bridge;
  }

  private selectSlotFromExtension(slotId: number): void {
    this.store.setSelectedSlotId(slotId);
    const slot = this.slots.get(slotId);
    if (slot?.view && !slot.view.webContents.isDestroyed()) {
      const bridge = this.extensionBridges.get(slot.view.webContents.session);
      bridge?.selectTab(slot.view.webContents);
    }
    if (!this.win.isDestroyed()) {
      this.win.webContents.send('slot:selected', slotId);
    }
  }

  public notifySlotSelected(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (slot?.view && !slot.view.webContents.isDestroyed()) {
      const bridge = this.extensionBridges.get(slot.view.webContents.session);
      bridge?.selectTab(slot.view.webContents);
    }
  }

  public async setSessionMode(mode: SessionMode): Promise<void> {
    if (this.getSessionMode() === mode) return;
    this.store.setSessionMode(mode);
    this.initQueue = [];

    for (const slot of this.slots.values()) {
      slot.partition = this.getPartitionName(slot.slotId);
      slot.extensionsLoaded.clear();
      if (slot.view) {
        const wc = slot.view.webContents;
        this.webContentsToSlot.delete(wc.id);
        const bridge = this.extensionBridges.get(wc.session);
        try {
          if (!wc.isDestroyed()) {
            bridge?.removeTab(wc);
          }
          if (!this.win.isDestroyed()) {
            this.win.contentView.removeChildView(slot.view);
          }
          if (!wc.isDestroyed()) {
            wc.close();
          }
        } catch {
          // Ignore already closed webContents
        }
        slot.view = null;
      }
      slot.state.isInitialized = false;
      slot.state.isQueued = false;
      slot.state.isLoading = false;
      slot.state.webContentsId = undefined;
      this.emitSlotUpdate(slot.slotId);
    }

    if (mode === 'shared') {
      const sharedSes = this.getSharedSession();
      this.attachCyberProtocolToSession(sharedSes);
      this.ensureExtensionBridge(sharedSes);
      await this.loadAllEnabledExtensionsIntoSession(sharedSes);
    }
  }

  public getActiveGoogleAccounts(): { accounts: GoogleAccountInfo[]; activeEmail: string } {
    const ses = this.activeSession();
    const accounts = this.sessionGoogleAccounts.get(ses) || [];
    const storedActive = this.activeGoogleEmail.get(ses) || '';
    const activeEmail =
      accounts.find((a) => a.email.toLowerCase() === storedActive.toLowerCase())?.email ||
      accounts[0]?.email ||
      '';
    return { accounts, activeEmail };
  }

  public async switchGoogleAccount(email: string): Promise<void> {
    const ses = this.activeSession();
    const accounts = this.sessionGoogleAccounts.get(ses) || [];
    const match = accounts.find((a) => a.email.toLowerCase() === email.toLowerCase());
    if (match) {
      this.activeGoogleEmail.set(ses, match.email);
      if (!this.win.isDestroyed()) {
        this.win.webContents.send('ui:snapshotRefresh');
      }
      const slotId = this.store.getState().selectedSlotId || 1;
      const curUrl = this.slots.get(slotId)?.state.url || '';
      if (/^https?:\/\/([^/]+\.)?(google\.com|youtube\.com)/i.test(curUrl)) {
        try {
          const u = new URL(curUrl);
          u.searchParams.set('authuser', String(match.authUser));
          await this.navigateSlot(slotId, u.toString());
        } catch {
          // Ignore URL update errors
        }
      }
    }
  }

  public scheduleGoogleAccountRefresh(ses: Electron.Session, delayMs = 450): void {
    const existing = this.googleRefreshTimers.get(ses);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.googleRefreshTimers.delete(ses);
      void this.refreshGoogleAccountsForSession(ses);
    }, delayMs);
    this.googleRefreshTimers.set(ses, timer);
  }

  private async refreshGoogleAccountsForSession(ses: Electron.Session): Promise<void> {
    try {
      const sidCookies = await ses.cookies.get({ domain: 'google.com', name: 'SID' });
      let nextAccounts: GoogleAccountInfo[] = [];

      if (sidCookies.length > 0) {
        const res = await ses.fetch(
          'https://accounts.google.com/ListAccounts?gpsia=1&source=ogb&mo=1&origin=https://www.google.com',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'User-Agent': CHROME_UA
            }
          }
        );
        if (res.ok) {
          const rawText = await res.text();
          const cleaned = rawText.replace(/^\)\]\}'\s*\n?/, '').trim();
          const parsed = JSON.parse(cleaned);
          const list = Array.isArray(parsed?.[1]) ? parsed[1] : [];
          for (let i = 0; i < list.length; i++) {
            const entry = list[i];
            if (!Array.isArray(entry)) continue;
            const name = typeof entry[2] === 'string' ? entry[2].trim() : '';
            const email = typeof entry[3] === 'string' ? entry[3].trim() : '';
            const avatarUrl = typeof entry[4] === 'string' && /^https?:\/\//i.test(entry[4]) ? entry[4] : undefined;
            const isSignedIn = entry[5] !== 0;
            if (email && isSignedIn) {
              nextAccounts.push({
                email,
                name: name || email.split('@')[0] || 'User',
                avatarUrl,
                authUser: nextAccounts.length
              });
            }
          }
        }
      }

      const prev = this.sessionGoogleAccounts.get(ses) || [];
      const prevKey = prev.map((a) => `${a.email}:${a.name}:${a.avatarUrl || ''}`).join('|');
      const nextKey = nextAccounts.map((a) => `${a.email}:${a.name}:${a.avatarUrl || ''}`).join('|');
      this.sessionGoogleAccounts.set(ses, nextAccounts);

      if (nextAccounts.length === 0) {
        this.activeGoogleEmail.delete(ses);
      } else {
        const curActive = this.activeGoogleEmail.get(ses);
        if (!curActive || !nextAccounts.some((a) => a.email.toLowerCase() === curActive.toLowerCase())) {
          this.activeGoogleEmail.set(ses, nextAccounts[0].email);
        }
      }

      if (prevKey !== nextKey && ses === this.activeSession() && !this.win.isDestroyed()) {
        this.win.webContents.send('ui:snapshotRefresh');
      }
    } catch {
      // Ignore transient network errors during account check
    }
  }

  private attachProxyLoginHandler(): void {
    if (this.loginHandlerAttached) return;
    this.loginHandlerAttached = true;

    app.on('login', (event, webContents, _request, authInfo, callback) => {
      if (!authInfo.isProxy) return;
      const slotId = this.webContentsToSlot.get(webContents.id);
      if (!slotId) return;
      const slot = this.slots.get(slotId);
      if (slot && slot.state.proxy.enabled && slot.state.proxy.username) {
        event.preventDefault();
        callback(slot.state.proxy.username, slot.state.proxy.password || '');
      }
    });
  }

  public ensureSlotRecord(slotId: number): ManagedSlot {
    let existing = this.slots.get(slotId);
    if (existing) {
      return existing;
    }

    const persisted = this.store.getSlotData(slotId);
    const initUrl = persisted.url || 'cybercore://newtab';
    const slot: ManagedSlot = {
      slotId,
      partition: this.getPartitionName(slotId),
      view: null,
      bounds: null,
      extensionsLoaded: new Set<string>(),
      state: {
        slotId,
        url: initUrl,
        title: initUrl.startsWith('cybercore://newtab') ? 'New Tab' : `Tab #${slotId}`,
        isLoading: false,
        canGoBack: false,
        canGoForward: false,
        isSleeping: false,
        isInitialized: false,
        isQueued: false,
        isHidden: false,
        zoomFactor: 1,
        proxy: { ...persisted.proxy },
        historyCount: persisted.history.length
      }
    };
    this.slots.set(slotId, slot);
    const ses = this.getSlotSession(slotId);
    ses.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36'
    );
    this.attachCyberProtocolToSession(ses);
    this.ensureExtensionBridge(ses);
    return slot;
  }

  public getAllSlotStates(count: number): Record<number, SlotRuntimeState> {
    const result: Record<number, SlotRuntimeState> = {};
    for (let i = 1; i <= count; i++) {
      result[i] = { ...this.ensureSlotRecord(i).state };
    }
    return result;
  }

  public getZoomedSlotId(): number | null {
    return this.zoomedSlotId;
  }

  public setZoomedSlot(slotId: number | null): void {
    this.zoomedSlotId = slotId;
    if (slotId !== null) {
      this.ensureSlotRecord(slotId);
      this.enqueueSlots([slotId]);
    }
    this.syncAllViewVisibilityAndBounds();
  }

  private activeSession(): Electron.Session {
    return this.getSlotSession(this.store.getState().selectedSlotId || 1);
  }

  /** Uses the active tab's connection, so a proxy set on that tab is respected. */
  public lookupSite(text: string): Promise<SiteInfo | null> {
    return lookupSite(this.activeSession(), String(text).slice(0, 2000)).catch(() => null);
  }

  /** Open the connection before the click lands; saves a few round trips on a slow line. */
  public preconnect(url: string): void {
    try {
      const u = new URL(url);
      if (u.protocol === 'https:' || u.protocol === 'http:') this.activeSession().preconnect({ url: u.origin, numSockets: 2 });
    } catch {
      // Not an address yet
    }
  }

  public openPageIcons(): OpenPageIcon[] {
    const out: OpenPageIcon[] = [];
    for (const slot of this.slots.values()) {
      const wc = slot.view?.webContents;
      if (wc && !wc.isDestroyed() && slot.state.favicon) {
        out.push({ url: wc.getURL(), favicon: slot.state.favicon, session: wc.session });
      }
    }
    return out;
  }

  /** Small pictures of what is on screen, so the shell can animate the page behind a dialog. */
  public async captureStage(): Promise<StageShot[]> {
    const views: WebContentsView[] = [];
    if (this.overlayActive || this.win.isDestroyed()) return [];
    for (const slot of this.slots.values()) {
      if (slot.view && slot.bounds?.visible && !slot.state.isHidden && !slot.state.isSleeping) views.push(slot.view);
    }
    if (this.geminiView && this.geminiBounds?.visible) views.push(this.geminiView);
    const attached = views.filter((v) => this.win.contentView.children.includes(v));
    // Big grids would take too long to capture; those fall back to the plain dim
    if (attached.length > 4) return [];
    const shots = await Promise.all(
      attached.map(async (view) => {
        try {
          const { x, y, width, height } = view.getBounds();
          let image = await view.webContents.capturePage();
          if (image.isEmpty()) return null;
          if (image.getSize().width > 1440) image = image.resize({ width: 1440, quality: 'good' });
          return { x, y, width, height, image: `data:image/jpeg;base64,${image.toJPEG(82).toString('base64')}` };
        } catch {
          return null;
        }
      })
    );
    return shots.filter((shot): shot is StageShot => shot !== null);
  }

  /** Slide one tab over another. The shell sends progress once per screen refresh. */
  public beginTabSlide(from: number, to: number, direction: number): void {
    this.endTabSlide();
    const a = this.slots.get(from);
    const b = this.slots.get(to);
    if (
      this.overlayActive || this.zoomedSlotId !== null || !a?.view || !b?.view || !a.bounds?.visible ||
      a.state.isHidden || b.state.isHidden || a.state.isSleeping || b.state.isSleeping
    ) {
      return;
    }
    const base = a.view.getBounds();
    this.tabSlide = { from, to, direction: direction < 0 ? -1 : 1, base };
    this.attachChildViewSafe(b.view);
    b.view.setBounds({ ...base, x: base.x + base.width * this.tabSlide.direction });
    b.view.setVisible(true);
    // Never leave the page off screen if the shell stops reporting
    this.tabSlideTimer = setTimeout(() => this.endTabSlide(), 1200);
  }

  public moveTabSlide(progress: number): void {
    const s = this.tabSlide;
    if (!s || !Number.isFinite(progress)) return;
    const p = Math.max(0, Math.min(1, progress));
    const from = this.slots.get(s.from)?.view;
    const to = this.slots.get(s.to)?.view;
    if (!from || !to || from.webContents.isDestroyed() || to.webContents.isDestroyed()) {
      this.endTabSlide();
      return;
    }
    const w = s.base.width;
    from.setBounds({ ...s.base, x: Math.round(s.base.x - w * 0.28 * p * s.direction) });
    to.setBounds({ ...s.base, x: Math.round(s.base.x + w * (1 - p) * s.direction) });
  }

  public endTabSlide(): void {
    if (this.tabSlideTimer) clearTimeout(this.tabSlideTimer);
    this.tabSlideTimer = null;
    if (!this.tabSlide) return;
    this.tabSlide = null;
    this.syncAllViewVisibilityAndBounds();
  }

  public setPanelShift(px: number): void {
    const next = Number.isFinite(px) ? Math.max(0, Math.round(px)) : 0;
    if (next === this.panelShift) return;
    this.panelShift = next;
    this.syncGeminiView();
  }

  public setOverlayActive(active: boolean): void {
    if (active) this.endTabSlide();
    this.overlayActive = active;
    if (active && !this.win.isDestroyed()) {
      for (const child of [...this.win.contentView.children]) {
        this.detachChildViewSafe(child as WebContentsView);
      }
    }
    this.syncAllViewVisibilityAndBounds();
  }

  public ensureTabsForMultiGrid(cols: number, rows: number): void {
    this.ensureOpenTabs(cols * rows);
  }

  public ensureOpenTabs(count: number): void {
    const needed = Math.min(MAX_SLOTS, Math.max(1, count));
    if (needed <= 1) return;
    const open = [...this.store.getState().openTabIds];
    for (let id = 1; id <= MAX_SLOTS && open.length < needed; id++) {
      if (!open.includes(id)) {
        open.push(id);
        const slot = this.ensureSlotRecord(id);
        if (!slot.state.url) {
          slot.state.url = 'cybercore://newtab';
          this.store.setSlotUrl(id, 'cybercore://newtab');
        }
      }
    }
    this.store.setOpenTabIds(open);
    this.wakeVisibleSlots(open.slice(0, needed));
  }

  public setMinToolbarY(y: number): void {
    if (Number.isFinite(y) && y >= 0) {
      this.minToolbarY = Math.round(y);
    }
  }

  public updateBounds(
    boundsList: SlotBoundsPayload[],
    minToolbarY?: number,
    geminiBounds?: SidePanelBoundsPayload | null
  ): void {
    if (typeof minToolbarY === 'number' && Number.isFinite(minToolbarY)) {
      this.minToolbarY = Math.round(minToolbarY);
    }
    if (geminiBounds !== undefined) {
      this.geminiBounds = geminiBounds;
    }

    const toQueue: number[] = [];
    const incomingIds = new Set<number>();

    for (const b of boundsList) {
      incomingIds.add(b.slotId);
      const slot = this.ensureSlotRecord(b.slotId);
      slot.bounds = { ...b };

      if (b.visible && !slot.state.isSleeping && !slot.state.isInitialized && !slot.state.isQueued) {
        toQueue.push(b.slotId);
      }
    }

    // Hide views that are no longer in the active visible layout
    for (const [id, slot] of this.slots.entries()) {
      if (!incomingIds.has(id) && slot.view) {
        slot.bounds = slot.bounds ? { ...slot.bounds, visible: false } : null;
        if (slot.slotId !== this.tabSlide?.from) slot.view.setVisible(false);
      }
    }

    this.syncAllViewVisibilityAndBounds();

    if (toQueue.length > 0) {
      this.enqueueSlots(toQueue);
    }
  }

  private detachChildViewSafe(view: WebContentsView): void {
    try {
      view.setVisible(false);
      view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
      if (!this.win.isDestroyed() && this.win.contentView.children.includes(view)) {
        this.win.contentView.removeChildView(view);
      }
    } catch {
      // Ignore already detached view
    }
  }

  private attachChildViewSafe(view: WebContentsView): void {
    try {
      if (!this.win.isDestroyed() && !this.win.contentView.children.includes(view)) {
        this.win.contentView.addChildView(view);
      }
    } catch {
      // Ignore attach error
    }
  }

  private ensureGeminiView(): WebContentsView | null {
    if (this.win.isDestroyed()) return null;
    // Always the first tab's login: a live voice chat must survive switching tabs, and one sign-in is enough
    this.ensureSlotRecord(1);
    const targetPartition = this.getPartitionName(1);

    if (this.geminiView && this.geminiPartition !== targetPartition) {
      this.detachChildViewSafe(this.geminiView);
      try {
        if (!this.geminiView.webContents.isDestroyed()) {
          this.geminiView.webContents.close();
        }
      } catch {
        // Ignore
      }
      this.geminiView = null;
      this.geminiPartition = null;
    }

    if (!this.geminiView) {
      const view = new WebContentsView({
        webPreferences: {
          partition: targetPartition,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          backgroundThrottling: false
        }
      });
      this.geminiView = view;
      this.geminiPartition = targetPartition;

      const wc = view.webContents;
      wc.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) {
          return {
            action: 'allow',
            overrideBrowserWindowOptions: {
              width: 540,
              height: 700,
              autoHideMenuBar: true,
              title: 'Google Account — Ask Gemini',
              webPreferences: {
                partition: targetPartition,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true
              }
            }
          };
        }
        return { action: 'deny' };
      });

      this.attachChildViewSafe(view);
      const initialUrl = this.sidePanelMode === 'customize' ? 'cybercore://customize' : 'https://gemini.google.com';
      this.sidePanelLoadedMode = this.sidePanelMode;
      void wc.loadURL(initialUrl).catch(() => undefined);
    }

    return this.geminiView;
  }

  private syncGeminiView(): void {
    if (this.win.isDestroyed()) return;
    const gb = this.geminiBounds;
    if (this.overlayActive || !gb || !gb.visible || gb.width < 40 || gb.height < 40) {
      if (this.geminiView) {
        this.detachChildViewSafe(this.geminiView);
      }
      return;
    }

    const view = this.ensureGeminiView();
    if (!view) return;
    this.attachChildViewSafe(view);
    const clampedY = Math.max(Math.round(gb.y), this.minToolbarY);
    const heightLost = Math.max(0, clampedY - Math.round(gb.y));
    const clampedH = Math.max(0, Math.round(gb.height) - heightLost);
    if (clampedH < 40) {
      this.detachChildViewSafe(view);
      return;
    }
    view.setBounds({
      x: Math.round(gb.x) + this.panelShift,
      y: clampedY,
      width: Math.round(gb.width),
      height: clampedH
    });
    view.setVisible(true);
  }

  /** What the right-click menu of a tab may do */
  private pageMenuHost(slotId: number, partition: string): PageMenuHost {
    return {
      window: this.win,
      devTools: {
        open: (separate) => this.openSlotDevTools(slotId, separate),
        isOpen: () => this.isSlotDevToolsOpen(slotId),
        frontend: () => this.slots.get(slotId)?.devView?.webContents ?? this.slots.get(slotId)?.view?.webContents.devToolsWebContents ?? null
      },
      openInNewTab: (url) => void this.openLinkInNewTab(url),
      openInNewWindow: (url) => {
        this.attachCyberProtocolToSession(session.fromPartition(partition));
        this.openMini(partition, false, url);
      },
      openInIncognito: (url) => this.openIncognitoWindow(url),
      askGemini: () => {
        this.setSidePanelMode('gemini');
        if (!this.win.isDestroyed()) this.win.webContents.send('ui:openSidePanel', { mode: 'gemini' });
      },
      screenshot: () => void this.captureSlotScreenshot(slotId),
      translatePage: () => void this.translateSlot(slotId, 'bn'),
      searchUrl: (text) => searchUrlFor(text, this.store.getState().searchEngine)
    };
  }

  public openIncognitoWindow(firstUrl?: string): void {
    const part = `incognito-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ses = session.fromPartition(part);
    ses.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36'
    );
    this.attachCyberProtocolToSession(ses);

    const win = this.openMini(part, true, firstUrl);
    win.on('closed', () => {
      void ses.clearStorageData().catch(() => undefined);
      void ses.clearCache().catch(() => undefined);
    });
  }

  /** An extra window that shares the active tab's login. */
  public openSimpleWindow(): void {
    const partition = this.getPartitionName(this.store.getState().selectedSlotId || 1);
    this.attachCyberProtocolToSession(session.fromPartition(partition));
    this.openMini(partition, false);
  }

  private openMini(partition: string, incognito: boolean, firstUrl?: string): BrowserWindow {
    const light = this.store.getState().theme === 'light';
    const win = openMiniWindow({
      partition,
      incognito,
      light,
      firstUrl,
      home: incognito ? 'cybercore://incognito' : 'cybercore://newtab',
      toUrl: (text) => normalizeUrlInput(text, this.store.getState().searchEngine),
      errorScript: (host, reason) => loadErrorScript(host, reason, light),
      openWindow: (url) => {
        if (incognito) this.openIncognitoWindow(url);
        else this.openMini(partition, false, url);
      },
      openIncognito: (url) => this.openIncognitoWindow(url),
      searchUrl: (text) => searchUrlFor(text, this.store.getState().searchEngine)
    });
    this.auxWindows.add(win);
    win.on('closed', () => this.auxWindows.delete(win));
    return win;
  }

  /** The lock screen covers only the main window, so the other windows step aside while it is up. */
  public setExtraWindowsHidden(hidden: boolean): void {
    for (const win of this.auxWindows) {
      if (win.isDestroyed()) continue;
      if (hidden) win.hide();
      else win.showInactive();
    }
  }

  /** What each tab costs right now, for the task manager. */
  public listTasks(): TaskRow[] {
    const metrics = app.getAppMetrics();
    const used = new Set<number>();
    const rows: TaskRow[] = [];
    for (const slotId of this.store.getState().openTabIds) {
      const slot = this.slots.get(slotId);
      const wc = slot?.view?.webContents;
      const pid = wc && !wc.isDestroyed() ? wc.getOSProcessId() : 0;
      const m = metrics.find((x) => x.pid === pid);
      if (m) used.add(m.pid);
      rows.push({
        slotId,
        name: slot?.state.title || slot?.state.url || `Tab ${slotId}`,
        memoryMb: m ? Math.round(m.memory.workingSetSize / 1024) : 0,
        cpu: m ? m.cpu.percentCPUUsage : 0,
        sleeping: !m
      });
    }
    const rest = metrics.filter((x) => !used.has(x.pid));
    rows.push({
      slotId: 0,
      name: 'Browser itself',
      memoryMb: Math.round(rest.reduce((sum, x) => sum + x.memory.workingSetSize, 0) / 1024),
      cpu: rest.reduce((sum, x) => sum + x.cpu.percentCPUUsage, 0),
      sleeping: false
    });
    return rows;
  }

  public reloadGeminiPanel(): void {
    if (this.geminiView && !this.geminiView.webContents.isDestroyed()) {
      this.geminiView.webContents.reload();
    }
  }

  private syncAllViewVisibilityAndBounds(): void {
    if (this.win.isDestroyed()) return;

    this.syncGeminiView();

    let handleShown = false;
    // Visible tabs first, so the window never shows a gap while switching
    const ordered = [...this.slots.values()].sort(
      (a, b) => Number(Boolean(b.bounds?.visible)) - Number(Boolean(a.bounds?.visible))
    );
    for (const slot of ordered) {
      const view = slot.view;
      if (!view) continue;
      if (this.tabSlide && (slot.slotId === this.tabSlide.from || slot.slotId === this.tabSlide.to)) continue;

      if (this.overlayActive || slot.state.isSleeping || slot.state.isHidden) {
        this.detachChildViewSafe(view);
        continue;
      }

      if (this.zoomedSlotId !== null && slot.slotId !== this.zoomedSlotId) {
        this.detachChildViewSafe(view);
        continue;
      }

      const b = slot.bounds;
      if (!b || !b.visible || b.width < 20 || b.height < 20) {
        this.detachChildViewSafe(view);
        continue;
      }

      // Guard so views never overlap the top global toolbar / quick links bar
      const clampedY = Math.max(Math.round(b.y), this.minToolbarY);
      const heightLost = Math.max(0, clampedY - Math.round(b.y));
      const clampedH = Math.max(0, Math.round(b.height) - heightLost);

      if (clampedH < 20) {
        this.detachChildViewSafe(view);
        continue;
      }

      this.attachChildViewSafe(view);
      const area = { x: Math.round(b.x), y: clampedY, width: Math.round(b.width), height: clampedH };
      const split = this.splitForDevTools(slot, area);
      view.setBounds(split ? split.page : area);
      view.setVisible(true);
      if (split && slot.devView) {
        this.attachChildViewSafe(slot.devView);
        slot.devView.setBounds(split.tools);
        slot.devView.setVisible(true);
        const handle = this.ensureDevHandle();
        this.attachChildViewSafe(handle);
        handle.setBounds(split.handle);
        handle.setVisible(true);
        this.devSplitRight = area.x + area.width;
        handleShown = true;
      }
    }
    if (!handleShown && this.devHandle) this.detachChildViewSafe(this.devHandle);
    // Docked developer tools follow their page: hidden whenever the page is
    for (const slot of this.slots.values()) {
      const devView = slot.devView;
      if (!devView) continue;
      const shown = slot.view && this.win.contentView.children.includes(slot.view) && slot.view.getVisible();
      if (!shown || this.overlayActive || !this.splitForDevTools(slot, slot.view!.getBounds())) {
        if (!shown || this.overlayActive) this.detachChildViewSafe(devView);
      }
    }
  }

  public enqueueSlots(slotIds: number[]): void {
    const freshIds: number[] = [];
    for (const slotId of slotIds) {
      const slot = this.ensureSlotRecord(slotId);
      if (slot.state.isSleeping || slot.state.isInitialized || this.initQueue.includes(slotId)) {
        continue;
      }
      freshIds.push(slotId);
    }

    // Single-tab interactive opens start instantaneously with 0ms stagger (Chrome speed)
    if (freshIds.length === 1 && !this.queueRunning) {
      void this.initializeSlotView(freshIds[0]);
      return;
    }

    // The page being looked at gets the connection first, then other visible panes, then the rest
    const selected = this.store.getState().selectedSlotId || 1;
    const rank = (id: number) => (id === selected ? 0 : this.slots.get(id)?.bounds?.visible ? 1 : 2);
    freshIds.sort((x, y) => rank(x) - rank(y));

    let added = false;
    for (const slotId of freshIds) {
      const slot = this.ensureSlotRecord(slotId);
      slot.state.isQueued = true;
      this.initQueue.push(slotId);
      this.emitSlotUpdate(slotId);
      added = true;
    }

    if (added && !this.queueRunning) {
      void this.processInitQueue();
    }
  }

  private async processInitQueue(): Promise<void> {
    this.queueRunning = true;
    try {
      const selected = this.store.getState().selectedSlotId || 1;
      if (this.initQueue[0] === selected && this.initQueue.length > 1) {
        this.initQueue.shift();
        await this.initializeSlotView(selected);
        const wc = this.slots.get(selected)?.view?.webContents;
        for (let i = 0; i < 40 && wc && !wc.isDestroyed() && wc.isLoadingMainFrame(); i++) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      while (this.initQueue.length > 0 && !this.win.isDestroyed()) {
        const batch = this.initQueue.splice(0, STAGGER_BATCH_SIZE);
        await Promise.all(batch.map((slotId) => this.initializeSlotView(slotId)));
        if (this.initQueue.length > 0) {
          await new Promise((resolve) => setTimeout(resolve, STAGGER_DELAY_MS));
        }
      }
    } finally {
      this.queueRunning = false;
    }
  }

  /** Two callers can ask for the same tab while it is being set up; they must share one page. */
  private initializeSlotView(slotId: number): Promise<void> {
    const running = this.slotInits.get(slotId);
    if (running) return running;
    const job = this.createSlotView(slotId).finally(() => this.slotInits.delete(slotId));
    this.slotInits.set(slotId, job);
    return job;
  }

  private async createSlotView(slotId: number): Promise<void> {
    if (this.win.isDestroyed()) return;
    const slot = this.ensureSlotRecord(slotId);
    slot.state.isQueued = false;

    if (slot.state.isSleeping || slot.view) {
      this.emitSlotUpdate(slotId);
      return;
    }

    const ses = this.getSlotSession(slotId);
    ses.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36'
    );
    this.attachCyberProtocolToSession(ses);
    this.attachDownloadHandler(slotId, ses);

    // Ensure Chrome extension bridge & preloads are attached BEFORE creating WebContentsView
    const bridge = this.ensureExtensionBridge(ses);

    // Apply per-slot proxy configuration before initial navigation
    await this.applyProxyToSession(ses, slot.state.proxy);

    // Load all enabled persisted Chrome extensions into this session
    await this.loadAllEnabledExtensionsIntoSlot(slotId, ses);

    const view = new WebContentsView({
      webPreferences: {
        partition: slot.partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false
      }
    });

    slot.view = view;
    slot.state.isInitialized = true;
    slot.state.webContentsId = view.webContents.id;
    this.webContentsToSlot.set(view.webContents.id, slotId);

    const wc = view.webContents;
    bridge.addTab(wc, this.win);
    this.scheduleGoogleAccountRefresh(ses, 700);

    // Browser shortcuts must work while a page has keyboard focus, so hand them to the shell
    wc.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || this.win.isDestroyed()) return;
      const ctrl = input.control || input.meta;
      const { shift, alt } = input;
      const k = (input.key || '').toLowerCase();
      const forwarded =
        (ctrl && !shift && !alt && /^([twlfhjdpkn0-9=+-]|tab)$/.test(k)) ||
        (ctrl && shift && !alt && /^([bhlnpaft+]|tab)$/.test(k)) ||
        (ctrl && shift && alt && k === 'l') ||
        (!ctrl && alt && k === 'x');
      if (forwarded) {
        event.preventDefault();
        if (!input.isAutoRepeat || k === 'tab') {
          this.win.webContents.send('ui:forwardKey', { key: input.key, ctrl, shift, alt });
        }
      } else if (k === 'f12' || (ctrl && shift && !alt && /^[ijc]$/.test(k))) {
        // Developer tools, the same keys as Chrome
        event.preventDefault();
        if (k === 'f12' || (k === 'i' && this.isSlotDevToolsOpen(slotId))) this.toggleSlotDevTools(slotId);
        else if (!this.isSlotDevToolsOpen(slotId)) {
          if (k === 'j') wc.once('devtools-opened', () => setTimeout(() => void wc.devToolsWebContents?.executeJavaScript("DevToolsAPI.showPanel('console')").catch(() => undefined), 300));
          if (k === 'c') wc.once('devtools-opened', () => setTimeout(() => void wc.devToolsWebContents?.executeJavaScript("DevToolsAPI.enterInspectElementMode?.()").catch(() => undefined), 300));
          this.openSlotDevTools(slotId);
        } else (this.slots.get(slotId)?.devView?.webContents ?? wc.devToolsWebContents)?.focus();
      } else if (ctrl && !shift && !alt && k === 'u') {
        event.preventDefault();
        const page = wc.getURL();
        if (/^https?:/i.test(page)) void this.openLinkInNewTab(`view-source:${page}`);
      } else if (k === 'f5' || (ctrl && !alt && k === 'r')) {
        event.preventDefault();
        if (shift || ctrl && k === 'f5') wc.reloadIgnoringCache();
        else wc.reload();
      } else if (alt && !ctrl && !shift && k === 'arrowleft') {
        event.preventDefault();
        this.goBack(slotId);
      } else if (alt && !ctrl && !shift && k === 'arrowright') {
        event.preventDefault();
        this.goForward(slotId);
      }
    });

    // Bring a crashed page back by itself, unless it keeps crashing
    let crashes: number[] = [];
    wc.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit' || wc.isDestroyed() || slot.view !== view) return;
      const now = Date.now();
      crashes = [...crashes.filter((t) => now - t < 60_000), now];
      slot.state.isLoading = false;
      if (crashes.length <= 3) {
        setTimeout(() => {
          if (!wc.isDestroyed() && slot.view === view) wc.reload();
        }, 300);
      }
      this.emitSlotUpdate(slotId);
    });

    if (slotId === this.store.getState().selectedSlotId) {
      bridge.selectTab(wc);
    }

    // Preserve session context for OAuth/2FA/blank popups inside the same partition
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (/^https?:\/\//i.test(url) || url === 'about:blank') {
        const wantsTab = disposition === 'foreground-tab' || disposition === 'background-tab';
        // With a shared session a "new tab" link is a real tab. Isolated tabs have separate logins,
        // so there the link opens in a window that keeps this tab's login.
        if (
          wantsTab &&
          /^https?:\/\//i.test(url) &&
          this.getSessionMode() === 'shared' &&
          this.store.getState().openTabIds.length < MAX_SLOTS
        ) {
          void this.openLinkInNewTab(url);
          return { action: 'deny' };
        }
        if (isGoogleAuthHost(parseUrlHost(url)) || url === 'about:blank') {
          ses.setUserAgent(FIREFOX_UA);
          app.userAgentFallback = FIREFOX_UA;
        }
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: wantsTab ? 1180 : 560,
            height: wantsTab ? 800 : 700,
            autoHideMenuBar: true,
            title: `Tab #${slotId} Popup`,
            webPreferences: {
              partition: slot.partition,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true
            }
          }
        };
      }
      return { action: 'deny' };
    });

    wc.on('did-create-window', (childWin) => {
      bridge.addTab(childWin.webContents, childWin);
      const cwc = childWin.webContents;
      childWin.on('closed', () => {
        ses.setUserAgent(CHROME_UA);
        app.userAgentFallback = CHROME_UA;
        this.scheduleGoogleAccountRefresh(ses, 250);
      });
      cwc.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown') return;
        const ctrl = input.control || input.meta;
        const k = (input.key || '').toLowerCase();
        if (ctrl && !input.shift && k === 'w') {
          event.preventDefault();
          childWin.close();
        } else if (k === 'f5' || (ctrl && k === 'r')) {
          event.preventDefault();
          cwc.reload();
        } else if (input.alt && k === 'arrowleft') {
          event.preventDefault();
          cwc.navigationHistory.goBack();
        } else if (input.alt && k === 'arrowright') {
          event.preventDefault();
          cwc.navigationHistory.goForward();
        }
      });
    });

    wc.on('context-menu', (_event, params) => {
      const extItems = bridge.getContextMenuItems(wc, params).map(
        (item) =>
          ({
            label: item.label,
            type: item.type,
            checked: item.checked,
            enabled: item.enabled,
            click: item.click
          }) as MenuItemConstructorOptions
      );
      const template = buildPageMenu(wc, params, this.pageMenuHost(slotId, slot.partition), extItems);
      Menu.buildFromTemplate(template).popup({ window: this.win });
    });

    wc.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
      if (isMainFrame && !isInPlace) {
        slot.state.isLoading = true;
        slot.state.lastError = undefined;
        this.emitSlotUpdate(slotId);
      }
    });

    const markLoaded = () => {
      slot.state.isLoading = false;
      slot.state.canGoBack = wc.navigationHistory.canGoBack();
      slot.state.canGoForward = wc.navigationHistory.canGoForward();
      this.emitSlotUpdate(slotId);
      const curHost = parseUrlHost(wc.getURL());
      if (/(^|\.)(google\.com|youtube\.com|gmail\.com)$/i.test(curHost)) {
        this.scheduleGoogleAccountRefresh(ses, 400);
      }
      const st = this.store.getState();
      if (
        curHost &&
        st.translateEnabled !== false &&
        st.translateAlwaysEnglish &&
        !(st.translateNeverSites || []).includes(curHost.toLowerCase()) &&
        /^https?:\/\//i.test(wc.getURL())
      ) {
        void this.translateSlot(slotId, st.translateTargetLang || 'bn');
      }
    };

    wc.on('did-finish-load', markLoaded);
    wc.on('did-stop-loading', markLoaded);

    const recordNavigation = (navUrl: string) => {
      if (!navUrl || navUrl === 'about:blank') return;
      const isNewTab = navUrl.startsWith('cybercore://newtab');
      const title = isNewTab ? 'New Tab' : wc.getTitle() || navUrl;
      slot.state.url = navUrl;
      slot.state.title = title;
      slot.state.canGoBack = wc.navigationHistory.canGoBack();
      slot.state.canGoForward = wc.navigationHistory.canGoForward();
      this.store.setSlotUrl(slotId, navUrl);
      if (!isNewTab) {
        this.store.appendSlotHistory(slotId, navUrl, title);
      }
      slot.state.historyCount = this.store.getSlotHistory(slotId).length;
      this.emitSlotUpdate(slotId);
    };

    wc.on('did-navigate', (_event, navUrl) => {
      recordNavigation(navUrl);
    });

    wc.on('did-navigate-in-page', (_event, navUrl, isMainFrame) => {
      if (isMainFrame) {
        recordNavigation(navUrl);
      }
    });

    wc.on('page-title-updated', (_event, title) => {
      if (slot.state.url.startsWith('cybercore://newtab')) {
        slot.state.title = 'New Tab';
      } else {
        slot.state.title = title || slot.state.url;
        this.store.updateLatestHistoryTitle(slotId, slot.state.url, title);
      }
      this.emitSlotUpdate(slotId);
    });

    wc.on('page-favicon-updated', (_event, favicons) => {
      if (favicons && favicons.length > 0) {
        slot.state.favicon = favicons[0];
        this.emitSlotUpdate(slotId);
      }
    });

    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return; // -3 is ERR_ABORTED (normal redirect)
      slot.state.isLoading = false;
      slot.state.lastError = `${errorDescription} (${errorCode}) on ${validatedURL}`;
      let host = validatedURL;
      try {
        host = new URL(validatedURL).host || validatedURL;
      } catch {
        // Keep the raw address
      }
      slot.state.title = host;
      const st = this.store.getState();
      const script = loadErrorScript(host, errorDescription, st.theme === 'light');
      // Chromium leaves a blank page here; draw a readable one once its error document is in place
      wc.once('did-stop-loading', () => {
        if (!wc.isDestroyed()) void wc.executeJavaScript(script).catch(() => undefined);
      });
      this.emitSlotUpdate(slotId);
    });

    wc.on('found-in-page', (_event, result) => {
      if (!this.win.isDestroyed()) {
        this.win.webContents.send('slot:foundInPage', {
          slotId,
          activeMatchOrdinal: result.activeMatchOrdinal,
          matches: result.matches
        });
      }
    });

    this.win.contentView.addChildView(view);
    this.syncAllViewVisibilityAndBounds();

    const targetUrl = normalizeUrlInput(slot.state.url, this.store.getState().searchEngine);
    slot.state.url = targetUrl;
    this.emitSlotUpdate(slotId);
    wc.loadURL(targetUrl).catch((err) => {
      slot.state.lastError = String(err);
      this.emitSlotUpdate(slotId);
    });
  }

  public async navigateSlot(slotId: number, rawInput: string): Promise<void> {
    const slot = this.ensureSlotRecord(slotId);
    const targetUrl = normalizeUrlInput(rawInput, this.store.getState().searchEngine);
    slot.state.url = targetUrl;
    slot.state.lastError = undefined;
    this.store.setSlotUrl(slotId, targetUrl);

    if (slot.state.isSleeping) {
      slot.state.isSleeping = false;
    }

    if (!slot.view) {
      this.enqueueSlots([slotId]);
      this.emitSlotUpdate(slotId);
      return;
    }

    this.emitSlotUpdate(slotId);
    try {
      await slot.view.webContents.loadURL(targetUrl);
    } catch (err) {
      slot.state.lastError = String(err);
      this.emitSlotUpdate(slotId);
    }
  }

  public async navigateAllVisible(slotIds: number[], rawInput: string): Promise<void> {
    const targetUrl = normalizeUrlInput(rawInput, this.store.getState().searchEngine);
    for (const slotId of slotIds) {
      const slot = this.ensureSlotRecord(slotId);
      slot.state.url = targetUrl;
      slot.state.isSleeping = false;
      this.store.setSlotUrl(slotId, targetUrl);
      this.emitSlotUpdate(slotId);
    }

    // Stagger navigations in batches so 30 panes don't spike CPU all at once
    for (let i = 0; i < slotIds.length; i += STAGGER_BATCH_SIZE) {
      const batch = slotIds.slice(i, i + STAGGER_BATCH_SIZE);
      await Promise.all(
        batch.map(async (slotId) => {
          const slot = this.ensureSlotRecord(slotId);
          if (!slot.view) {
            this.enqueueSlots([slotId]);
          } else {
            await slot.view.webContents.loadURL(targetUrl).catch(() => undefined);
          }
        })
      );
      if (i + STAGGER_BATCH_SIZE < slotIds.length) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
  }

  public goBack(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (slot?.view && slot.view.webContents.navigationHistory.canGoBack()) {
      slot.view.webContents.navigationHistory.goBack();
    }
  }

  public goForward(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (slot?.view && slot.view.webContents.navigationHistory.canGoForward()) {
      slot.view.webContents.navigationHistory.goForward();
    }
  }

  public reload(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (!slot) return;
    if (slot.state.isSleeping || !slot.view) {
      void this.wakeSlot(slotId);
      return;
    }
    slot.view.webContents.reload();
  }

  public focusSlotWebContents(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (slot?.view && !slot.state.isSleeping && !slot.state.isHidden) {
      slot.view.webContents.focus();
    }
  }

  public setSlotZoom(slotId: number, factor: number): number {
    const clamped = Math.max(0.3, Math.min(3.0, Math.round(factor * 100) / 100));
    const slot = this.ensureSlotRecord(slotId);
    slot.state.zoomFactor = clamped;
    if (slot.view && !slot.view.webContents.isDestroyed()) {
      slot.view.webContents.setZoomFactor(clamped);
    }
    this.emitSlotUpdate(slotId);
    return clamped;
  }

  public setSlotHidden(slotId: number, hidden: boolean): void {
    const slot = this.ensureSlotRecord(slotId);
    slot.state.isHidden = hidden;
    this.syncAllViewVisibilityAndBounds();
    this.emitSlotUpdate(slotId);
  }

  public findInSlot(slotId: number, query: string, forward = true, findNext = false): void {
    const slot = this.slots.get(slotId);
    if (!slot?.view || slot.view.webContents.isDestroyed()) return;
    if (!query.trim()) {
      slot.view.webContents.stopFindInPage('clearSelection');
      return;
    }
    // Electron's flag means "start a new search", the reverse of its name
    slot.view.webContents.findInPage(query, { forward, findNext: !findNext });
  }

  public stopFindInSlot(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (slot?.view && !slot.view.webContents.isDestroyed()) {
      slot.view.webContents.stopFindInPage('clearSelection');
    }
  }

  public slotEditCommand(slotId: number, action: 'cut' | 'copy' | 'paste' | 'selectAll'): void {
    const slot = this.slots.get(slotId);
    if (!slot?.view || slot.view.webContents.isDestroyed()) return;
    const wc = slot.view.webContents;
    wc.focus();
    if (action === 'cut') wc.cut();
    else if (action === 'copy') wc.copy();
    else if (action === 'paste') wc.paste();
    else if (action === 'selectAll') wc.selectAll();
  }

  public printSlot(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (slot?.view && !slot.view.webContents.isDestroyed()) {
      slot.view.webContents.print({ silent: false });
    }
  }

  /** Docked developer tools are not reported by isDevToolsOpened(), so both kinds are checked here */
  public isSlotDevToolsOpen(slotId: number): boolean {
    const slot = this.slots.get(slotId);
    const wc = slot?.view?.webContents;
    if (!wc || wc.isDestroyed()) return false;
    return Boolean(slot.devView && !slot.devView.webContents.isDestroyed()) || wc.isDevToolsOpened();
  }

  public closeSlotDevTools(slotId: number): void {
    const slot = this.slots.get(slotId);
    if (!slot) return;
    const devView = slot.devView;
    if (devView) {
      slot.devView = null;
      this.detachChildViewSafe(devView);
      if (!devView.webContents.isDestroyed()) devView.webContents.close();
      this.afterDevToolsClosed(slotId);
    }
    const wc = slot.view?.webContents;
    if (wc && !wc.isDestroyed() && wc.isDevToolsOpened()) wc.closeDevTools();
    if (wc && !wc.isDestroyed()) wc.focus();
  }

  public toggleSlotDevTools(slotId: number): void {
    if (this.isSlotDevToolsOpen(slotId)) this.closeSlotDevTools(slotId);
    else this.openSlotDevTools(slotId);
  }

  /** Width of docked developer tools, kept while the browser runs */
  private devToolsWidth = 0;
  /** Pane enlarged only to make room for developer tools; it goes back when they close */
  private devZoomedSlot: number | null = null;
  /** Thin bar between page and tools that can be dragged, like Chrome's */
  private devHandle: WebContentsView | null = null;
  private devDrag: NodeJS.Timeout | null = null;
  private devSplitRight = 0;

  private ensureDevHandle(): WebContentsView {
    if (this.devHandle && !this.devHandle.webContents.isDestroyed()) return this.devHandle;
    const handle = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, partition: 'px-dev-handle' } });
    handle.setBackgroundColor('#3a3a3c');
    let n = 0;
    handle.webContents.on('page-title-updated', (_e, title) => {
      if (title.startsWith('down')) {
        if (this.devDrag) clearInterval(this.devDrag);
        this.devDrag = setInterval(() => {
          if (this.win.isDestroyed()) return;
          const x = screen.getCursorScreenPoint().x - this.win.getContentBounds().x;
          const next = Math.round(Math.min(this.devSplitRight - 320, Math.max(260, this.devSplitRight - x)));
          if (next !== this.devToolsWidth) {
            this.devToolsWidth = next;
            this.syncAllViewVisibilityAndBounds();
          }
        }, 16);
      } else if (this.devDrag) {
        clearInterval(this.devDrag);
        this.devDrag = null;
      }
    });
    void handle.webContents.loadURL(
      'data:text/html,' +
        encodeURIComponent(
          `<style>html,body{margin:0;height:100%;cursor:col-resize;background:#3a3a3c}body:hover{background:#4c8dff}</style><script>let n=0;addEventListener('pointerdown',e=>{document.body.setPointerCapture(e.pointerId);document.title='down'+(++n)});addEventListener('pointerup',()=>{document.title='up'+(++n)});addEventListener('lostpointercapture',()=>{document.title='up'+(++n)})</script>`
        )
    );
    void n;
    this.devHandle = handle;
    return handle;
  }

  /**
   * Developer tools open inside the window, to the right of the page, like Chrome.
   * In a multi-tab layout the panes are too small for that, so there they get their own window.
   */
  public openSlotDevTools(slotId: number, separate = false): void {
    const slot = this.slots.get(slotId);
    if (!slot?.view || slot.view.webContents.isDestroyed()) return;
    const wc = slot.view.webContents;
    if (this.isSlotDevToolsOpen(slotId)) {
      if (!separate) {
        (slot.devView?.webContents ?? wc.devToolsWebContents)?.focus();
        return;
      }
      this.closeSlotDevTools(slotId);
    }
    if (separate) {
      wc.openDevTools({ mode: 'detach', activate: true });
      return;
    }
    // In a multi-tab layout the pane is enlarged first, so the tools have room beside it
    const data = this.store.getState();
    if (data.cols * data.rows > 1 && this.zoomedSlotId !== slotId) {
      this.setZoomedSlot(slotId);
      this.devZoomedSlot = slotId;
      if (!this.win.isDestroyed()) this.win.webContents.send('ui:snapshotRefresh');
    }
    const devView = new WebContentsView();
    devView.setBackgroundColor('#202124');
    slot.devView = devView;
    wc.setDevToolsWebContents(devView.webContents);
    devView.webContents.once('destroyed', () => {
      if (slot.devView === devView) {
        slot.devView = null;
        this.afterDevToolsClosed(slotId);
      }
    });
    wc.openDevTools({ mode: 'detach', activate: true });
    this.syncAllViewVisibilityAndBounds();
    devView.webContents.focus();
  }

  private afterDevToolsClosed(slotId: number): void {
    if (this.devZoomedSlot === slotId) {
      this.devZoomedSlot = null;
      if (this.zoomedSlotId === slotId) {
        this.setZoomedSlot(null);
        if (!this.win.isDestroyed()) this.win.webContents.send('ui:snapshotRefresh');
      }
    }
    this.syncAllViewVisibilityAndBounds();
  }

  /** Splits a page's space between the page and its docked developer tools */
  private splitForDevTools(slot: ManagedSlot, area: Electron.Rectangle): { page: Electron.Rectangle; handle: Electron.Rectangle; tools: Electron.Rectangle } | null {
    const devView = slot.devView;
    if (!devView || devView.webContents.isDestroyed()) return null;
    if (!this.devToolsWidth) this.devToolsWidth = Math.round(Math.min(760, Math.max(420, area.width * 0.42)));
    const tools = Math.min(this.devToolsWidth, Math.max(0, area.width - 320));
    if (tools < 260) return null;
    return {
      page: { ...area, width: area.width - tools - 5 },
      handle: { x: area.x + area.width - tools - 5, y: area.y, width: 5, height: area.height },
      tools: { x: area.x + area.width - tools, y: area.y, width: tools, height: area.height }
    };
  }

  private async answerInlineAiQuery(
    ses: Electron.Session,
    query: string
  ): Promise<{ ok: boolean; title: string; answer: string; sourceUrl?: string }> {
    try {
      const ddgRes = await ses.fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
        { headers: { 'User-Agent': CHROME_UA } }
      );
      if (ddgRes.ok) {
        const ddg = (await ddgRes.json()) as {
          Heading?: string;
          AbstractText?: string;
          AbstractURL?: string;
          Answer?: string;
          RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
        };
        const direct = (ddg.AbstractText || ddg.Answer || '').trim();
        if (direct) {
          return {
            ok: true,
            title: ddg.Heading || query,
            answer: direct,
            sourceUrl: ddg.AbstractURL || undefined
          };
        }
        const topic = (ddg.RelatedTopics || []).find((t) => t && typeof t.Text === 'string' && t.Text.trim());
        if (topic?.Text) {
          return {
            ok: true,
            title: query,
            answer: topic.Text.trim(),
            sourceUrl: topic.FirstURL || undefined
          };
        }
      }

      const wikiRes = await ses.fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query.replace(/\s+/g, '_'))}`,
        { headers: { 'User-Agent': CHROME_UA } }
      );
      if (wikiRes.ok) {
        const wiki = (await wikiRes.json()) as { title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } };
        if (wiki.extract) {
          return {
            ok: true,
            title: wiki.title || query,
            answer: wiki.extract.trim(),
            sourceUrl: wiki.content_urls?.desktop?.page
          };
        }
      }
    } catch {
      // Fallback below
    }
    return {
      ok: true,
      title: query,
      answer: `No instant summary was found for "${query}". You can press Search in Google below for full web results.`,
      sourceUrl: `https://www.google.com/search?q=${encodeURIComponent(query)}`
    };
  }

  private captureWindowsSpeech(): Promise<string> {
    return new Promise((resolve) => {
      const psScript = [
        'Add-Type -AssemblyName System.Speech',
        '$rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine',
        '$rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
        '$rec.SetInputToDefaultAudioDevice()',
        '$rec.InitialSilenceTimeout = [TimeSpan]::FromSeconds(5)',
        '$rec.BabbleTimeout = [TimeSpan]::FromSeconds(4)',
        '$rec.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.2)',
        '$res = $rec.Recognize()',
        'if ($res -and $res.Text) { [Console]::Out.Write($res.Text) }',
        '$rec.Dispose()'
      ].join('; ');
      const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        { timeout: 14000, windowsHide: true },
        (err, stdout) => {
          if (err || !stdout) {
            resolve('');
            return;
          }
          resolve(stdout.trim());
        }
      );
    });
  }

  public getSlotTranslateLang(slotId: number): string {
    return this.slotTranslatedLang.get(slotId) || '__original__';
  }

  public async translateSlot(slotId: number, targetLang = 'bn'): Promise<void> {
    const slot = this.ensureSlotRecord(slotId);
    const wc = slot.view?.webContents;
    const current = wc && !wc.isDestroyed() ? wc.getURL() : slot.state.url || '';
    if (!wc || wc.isDestroyed() || !/^https?:\/\//i.test(current)) {
      await this.navigateSlot(slotId, 'https://translate.google.com/');
      return;
    }

    if (targetLang === '__original__') {
      this.slotTranslatedLang.set(slotId, '__original__');
      await wc
        .executeJavaScript(`(() => {
          const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            if (typeof node.__pxOrig === 'string') {
              node.nodeValue = node.__pxOrig;
            }
          }
        })()`)
        .catch(() => undefined);
      return;
    }

    try {
      const uniqueTexts = (await wc.executeJavaScript(`(() => {
        const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'SVG']);
        const set = new Set();
        const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          const p = node.parentElement;
          if (!p || skip.has(p.tagName) || p.isContentEditable) continue;
          if (typeof node.__pxOrig !== 'string') node.__pxOrig = node.nodeValue || '';
          const t = node.__pxOrig.trim();
          if (t.length >= 2 && t.length <= 500 && /[a-zA-Z0-9\\u00C0-\\u024F]/.test(t)) {
            set.add(t);
            if (set.size >= 160) break;
          }
        }
        return Array.from(set);
      })()`)) as string[];

      if (!Array.isArray(uniqueTexts) || uniqueTexts.length === 0) return;

      const ses = this.getSlotSession(slotId);
      const translations: Record<string, string> = {};
      const sep = '\n|||PX_TR|||\n';

      const batches: string[][] = [];
      let curBatch: string[] = [];
      let curLen = 0;
      for (const t of uniqueTexts) {
        if (curBatch.length > 0 && curLen + t.length + sep.length > 2600) {
          batches.push(curBatch);
          curBatch = [];
          curLen = 0;
        }
        curBatch.push(t);
        curLen += t.length + sep.length;
      }
      if (curBatch.length > 0) batches.push(curBatch);

      for (const batch of batches) {
        const joined = batch.join(sep);
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(joined)}`;
        const res = await ses.fetch(url, { headers: { 'User-Agent': CHROME_UA } });
        if (!res.ok) continue;
        const data = (await res.json()) as unknown[];
        const segs = Array.isArray(data?.[0]) ? (data[0] as unknown[][]) : [];
        const fullTranslated = segs.map((s) => (typeof s?.[0] === 'string' ? s[0] : '')).join('');
        const parts = fullTranslated.split(/\s*\|\|\|PX_TR\|\|\|\s*/);
        for (let i = 0; i < batch.length && i < parts.length; i++) {
          const tr = (parts[i] || '').trim();
          if (tr) translations[batch[i]] = tr;
        }
      }

      if (Object.keys(translations).length > 0 && !wc.isDestroyed()) {
        this.slotTranslatedLang.set(slotId, targetLang);
        await wc.executeJavaScript(`((map) => {
          const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'SVG']);
          const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            const p = node.parentElement;
            if (!p || skip.has(p.tagName) || p.isContentEditable) continue;
            const orig = typeof node.__pxOrig === 'string' ? node.__pxOrig : (node.nodeValue || '');
            const t = orig.trim();
            if (t && map[t]) {
              node.nodeValue = orig.replace(t, map[t]);
            }
          }
        })(${JSON.stringify(translations)})`);
      }
    } catch {
      const translateUrl = `https://translate.google.com/translate?sl=auto&tl=${encodeURIComponent(targetLang)}&u=${encodeURIComponent(current)}`;
      await this.navigateSlot(slotId, translateUrl);
    }
  }

  public async captureSlotScreenshot(slotId: number): Promise<{ ok: boolean; path?: string }> {
    const slot = this.slots.get(slotId);
    if (!slot?.view || slot.view.webContents.isDestroyed()) return { ok: false };
    const image = await slot.view.webContents.capturePage();
    this.setOverlayActive(true);
    const res = await dialog.showSaveDialog(this.win, {
      title: `Save Tab #${slotId} Screenshot`,
      defaultPath: `cybercore-tab-${slotId}-${Date.now()}.png`,
      filters: [{ name: 'PNG Image', extensions: ['png'] }]
    });
    this.setOverlayActive(false);
    if (res.canceled || !res.filePath) return { ok: false };
    fs.writeFileSync(res.filePath, image.toPNG());
    return { ok: true, path: res.filePath };
  }

  public sleepSlot(slotId: number): void {
    const slot = this.ensureSlotRecord(slotId);
    this.initQueue = this.initQueue.filter((id) => id !== slotId);
    slot.state.isQueued = false;

    if (slot.view) {
      const wc = slot.view.webContents;
      const wcId = wc.id;
      this.webContentsToSlot.delete(wcId);
      const bridge = this.extensionBridges.get(wc.session);
      try {
        if (!wc.isDestroyed()) {
          bridge?.removeTab(wc);
        }
        if (!this.win.isDestroyed()) {
          this.win.contentView.removeChildView(slot.view);
        }
        if (!wc.isDestroyed()) {
          wc.close();
        }
      } catch {
        // Ignore already closed webContents
      }
      slot.view = null;
    }

    slot.state.isSleeping = true;
    slot.state.isInitialized = false;
    slot.state.isLoading = false;
    slot.state.webContentsId = undefined;
    slot.extensionsLoaded.clear();

    if (this.zoomedSlotId === slotId) {
      this.zoomedSlotId = null;
    }
    this.emitSlotUpdate(slotId);
  }

  public wakeSlot(slotId: number): void {
    const slot = this.ensureSlotRecord(slotId);
    if (!slot.state.isSleeping && slot.view) return;
    slot.state.isSleeping = false;
    this.emitSlotUpdate(slotId);
    this.enqueueSlots([slotId]);
  }

  public sleepNonSelectedSlots(selectedSlotId: number, maxSlotId: number): void {
    for (let i = 1; i <= maxSlotId; i++) {
      if (i !== selectedSlotId) {
        this.sleepSlot(i);
      }
    }
  }

  public wakeVisibleSlots(visibleSlotIds: number[]): void {
    const toWake: number[] = [];
    for (const id of visibleSlotIds) {
      const slot = this.ensureSlotRecord(id);
      if (slot.state.isSleeping || !slot.state.isInitialized) {
        slot.state.isSleeping = false;
        toWake.push(id);
        this.emitSlotUpdate(id);
      }
    }
    if (toWake.length > 0) {
      this.enqueueSlots(toWake);
    }
  }

  public async clearSlotData(slotId: number): Promise<void> {
    const slot = this.ensureSlotRecord(slotId);
    const ses = this.getSlotSession(slotId);

    await ses.clearStorageData({
      storages: [
        'cookies',
        'filesystem',
        'indexdb',
        'localstorage',
        'shadercache',
        'websql',
        'serviceworkers',
        'cachestorage'
      ]
    });
    await ses.clearCache();
    await ses.clearAuthCache();

    this.store.clearSlotHistory(slotId);
    slot.state.historyCount = 0;
    this.emitSlotUpdate(slotId);

    if (slot.view && !slot.state.isSleeping) {
      slot.view.webContents.reloadIgnoringCache();
    }
  }

  public async setSlotProxy(slotId: number, proxy: ProxyConfig): Promise<void> {
    const slot = this.ensureSlotRecord(slotId);
    slot.state.proxy = { ...proxy };
    this.store.setSlotProxy(slotId, proxy);
    const ses = this.getSlotSession(slotId);
    await this.applyProxyToSession(ses, proxy);
    this.emitSlotUpdate(slotId);

    if (slot.view && !slot.state.isSleeping) {
      slot.view.webContents.reload();
    }
  }

  private async applyProxyToSession(ses: Electron.Session, proxy: ProxyConfig): Promise<void> {
    if (!proxy || !proxy.enabled || !proxy.host.trim() || !proxy.port) {
      await ses.setProxy({ mode: 'direct' });
      return;
    }

    const scheme = proxy.protocol === 'socks5' ? 'socks5' : proxy.protocol === 'https' ? 'https' : 'http';
    const proxyRules = `${scheme}=${proxy.host.trim()}:${Number(proxy.port)}`;
    await ses.setProxy({
      mode: 'fixed_servers',
      proxyRules,
      proxyBypassRules: proxy.bypassRules || 'localhost,127.0.0.1'
    });
  }

  private getAllSessionExtensions(ses: Electron.Session): Electron.Extension[] {
    const shim = ses as unknown as SessionExtensionsShim;
    if (shim.extensions && typeof shim.extensions.getAllExtensions === 'function') {
      return shim.extensions.getAllExtensions();
    }
    return typeof ses.getAllExtensions === 'function' ? ses.getAllExtensions() : [];
  }

  private async loadExtensionIntoSession(
    ses: Electron.Session,
    extPath: string
  ): Promise<Electron.Extension> {
    this.ensureExtensionBridge(ses);
    const resolved = path.resolve(extPath);
    const alreadyLoaded = this.getAllSessionExtensions(ses).find(
      (ext) => path.resolve(ext.path).toLowerCase() === resolved.toLowerCase()
    );
    if (alreadyLoaded) {
      this.getLoadedSetForSession(ses).add(resolved);
      return alreadyLoaded;
    }

    const shim = ses as unknown as SessionExtensionsShim;
    const loaded =
      shim.extensions && typeof shim.extensions.loadExtension === 'function'
        ? await shim.extensions.loadExtension(resolved, { allowFileAccess: true })
        : await ses.loadExtension(resolved, { allowFileAccess: true });

    this.getLoadedSetForSession(ses).add(resolved);
    return loaded;
  }

  private removeExtensionFromSession(ses: Electron.Session, extensionId: string, extPath?: string): void {
    const shim = ses as unknown as SessionExtensionsShim;
    if (shim.extensions && typeof shim.extensions.removeExtension === 'function') {
      shim.extensions.removeExtension(extensionId);
    } else {
      ses.removeExtension(extensionId);
    }
    if (extPath) {
      this.getLoadedSetForSession(ses).delete(path.resolve(extPath));
    }
  }

  private attachDownloadHandler(slotId: number, ses: Electron.Session): void {
    if (this.downloadAttachedSlots.has(slotId)) return;
    this.downloadAttachedSlots.add(slotId);

    ses.on('will-download', (_event, item) => {
      const id = `${slotId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const entry: DownloadEntry = {
        id,
        slotId,
        filename: item.getFilename(),
        url: item.getURL(),
        savePath: item.getSavePath() || '',
        totalBytes: item.getTotalBytes(),
        receivedBytes: item.getReceivedBytes(),
        state: 'progressing',
        timestamp: Date.now()
      };
      this.store.upsertSlotDownload(slotId, entry);
      this.emitDownloadUpdate(entry);

      item.on('updated', (_e, state) => {
        entry.savePath = item.getSavePath() || entry.savePath;
        entry.receivedBytes = item.getReceivedBytes();
        entry.totalBytes = item.getTotalBytes();
        entry.state = state === 'interrupted' ? 'interrupted' : 'progressing';
        this.store.upsertSlotDownload(slotId, { ...entry });
        this.emitDownloadUpdate({ ...entry });
      });

      item.once('done', (_e, state) => {
        entry.savePath = item.getSavePath() || entry.savePath;
        entry.receivedBytes = item.getReceivedBytes();
        entry.totalBytes = item.getTotalBytes();
        entry.state =
          state === 'completed'
            ? 'completed'
            : state === 'cancelled'
              ? 'cancelled'
              : 'interrupted';
        this.store.upsertSlotDownload(slotId, { ...entry });
        this.emitDownloadUpdate({ ...entry });
      });
    });
  }

  private emitDownloadUpdate(entry: DownloadEntry): void {
    if (!this.win.isDestroyed()) {
      this.win.webContents.send('slot:downloadUpdated', entry);
    }
  }

  private isExtensionAllowedForSlot(record: ExtensionRecord, slotId: number): boolean {
    if (!record.enabled) return false;
    if (!record.targetSlots || record.targetSlots === 'all') return true;
    return Array.isArray(record.targetSlots) && record.targetSlots.includes(slotId);
  }

  private readExtensionManifestMeta(resolvedPath: string): {
    name: string;
    version: string;
    description?: string;
    iconDataUrl?: string;
    permissions?: string[];
    hostPermissions?: string[];
    hasServiceWorker: boolean;
    popupPath?: string;
    optionsPath?: string;
  } {
    const manifestPath = path.join(resolvedPath, 'manifest.json');
    let name = path.basename(resolvedPath);
    let version = '';
    let description: string | undefined;
    let iconDataUrl: string | undefined;
    let permissions: string[] | undefined;
    let hostPermissions: string[] | undefined;
    let hasServiceWorker = false;
    let popupPath: string | undefined;
    let optionsPath: string | undefined;

    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
        name?: string;
        version?: string;
        description?: string;
        icons?: Record<string, string>;
        permissions?: string[];
        host_permissions?: string[];
        background?: { service_worker?: string; scripts?: string[] };
        action?: { default_popup?: string; default_icon?: string | Record<string, string> };
        browser_action?: { default_popup?: string; default_icon?: string | Record<string, string> };
        options_page?: string;
        options_ui?: { page?: string };
      };
      if (manifest.name && !manifest.name.startsWith('__MSG_')) {
        name = manifest.name;
      }
      if (manifest.version) version = manifest.version;
      if (manifest.description && !manifest.description.startsWith('__MSG_')) {
        description = manifest.description;
      }
      permissions = Array.isArray(manifest.permissions) ? manifest.permissions : undefined;
      hostPermissions = Array.isArray(manifest.host_permissions) ? manifest.host_permissions : undefined;
      hasServiceWorker = Boolean(manifest.background?.service_worker || manifest.background?.scripts?.length);
      popupPath = manifest.action?.default_popup || manifest.browser_action?.default_popup;
      optionsPath = manifest.options_page || manifest.options_ui?.page;

      const iconCandidates: string[] = [];
      const addIconObj = (obj?: string | Record<string, string>) => {
        if (!obj) return;
        if (typeof obj === 'string') {
          iconCandidates.push(obj);
          return;
        }
        for (const pref of ['48', '128', '32', '64', '16']) {
          if (obj[pref]) iconCandidates.push(obj[pref]);
        }
        for (const v of Object.values(obj)) {
          if (v) iconCandidates.push(v);
        }
      };
      addIconObj(manifest.icons);
      addIconObj(manifest.action?.default_icon);
      addIconObj(manifest.browser_action?.default_icon);

      for (const rel of iconCandidates) {
        const abs = path.resolve(resolvedPath, rel);
        if (abs.startsWith(resolvedPath) && fs.existsSync(abs)) {
          const img = nativeImage.createFromPath(abs);
          if (!img.isEmpty()) {
            iconDataUrl = img.resize({ width: 32, height: 32 }).toDataURL();
            break;
          }
        }
      }
    } catch {
      // Keep fallback defaults
    }

    return {
      name,
      version,
      description,
      iconDataUrl,
      permissions,
      hostPermissions,
      hasServiceWorker,
      popupPath,
      optionsPath
    };
  }

  private async loadAllEnabledExtensionsIntoSession(ses: Electron.Session): Promise<void> {
    this.ensureExtensionBridge(ses);
    const loadedSet = this.getLoadedSetForSession(ses);
    const records = this.store.getExtensions();
    for (const record of records) {
      if (!record.enabled) continue;
      if (loadedSet.has(record.path)) continue;
      try {
        const ext = await this.loadExtensionIntoSession(ses, record.path);
        const meta = this.readExtensionManifestMeta(record.path);
        record.id = ext.id;
        record.name = ext.name || meta.name || record.name;
        record.version = ext.version || meta.version || record.version;
        record.description = meta.description;
        record.iconDataUrl = meta.iconDataUrl;
        record.permissions = meta.permissions;
        record.hostPermissions = meta.hostPermissions;
        record.hasServiceWorker = meta.hasServiceWorker;
        record.popupPath = meta.popupPath;
        record.optionsPath = meta.optionsPath;
        record.error = undefined;
        this.store.upsertExtension(record);
      } catch (err) {
        record.error = err instanceof Error ? err.message : String(err);
        this.store.upsertExtension(record);
      }
    }
  }

  private async loadAllEnabledExtensionsIntoSlot(slotId: number, ses: Electron.Session): Promise<void> {
    const slot = this.ensureSlotRecord(slotId);
    const loadedSet = this.getLoadedSetForSession(ses);
    const records = this.store.getExtensions();
    for (const record of records) {
      if (!this.isExtensionAllowedForSlot(record, slotId)) continue;
      if (slot.extensionsLoaded.has(record.path) || loadedSet.has(record.path)) {
        slot.extensionsLoaded.add(record.path);
        continue;
      }
      try {
        const ext = await this.loadExtensionIntoSession(ses, record.path);
        const meta = this.readExtensionManifestMeta(record.path);
        slot.extensionsLoaded.add(record.path);
        record.id = ext.id;
        record.name = ext.name || meta.name || record.name;
        record.version = ext.version || meta.version || record.version;
        record.description = meta.description;
        record.iconDataUrl = meta.iconDataUrl;
        record.permissions = meta.permissions;
        record.hostPermissions = meta.hostPermissions;
        record.hasServiceWorker = meta.hasServiceWorker;
        record.popupPath = meta.popupPath;
        record.optionsPath = meta.optionsPath;
        record.error = undefined;
        this.store.upsertExtension(record);
      } catch (err) {
        record.error = err instanceof Error ? err.message : String(err);
        this.store.upsertExtension(record);
      }
    }
  }

  private resolveExtensionDir(rawPath: string): string {
    const base = path.resolve(rawPath);
    if (fs.existsSync(path.join(base, 'manifest.json'))) {
      return base;
    }
    try {
      const entries = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory());
      const matched = entries.find((d) => fs.existsSync(path.join(base, d.name, 'manifest.json')));
      if (matched) {
        return path.join(base, matched.name);
      }
    } catch {
      // Ignore unreadable subfolders
    }
    throw new Error(`manifest.json not found in "${base}". Select an unpacked Chrome extension folder.`);
  }

  public async addAndLoadExtension(
    extPath: string,
    target: 'all' | number = 'all'
  ): Promise<ExtensionRecord> {
    const resolved = this.resolveExtensionDir(extPath);
    const meta = this.readExtensionManifestMeta(resolved);
    const existing = this.store
      .getExtensions()
      .find((e) => e.path.toLowerCase() === resolved.toLowerCase());

    let targetSlots: 'all' | number[] = this.getSessionMode() === 'shared' || target === 'all' ? 'all' : [target];
    if (existing && this.getSessionMode() === 'isolated') {
      if (existing.targetSlots === 'all' || target === 'all') {
        targetSlots = 'all';
      } else if (Array.isArray(existing.targetSlots)) {
        targetSlots = Array.from(new Set([...existing.targetSlots, target]));
      }
    }

    const record: ExtensionRecord = {
      path: resolved,
      id: existing?.id,
      name: meta.name,
      version: meta.version,
      description: meta.description,
      iconDataUrl: meta.iconDataUrl,
      permissions: meta.permissions,
      hostPermissions: meta.hostPermissions,
      hasServiceWorker: meta.hasServiceWorker,
      enabled: true,
      pinned: existing ? existing.pinned : this.store.getState().pinNewExtensions !== false,
      loadedSlots: 0,
      targetSlots,
      popupPath: meta.popupPath,
      optionsPath: meta.optionsPath
    };

    const sessionsToLoad: Electron.Session[] = [];
    if (this.getSessionMode() === 'shared') {
      sessionsToLoad.push(this.getSharedSession());
    } else {
      const initializedSlots = Array.from(this.slots.values()).filter((s) => s.state.isInitialized);
      const targetSlotIds =
        target === 'all'
          ? initializedSlots.length > 0
            ? initializedSlots.map((s) => s.slotId)
            : [1]
          : [target];
      for (const slotId of targetSlotIds) {
        const ses = this.getSlotSession(slotId);
        if (!sessionsToLoad.includes(ses)) sessionsToLoad.push(ses);
      }
    }

    let loadedCount = 0;
    for (const ses of sessionsToLoad) {
      try {
        const ext = await this.loadExtensionIntoSession(ses, resolved);
        record.id = ext.id;
        record.name = ext.name || record.name;
        record.version = ext.version || record.version;
        record.error = undefined;
        loadedCount++;
      } catch (err) {
        record.error = err instanceof Error ? err.message : String(err);
      }
    }

    for (const slot of this.slots.values()) {
      if (this.getSessionMode() === 'shared' || (slot.state.isInitialized && this.isExtensionAllowedForSlot(record, slot.slotId))) {
        if (!record.error) slot.extensionsLoaded.add(resolved);
      }
    }

    record.loadedSlots = loadedCount;
    this.store.upsertExtension(record);
    return this.getExtensionStatuses().find((e) => e.path.toLowerCase() === resolved.toLowerCase()) || record;
  }

  public async reloadExtension(extPath: string): Promise<ExtensionRecord[]> {
    const records = this.store.getExtensions();
    const target = records.find((e) => e.path.toLowerCase() === extPath.toLowerCase());
    if (!target) return this.getExtensionStatuses();

    const meta = this.readExtensionManifestMeta(target.path);
    target.name = meta.name;
    target.version = meta.version;
    target.description = meta.description;
    target.iconDataUrl = meta.iconDataUrl;
    target.permissions = meta.permissions;
    target.hostPermissions = meta.hostPermissions;
    target.hasServiceWorker = meta.hasServiceWorker;
    target.popupPath = meta.popupPath;
    target.optionsPath = meta.optionsPath;

    const sessions = this.getActiveSessions();
    for (const ses of sessions) {
      if (target.id) {
        try {
          this.removeExtensionFromSession(ses, target.id, target.path);
        } catch {
          // Ignore
        }
      }
    }

    for (const slot of this.slots.values()) {
      slot.extensionsLoaded.delete(target.path);
    }

    if (target.enabled) {
      for (const ses of sessions) {
        try {
          const ext = await this.loadExtensionIntoSession(ses, target.path);
          target.id = ext.id;
          target.name = ext.name || target.name;
          target.version = ext.version || target.version;
          target.error = undefined;
        } catch (err) {
          target.error = err instanceof Error ? err.message : String(err);
        }
      }
      if (!target.error) {
        for (const slot of this.slots.values()) {
          if (slot.state.isInitialized && this.isExtensionAllowedForSlot(target, slot.slotId)) {
            slot.extensionsLoaded.add(target.path);
          }
        }
      }
    }

    this.store.upsertExtension(target);
    return this.getExtensionStatuses();
  }

  public async toggleExtensionEnabled(extPath: string, enabled: boolean): Promise<ExtensionRecord[]> {
    const records = this.store.getExtensions();
    const target = records.find((e) => e.path.toLowerCase() === extPath.toLowerCase());
    if (!target) return this.getExtensionStatuses();

    target.enabled = enabled;
    this.store.upsertExtension(target);

    for (const ses of this.getActiveSessions()) {
      if (!enabled && target.id) {
        try {
          this.removeExtensionFromSession(ses, target.id, target.path);
        } catch {
          // Ignore
        }
      } else if (enabled) {
        try {
          const ext = await this.loadExtensionIntoSession(ses, target.path);
          target.id = ext.id;
          target.error = undefined;
        } catch (err) {
          target.error = err instanceof Error ? err.message : String(err);
        }
      }
    }

    for (const slot of this.slots.values()) {
      if (!enabled) {
        slot.extensionsLoaded.delete(target.path);
      } else if (!target.error && slot.state.isInitialized && this.isExtensionAllowedForSlot(target, slot.slotId)) {
        slot.extensionsLoaded.add(target.path);
      }
    }

    this.store.upsertExtension(target);
    return this.getExtensionStatuses();
  }

  public async openExtensionPopup(
    slotId: number,
    extPath: string,
    preferOptions = false
  ): Promise<{ ok: boolean; message?: string }> {
    const record = this.store
      .getExtensions()
      .find((e) => e.path.toLowerCase() === extPath.toLowerCase());
    if (!record) {
      return { ok: false, message: 'Extension not found.' };
    }

    const ses = this.getSlotSession(slotId);
    const slot = this.ensureSlotRecord(slotId);
    const loadedSet = this.getLoadedSetForSession(ses);

    if (!loadedSet.has(record.path)) {
      try {
        const ext = await this.loadExtensionIntoSession(ses, record.path);
        slot.extensionsLoaded.add(record.path);
        record.id = ext.id;
        record.error = undefined;
        this.store.upsertExtension(record);
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : String(err) };
      }
    }

    if (!record.id) {
      return { ok: false, message: 'Extension ID unavailable. Load the tab first.' };
    }

    const targetPage = preferOptions
      ? record.optionsPath || record.popupPath
      : record.popupPath || record.optionsPath;
    if (!targetPage) {
      return {
        ok: false,
        message: `"${record.name}" runs as a content/background extension and has no popup page.`
      };
    }

    const cleanPage = targetPage.replace(/^\/+/, '');
    const extUrl = `chrome-extension://${record.id}/${cleanPage}`;

    const popupWin = new BrowserWindow({
      width: 420,
      height: 620,
      parent: this.win,
      title: `${record.name}${this.getSessionMode() === 'isolated' ? ` — Tab #${slotId}` : ''}`,
      autoHideMenuBar: true,
      backgroundColor: '#0a101f',
      webPreferences: {
        session: ses,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });

    await popupWin.loadURL(extUrl);
    return { ok: true };
  }

  public getExtensionStatuses(): ExtensionRecord[] {
    const records = this.store.getExtensions();
    const activeSlots = Array.from(this.slots.values()).filter((s) => s.state.isInitialized);
    const sharedLoaded = this.getLoadedSetForSession(this.getSharedSession());
    const isShared = this.getSessionMode() === 'shared';

    return records.map((rec) => {
      const count = isShared
        ? sharedLoaded.has(rec.path)
          ? Math.max(1, activeSlots.length)
          : 0
        : activeSlots.filter((s) => this.getLoadedSetForSession(this.getSlotSession(s.slotId)).has(rec.path)).length;
      return {
        ...rec,
        loadedSlots: count
      };
    });
  }

  public removeExtension(extPath: string): ExtensionRecord[] {
    const records = this.store.getExtensions();
    const target = records.find((e) => e.path.toLowerCase() === extPath.toLowerCase());
    if (target?.id) {
      for (const ses of this.getActiveSessions()) {
        try {
          this.removeExtensionFromSession(ses, target.id, target.path);
        } catch {
          // Ignore
        }
      }
    }
    for (const slot of this.slots.values()) {
      slot.extensionsLoaded.delete(extPath);
    }
    this.store.removeExtensionPath(extPath);
    return this.getExtensionStatuses();
  }

  public async applyWorkspacePreset(preset: WorkspacePreset): Promise<void> {
    this.store.setGridDimensions(preset.cols, preset.rows);
    const total = preset.cols * preset.rows;

    for (let slotId = 1; slotId <= total; slotId++) {
      const slot = this.ensureSlotRecord(slotId);
      const targetUrl = preset.slotUrls[slotId] || 'https://www.google.com';
      const targetProxy = preset.slotProxies[slotId] || slot.state.proxy;

      slot.state.url = targetUrl;
      slot.state.proxy = { ...targetProxy };
      slot.state.isSleeping = false;
      this.store.setSlotUrl(slotId, targetUrl);
      this.store.setSlotProxy(slotId, targetProxy);

      const ses = this.getSlotSession(slotId);
      await this.applyProxyToSession(ses, targetProxy);

      if (slot.view) {
        slot.view.webContents.loadURL(normalizeUrlInput(targetUrl)).catch(() => undefined);
      }
      this.emitSlotUpdate(slotId);
    }
  }

  public async createNewTab(targetUrl = 'cybercore://newtab'): Promise<number | null> {
    const data = this.store.getState();
    const open = [...data.openTabIds];
    let nextId: number | null = null;
    for (let id = 1; id <= MAX_SLOTS; id++) {
      if (!open.includes(id)) {
        nextId = id;
        break;
      }
    }
    if (nextId === null) {
      return null;
    }

    open.push(nextId);
    this.store.setOpenTabIds(open);
    this.store.setSelectedSlotId(nextId);

    const slot = this.ensureSlotRecord(nextId);
    const normalized = normalizeUrlInput(targetUrl, data.searchEngine);
    slot.state.url = normalized;
    slot.state.title = normalized.startsWith('cybercore://newtab') ? 'New Tab' : normalized;
    slot.state.isSleeping = false;
    slot.state.isHidden = false;
    slot.state.favicon = undefined;
    this.store.setSlotUrl(nextId, normalized);
    this.emitSlotUpdate(nextId);

    if (slot.view && !slot.view.webContents.isDestroyed()) {
      void slot.view.webContents.loadURL(normalized).catch(() => undefined);
    } else {
      void this.initializeSlotView(nextId);
    }
    return nextId;
  }

  private async openLinkInNewTab(url: string): Promise<void> {
    await this.createNewTab(url);
    if (!this.win.isDestroyed()) this.win.webContents.send('ui:snapshotRefresh');
  }

  public closeTab(slotId: number): number {
    const data = this.store.getState();
    const open = [...data.openTabIds];
    if (open.length <= 1) {
      const onlyId = open[0] || 1;
      void this.navigateSlot(onlyId, 'cybercore://newtab');
      this.store.setSelectedSlotId(onlyId);
      return onlyId;
    }

    const idx = open.indexOf(slotId);
    const nextOpen = open.filter((id) => id !== slotId);
    this.store.setOpenTabIds(nextOpen);

    let nextSelected = data.selectedSlotId;
    if (nextSelected === slotId || !nextOpen.includes(nextSelected)) {
      const fallbackIdx = Math.max(0, Math.min(nextOpen.length - 1, idx));
      nextSelected = nextOpen[fallbackIdx] || nextOpen[0];
      this.store.setSelectedSlotId(nextSelected);
    }

    // Free closed tab view & reset default URL for clean reopen later
    this.sleepSlot(slotId);
    const closedSlot = this.slots.get(slotId);
    if (closedSlot) {
      closedSlot.state.url = 'cybercore://newtab';
      closedSlot.state.title = 'New Tab';
      closedSlot.state.favicon = undefined;
      closedSlot.state.isSleeping = false;
    }
    this.store.setSlotUrl(slotId, 'cybercore://newtab');
    return nextSelected;
  }

  /** Closes several tabs at once. Closing every tab leaves one fresh New Tab. */
  public closeTabs(slotIds: number[]): void {
    for (const id of slotIds) {
      if (this.store.getState().openTabIds.includes(id)) this.closeTab(id);
    }
    const data = this.store.getState();
    if (data.cols * data.rows === 1) return;
    // Keep the multi-tab layout as tight as the tabs that are left
    const panes = Math.min(data.paneCount ?? data.cols * data.rows, data.cols * data.rows, data.openTabIds.length);
    const { cols, rows } = gridFor(panes);
    this.store.setGridDimensions(cols, rows, panes);
    if (this.zoomedSlotId && !data.openTabIds.includes(this.zoomedSlotId)) this.setZoomedSlot(null);
  }

  /** Multi-tab view opens blank tabs to fill its panes. They go away again with it. */
  public dropBlankTabs(): void {
    const data = this.store.getState();
    const blank = (id: number): boolean => (this.slots.get(id)?.state.url || '').startsWith('cybercore://newtab');
    const firstPage = data.openTabIds.find((id) => !blank(id));
    if (firstPage && blank(data.selectedSlotId)) this.store.setSelectedSlotId(firstPage);
    this.closeTabs(data.openTabIds.filter((id) => id !== this.store.getState().selectedSlotId && blank(id)));
  }

  /** Right-click menu of a tab; resolves with what was chosen. */
  public showTabMenu(slotId: number): Promise<string | null> {
    return new Promise((resolve) => {
      let choice: string | null = null;
      const pick = (value: string) => () => {
        choice = value;
      };
      const open = this.store.getState().openTabIds;
      Menu.buildFromTemplate([
        { label: 'New tab', accelerator: 'Ctrl+T', registerAccelerator: false, enabled: open.length < MAX_SLOTS, click: pick('new') },
        { label: 'Reload', click: pick('reload') },
        { label: 'Duplicate', enabled: open.length < MAX_SLOTS, click: pick('duplicate') },
        { type: 'separator' },
        { label: 'Close this tab', accelerator: 'Ctrl+W', registerAccelerator: false, click: pick('close') },
        { label: 'Close other tabs', enabled: open.length > 1 && open.includes(slotId), click: pick('others') },
        { label: 'Close all tabs', click: pick('all') }
      ]).popup({ window: this.win, callback: () => setImmediate(() => resolve(choice)) });
    });
  }

  public refreshOpenNewTabs(): void {
    for (const slot of this.slots.values()) {
      if (slot.view && !slot.view.webContents.isDestroyed() && slot.state.url.startsWith('cybercore://newtab')) {
        slot.view.webContents.reload();
      }
    }
  }

  public emitSlotUpdate(slotId: number): void {
    if (this.win.isDestroyed()) return;
    const slot = this.slots.get(slotId);
    if (!slot) return;
    this.win.webContents.send('slot:updated', { ...slot.state });
  }

  public destroyAll(): void {
    this.initQueue = [];
    for (const auxWin of this.auxWindows) {
      try {
        if (!auxWin.isDestroyed()) auxWin.close();
      } catch {
        // Ignore
      }
    }
    this.auxWindows.clear();
    if (this.geminiView) {
      try {
        if (!this.geminiView.webContents.isDestroyed()) this.geminiView.webContents.close();
      } catch {
        // Ignore
      }
      this.geminiView = null;
    }
    for (const slot of this.slots.values()) {
      if (slot.view) {
        try {
          slot.view.webContents.close();
        } catch {
          // Ignore
        }
        slot.view = null;
      }
    }
    this.slots.clear();
  }
}
