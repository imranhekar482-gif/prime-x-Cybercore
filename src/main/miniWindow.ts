import { BrowserWindow, dialog, Menu, WebContentsView } from 'electron';
import * as fs from 'fs';
import { buildPageMenu } from './pageMenu';

/** An extra browser window (New window / Incognito): tabs, address bar and page, without the main window's tools. */
export interface MiniWindowOptions {
  partition: string;
  home: string;
  /** Page to open first instead of the home page */
  firstUrl?: string;
  incognito: boolean;
  light: boolean;
  /** Turns typed text into an address or a search */
  toUrl: (text: string) => string;
  errorScript: (host: string, reason: string) => string;
  openWindow: (url?: string) => void;
  openIncognito: (url?: string) => void;
  searchUrl: (text: string) => string;
}

interface MiniTab {
  id: number;
  view: WebContentsView;
  icon: string;
  failed: string;
  /** Address being opened, shown before the site answers */
  pending: string;
}

const BAR_HEIGHT = 92;
const COMMAND_ORIGIN = 'https://bar.invalid/';

function barHtml(light: boolean, incognito: boolean): string {
  const c = light
    ? { bg: '#e9e9ec', tab: '#ffffff', field: '#ffffff', text: '#1d1d1f', muted: '#6b6b70', hover: 'rgba(0,0,0,0.07)' }
    : incognito
      ? { bg: '#241f33', tab: '#3d3555', field: '#191524', text: '#f2effa', muted: '#aaa1c4', hover: 'rgba(255,255,255,0.1)' }
      : { bg: '#2a2a2d', tab: '#3d3d41', field: '#1c1c1e', text: '#f5f5f7', muted: '#a1a1a6', hover: 'rgba(255,255,255,0.1)' };
  const icon = (d: string) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src https: http: data:">
<title>${incognito ? 'Incognito' : 'New window'}</title><style>
*{box-sizing:border-box;margin:0}html,body{height:100%;overflow:hidden;background:${c.bg};color:${c.text};font:13px 'Segoe UI Variable Text','Segoe UI',sans-serif;user-select:none}
#top{height:42px;display:flex;align-items:center;gap:4px;padding:4px 150px 4px 8px;-webkit-app-region:drag}
#tabs{display:flex;gap:4px;min-width:0}
.tab{height:34px;width:210px;min-width:44px;flex:0 1 210px;display:flex;align-items:center;gap:9px;padding:0 6px 0 12px;border-radius:9px;color:${c.muted};-webkit-app-region:no-drag;transition:background .15s}
.tab:hover{background:${c.hover}}.tab.on{background:${c.tab};color:${c.text}}
.tab img{width:16px;height:16px;flex-shrink:0}.tab span{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
button{border:0;background:none;color:inherit;display:grid;place-items:center;border-radius:9px;width:34px;height:34px;flex-shrink:0;-webkit-app-region:no-drag}
button:hover{background:${c.hover}}button:disabled{opacity:.35;background:none}button:focus-visible{outline:2px solid #4c8dff}
button svg{width:18px;height:18px}.tab button{width:22px;height:22px;border-radius:6px}.tab button svg{width:13px;height:13px}
#row{height:50px;display:flex;align-items:center;gap:4px;padding:0 10px 6px}
form{flex:1;display:flex;min-width:0}
input{width:100%;height:40px;border:1px solid transparent;border-radius:12px;background:${c.field};color:${c.text};padding:0 16px;font:15px 'Segoe UI Variable Text','Segoe UI',sans-serif;outline:0;user-select:text}
input:focus{border-color:#4c8dff}#find{flex:0 0 240px;margin-left:6px}#find[hidden]{display:none}
#mode{margin-left:8px;padding:0 12px;color:${c.muted};white-space:nowrap}
#load{position:fixed;left:0;right:0;bottom:0;height:2px;overflow:hidden;opacity:0}#load.on{opacity:1}
#load i{display:block;width:35%;height:100%;background:#4c8dff;animation:run 1.1s infinite ease-in-out}@keyframes run{from{transform:translateX(-100%)}to{transform:translateX(300%)}}
</style></head><body>
<div id="top"><div id="tabs"></div><button id="add" aria-label="New tab" title="New tab (Ctrl+T)">${icon('<path d="M12 5v14M5 12h14"/>')}</button></div>
<div id="row">
<button id="back" aria-label="Back" title="Back">${icon('<path d="M19 12H5m6-6-6 6 6 6"/>')}</button>
<button id="forward" aria-label="Forward" title="Forward">${icon('<path d="M5 12h14m-6-6 6 6-6 6"/>')}</button>
<button id="reload" aria-label="Reload" title="Reload">${icon('<path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.5M20 4v4.5h-4.5"/>')}</button>
<button id="home" aria-label="Home" title="Home">${icon('<path d="m4 11 8-7 8 7v9h-5.5v-6h-5v6H4z"/>')}</button>
<form id="go"><input id="url" aria-label="Search or type a URL" placeholder="Search or type a URL" spellcheck="false" autocomplete="off"></form>
<form id="find" hidden><input id="q" aria-label="Find in page" placeholder="Find in page" spellcheck="false" autocomplete="off"></form>
${incognito ? '<div id="mode">Incognito</div>' : ''}</div><div id="load"><i></i></div>
<script>
const $=(id)=>document.getElementById(id);
const send=(cmd,arg)=>{location.href='${COMMAND_ORIGIN}'+cmd+'?'+encodeURIComponent(arg??'')};
const closeIcon='${icon('<path d="m6 6 12 12M18 6 6 18"/>')}';
for(const id of ['add','back','forward','reload','home'])$(id).onclick=()=>send(id);
$('go').onsubmit=(e)=>{e.preventDefault();const v=$('url').value.trim();if(v){$('url').blur();send('go',v)}};
$('url').onfocus=()=>$('url').select();
$('url').onkeydown=(e)=>{if(e.key==='Escape'){$('url').value=window.shown||'';$('url').blur()}};
$('find').onsubmit=(e)=>{e.preventDefault();send('findNext',$('q').value)};
$('q').oninput=()=>send('find',$('q').value);
const hideFind=()=>{$('find').hidden=true;send('findStop')};
$('q').onkeydown=(e)=>{if(e.key==='Escape')hideFind()};
window.focusUrl=()=>{$('url').focus();$('url').select()};
window.openFind=()=>{$('find').hidden=false;$('q').focus();$('q').select()};
window.draw=(s)=>{
 $('back').disabled=!s.back;$('forward').disabled=!s.forward;$('load').className=s.loading?'on':'';
 if(document.activeElement!==$('url')||window.active!==s.active)$('url').value=s.url;
 window.shown=s.url;window.active=s.active;
 $('tabs').replaceChildren(...s.tabs.map((t)=>{
  const d=document.createElement('div');d.className='tab'+(t.id===s.active?' on':'');d.title=t.title;
  if(t.icon){const i=document.createElement('img');i.src=t.icon;i.alt='';i.onerror=()=>i.remove();d.append(i)}
  const n=document.createElement('span');n.textContent=t.title;
  const x=document.createElement('button');x.innerHTML=closeIcon;x.setAttribute('aria-label','Close tab');
  x.onclick=(e)=>{e.stopPropagation();send('close',t.id)};
  d.onmousedown=(e)=>{if(e.button===0&&!e.target.closest('button')&&t.id!==window.active)send('select',t.id)};
  d.onauxclick=(e)=>{if(e.button===1)send('close',t.id)};
  d.oncontextmenu=(e)=>{e.preventDefault();send('menu',t.id)};
  d.append(n,x);return d;
 }));
};
</script></body></html>`;
}

export function openMiniWindow(opts: MiniWindowOptions): BrowserWindow {
  const bg = opts.light && !opts.incognito ? '#e9e9ec' : opts.incognito ? '#241f33' : '#2a2a2d';
  const win = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 520,
    minHeight: 360,
    title: opts.incognito ? 'Incognito' : 'New window',
    backgroundColor: bg,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: bg, symbolColor: opts.light && !opts.incognito ? '#1d1d1f' : '#f5f5f7', height: 42 },
    // The bar only ever shows our own markup; pages live in their own views below it
    webPreferences: { partition: 'px-mini-bar', contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenu(null);

  const tabs: MiniTab[] = [];
  let active: MiniTab | null = null;
  let nextId = 1;
  let barReady = false;
  let fullScreen = false;
  let drawQueued = false;

  const bar = (script: string): void => {
    if (barReady && !win.isDestroyed()) void win.webContents.executeJavaScript(script).catch(() => undefined);
  };

  const shownUrl = (tab: MiniTab): string => {
    const url = tab.pending || tab.failed || tab.view.webContents.getURL();
    return url.startsWith(opts.home) || url === 'about:blank' ? '' : url;
  };

  const draw = (): void => {
    if (drawQueued) return;
    drawQueued = true;
    setImmediate(() => {
      drawQueued = false;
      if (win.isDestroyed() || !active || active.view.webContents.isDestroyed()) return;
      const wc = active.view.webContents;
      const state = {
        active: active.id,
        url: shownUrl(active),
        back: wc.navigationHistory.canGoBack(),
        forward: wc.navigationHistory.canGoForward(),
        loading: wc.isLoadingMainFrame(),
        tabs: tabs.map((t) => ({
          id: t.id,
          icon: t.icon,
          title: shownUrl(t) ? t.pending || t.failed || t.view.webContents.getTitle() || shownUrl(t) : 'New Tab'
        }))
      };
      bar(`draw(${JSON.stringify(state)})`);
    });
  };

  const layout = (): void => {
    if (win.isDestroyed() || !active) return;
    const { width, height } = win.getContentBounds();
    const top = fullScreen ? 0 : BAR_HEIGHT;
    active.view.setBounds({ x: 0, y: top, width, height: Math.max(0, height - top) });
  };

  const select = (tab: MiniTab | undefined): void => {
    if (!tab || win.isDestroyed()) return;
    active = tab;
    layout();
    for (const t of tabs) t.view.setVisible(t === tab);
    tab.view.webContents.focus();
    draw();
  };

  const closeTab = (tab: MiniTab | undefined): void => {
    if (!tab) return;
    const at = tabs.indexOf(tab);
    if (at < 0) return;
    if (tabs.length === 1) {
      win.close();
      return;
    }
    tabs.splice(at, 1);
    if (active === tab) select(tabs[Math.min(at, tabs.length - 1)]);
    win.contentView.removeChildView(tab.view);
    if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    draw();
  };

  const load = (tab: MiniTab, url: string): void => {
    void tab.view.webContents.loadURL(url).catch(() => undefined);
  };

  const addTab = (url: string, show = true): void => {
    const view = new WebContentsView({
      webPreferences: { partition: opts.partition, contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    view.setBackgroundColor(opts.light ? '#ffffff' : '#1c1c1e');
    view.setVisible(false);
    const tab: MiniTab = { id: nextId++, view, icon: '', failed: '', pending: '' };
    tabs.push(tab);
    win.contentView.addChildView(view);
    const wc = view.webContents;

    wc.on('did-start-navigation', (_e, nextUrl, inPlace, isMainFrame) => {
      if (!isMainFrame || inPlace) return;
      tab.icon = '';
      tab.failed = '';
      tab.pending = nextUrl;
      draw();
    });
    const settled = (): void => {
      tab.pending = '';
      draw();
    };
    wc.on('did-navigate', settled);
    wc.on('did-navigate-in-page', draw);
    wc.on('did-stop-loading', settled);
    wc.on('page-title-updated', draw);
    wc.on('page-favicon-updated', (_e, icons) => {
      tab.icon = shownUrl(tab) ? icons[0] || '' : '';
      draw();
    });
    wc.on('did-fail-load', (_e, code, reason, failedUrl, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      tab.failed = failedUrl;
      tab.pending = '';
      let host = failedUrl;
      try {
        host = new URL(failedUrl).host || failedUrl;
      } catch {
        // Keep the raw address
      }
      wc.once('did-stop-loading', () => {
        if (!wc.isDestroyed()) void wc.executeJavaScript(opts.errorScript(host, reason)).catch(() => undefined);
      });
      draw();
    });
    wc.on('enter-html-full-screen', () => {
      fullScreen = true;
      layout();
    });
    wc.on('leave-html-full-screen', () => {
      fullScreen = false;
      layout();
    });
    wc.setWindowOpenHandler(({ url: target, disposition }) => {
      if (!/^https?:\/\//i.test(target)) return { action: 'deny' };
      if (disposition === 'foreground-tab' || disposition === 'background-tab') {
        addTab(target, disposition === 'foreground-tab');
        return { action: 'deny' };
      }
      // Sign-in popups need to keep talking to the page that opened them
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 560,
          height: 700,
          autoHideMenuBar: true,
          webPreferences: { partition: opts.partition, contextIsolation: true, nodeIntegration: false, sandbox: true }
        }
      };
    });
    wc.on('context-menu', (_e, params) => {
      const template = buildPageMenu(wc, params, {
        window: win,
        openInNewTab: (target) => addTab(target, target.startsWith('view-source:')),
        openInNewWindow: (target) => opts.openWindow(target),
        openInIncognito: (target) => opts.openIncognito(target),
        searchUrl: opts.searchUrl,
        translatePage: () => load(tab, `https://translate.google.com/translate?sl=auto&tl=bn&u=${encodeURIComponent(wc.getURL())}`),
        screenshot: async () => {
          const shot = await wc.capturePage();
          const res = await dialog.showSaveDialog(win, {
            defaultPath: `screenshot-${Date.now()}.png`,
            filters: [{ name: 'PNG Image', extensions: ['png'] }]
          });
          if (!res.canceled && res.filePath) await fs.promises.writeFile(res.filePath, shot.toPNG()).catch(() => undefined);
        }
      });
      Menu.buildFromTemplate(template).popup({ window: win });
    });
    wc.on('before-input-event', onKey);
    wc.on('render-process-gone', draw);

    load(tab, url);
    if (show) {
      select(tab);
      if (url === opts.home) focusUrl();
    } else draw();
  };

  const focusUrl = (): void => {
    if (win.isDestroyed()) return;
    win.webContents.focus();
    bar('focusUrl()');
  };

  function onKey(event: Electron.Event, input: Electron.Input): void {
    if (input.type !== 'keyDown' || !active) return;
    const wc = active.view.webContents;
    const ctrl = input.control || input.meta;
    const key = input.key.toLowerCase();
    if (input.alt && !ctrl && key === 'arrowleft') wc.navigationHistory.goBack();
    else if (input.alt && !ctrl && key === 'arrowright') wc.navigationHistory.goForward();
    else if (input.alt && key === 'home') load(active, opts.home);
    else if (key === 'f5' || (ctrl && key === 'r')) wc.reload();
    else if (key === 'f11') win.setFullScreen(!win.isFullScreen());
    else if (key === 'f12' || (ctrl && input.shift && key === 'i')) wc.toggleDevTools();
    else if (ctrl && input.shift && key === 'n') opts.openIncognito();
    else if (ctrl && input.alt) return; // AltGr typing
    else if (ctrl && key === 'tab') {
      select(tabs[(tabs.indexOf(active) + (input.shift ? tabs.length - 1 : 1)) % tabs.length]);
    } else if (ctrl && input.shift) return;
    else if (ctrl && key === 'n') opts.openWindow();
    else if (ctrl && key === 't') addTab(opts.home);
    else if (ctrl && key === 'w') closeTab(active);
    else if (ctrl && key === 'l') focusUrl();
    else if (ctrl && key === 'f') {
      win.webContents.focus();
      bar('openFind()');
    } else if (ctrl && key === 'p') wc.print();
    else if (ctrl && key === 'u' && /^https?:/i.test(wc.getURL())) addTab(`view-source:${wc.getURL()}`);
    else if (ctrl && (key === '=' || key === '+')) wc.setZoomFactor(Math.min(3, wc.getZoomFactor() + 0.1));
    else if (ctrl && key === '-') wc.setZoomFactor(Math.max(0.3, wc.getZoomFactor() - 0.1));
    else if (ctrl && key === '0') wc.setZoomFactor(1);
    else if (ctrl && /^[1-9]$/.test(key)) select(key === '9' ? tabs[tabs.length - 1] : tabs[Number(key) - 1]);
    else return;
    event.preventDefault();
  }

  win.webContents.on('before-input-event', onKey);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
    if (!event.url.startsWith(COMMAND_ORIGIN) || !active) return;
    const [cmd, raw = ''] = event.url.slice(COMMAND_ORIGIN.length).split('?');
    const arg = decodeURIComponent(raw);
    const wc = active.view.webContents;
    const byId = tabs.find((t) => t.id === Number(arg));
    if (cmd === 'add') addTab(opts.home);
    else if (cmd === 'select') select(byId);
    else if (cmd === 'close') closeTab(byId);
    else if (cmd === 'menu' && byId) {
      Menu.buildFromTemplate([
        { label: 'New tab', click: () => addTab(opts.home) },
        { label: 'Reload', click: () => byId.view.webContents.reload() },
        { type: 'separator' },
        { label: 'Close this tab', click: () => closeTab(byId) },
        { label: 'Close other tabs', enabled: tabs.length > 1, click: () => tabs.filter((t) => t !== byId).forEach(closeTab) },
        { label: 'Close all tabs', click: () => win.close() }
      ]).popup({ window: win });
    }
    else if (cmd === 'back') wc.navigationHistory.goBack();
    else if (cmd === 'forward') wc.navigationHistory.goForward();
    else if (cmd === 'reload') wc.reload();
    else if (cmd === 'home') load(active, opts.home);
    else if (cmd === 'go') {
      load(active, opts.toUrl(arg));
      wc.focus();
    } else if (cmd === 'find' || cmd === 'findNext') {
      // Electron's findNext flag means "start a new search"
      if (arg) wc.findInPage(arg, { findNext: cmd === 'find' });
      else wc.stopFindInPage('clearSelection');
    } else if (cmd === 'findStop') {
      wc.stopFindInPage('clearSelection');
      wc.focus();
    }
  });

  win.on('resize', layout);
  win.on('closed', () => {
    for (const t of tabs) if (!t.view.webContents.isDestroyed()) t.view.webContents.close();
    tabs.length = 0;
    active = null;
  });

  void win
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(barHtml(opts.light && !opts.incognito, opts.incognito))}`)
    .then(() => {
      barReady = true;
      draw();
      focusUrl();
    })
    .catch(() => undefined);
  addTab(opts.firstUrl || opts.home);
  return win;
}
