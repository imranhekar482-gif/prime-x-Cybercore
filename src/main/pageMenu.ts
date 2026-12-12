import { app, BrowserWindow, clipboard, dialog, MenuItemConstructorOptions, WebContents } from 'electron';
import QRCode from 'qrcode';
import { menuIcon, type MenuIconName } from './menuIcons';

/** What the page menu needs from the browser around the page */
export interface PageMenuHost {
  openInNewTab: (url: string) => void;
  openInNewWindow: (url: string) => void;
  openInIncognito: (url: string) => void;
  /** Leave out where there is no Gemini panel */
  askGemini?: () => void;
  screenshot: () => void;
  translatePage: () => void;
  /** Developer tools docked beside the page; without it they open in their own window */
  devTools?: {
    open: (separate?: boolean) => void;
    isOpen: () => boolean;
    frontend: () => WebContents | null;
  };
  searchUrl: (text: string) => string;
  /** Window used for save dialogs */
  window: Electron.BrowserWindow;
}

const clip = (text: string, max = 22): string => {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max)}…` : one;
};

/** Tracking bits that sites add to links; a clean link is easier to share */
export function cleanLink(url: string): string {
  try {
    const u = new URL(url);
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|igshid$|mc_eid$|si$|ref_src$|_hsenc$|_hsmi$|yclid$|dclid$|msclkid$|spm$|share_)/i.test(key)) {
        u.searchParams.delete(key);
      }
    }
    return u.toString();
  } catch {
    return url;
  }
}

function fileNameFor(title: string): string {
  return (title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 100) || 'page';
}

const ICON_FOR: Array<[RegExp, MenuIconName]> = [
  [/^Back$/, 'back'], [/^Forward$/, 'forward'], [/^Reload$/, 'reload'], [/^Hard reload/, 'reload'],
  [/^Ask Gemini/, 'spark'], [/^Save as…|^Save link|^Save (image|video|audio)/, 'download'], [/^Print/, 'print'],
  [/^Save as PDF/, 'pdf'], [/^Take screenshot/, 'camera'], [/^Open in reading mode/, 'text'], [/^Create QR/, 'qr'], [/^Print selection/, 'print'], [/^Translate/, 'translate'], [/Google Lens/, 'lens'],
  [/^Copy (page address|link address|clean)/, 'link'], [/^Copy (image address|video address|audio address)/, 'link'],
  [/^Copy image$/, 'image'], [/^Copy page title|^Copy link text/, 'text'], [/^Copy$/, 'copy'],
  [/^Mute/, 'mute'], [/^Unmute/, 'sound'], [/^Zoom/, 'zoom'], [/^View (page|frame) source/, 'code'],
  [/^Inspect/, 'inspect'], [/^Developer tools/, 'tools'], [/^Open link in new tab|^Open (image|video|audio) in new tab/, 'tab'],
  [/^Open link in new window/, 'window'], [/^Open link in Incognito/, 'incognito'], [/^Search Google|^Go to /, 'search'],
  [/^Play$/, 'play'], [/^Pause$/, 'pause'], [/^Picture in picture/, 'pip'], [/^Speed/, 'speed'],
  [/^Cut$/, 'cut'], [/^Paste/, 'paste'], [/^Undo/, 'undo'], [/^Redo/, 'redo'], [/^Select all/, 'select'],
  [/^Emoji/, 'emoji'], [/^Add to dictionary/, 'dictionary'], [/^Console/, 'console'], [/^Network/, 'network'],
  [/^Sources|^Elements/, 'code'], [/^Application/, 'storage'], [/^Copy page source/, 'copy'], [/^Save page source/, 'save'],
  [/^Clear this site/, 'trash'], [/^Copy all links|^Copy link to highlight/, 'link']
];

/** Puts an icon on every item we have one for; checkboxes keep their tick instead */
function withIcons(items: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
  return items.map((item) => {
    const next = { ...item };
    if (item.submenu && Array.isArray(item.submenu)) next.submenu = withIcons(item.submenu as MenuItemConstructorOptions[]);
    if (item.label && item.type !== 'checkbox' && !item.icon) {
      const hit = ICON_FOR.find(([re]) => re.test(item.label as string));
      const icon = hit && menuIcon(hit[1]);
      if (icon) next.icon = icon;
    }
    return next;
  });
}

const esc = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** A small window with a QR code for the page, so a phone can open it */
async function showQr(url: string, parent: BrowserWindow): Promise<void> {
  const img = await QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: 'M' });
  const w = new BrowserWindow({
    parent, width: 380, height: 500, resizable: false, minimizable: false, maximizable: false,
    title: 'QR code for this page', backgroundColor: '#1f1f23', autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, partition: 'px-qr' }
  });
  const html = `<!doctype html><meta charset=utf-8><title>QR code for this page</title><style>body{margin:0;font:13px system-ui;background:#1f1f23;color:#ddd;text-align:center;padding:18px}img{width:300px;height:300px;border-radius:14px;background:#fff}p{word-break:break-all;color:#aaa;margin:12px 6px}a{display:inline-block;margin-top:6px;padding:9px 22px;border-radius:20px;background:#4c8dff;color:#fff;text-decoration:none}</style><img src="${img}"><p>${esc(url)}</p><a href="${img}" download="qr-code.png">Download</a>`;
  void w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
}

/** Prints only the selected part of a page */
async function printSelection(wc: WebContents): Promise<void> {
  const html: string = await wc
    .executeJavaScript(`(()=>{const s=getSelection();if(!s||!s.rangeCount)return '';const d=document.createElement('div');for(let i=0;i<s.rangeCount;i++)d.appendChild(s.getRangeAt(i).cloneContents());return d.innerHTML})()`)
    .catch(() => '');
  if (!html) return;
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false, partition: 'px-print' } });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><meta charset=utf-8><base href="${esc(wc.getURL())}"><style>body{font:15px/1.6 system-ui;margin:24px}img{max-width:100%}</style>${html}`));
  w.webContents.print({}, () => { if (!w.isDestroyed()) w.destroy(); });
}

/** Reading mode: shows the page's main text cleanly on top of the page; Esc or × closes it */
const READING_MODE = `(()=>{
  const old=document.getElementById('__px_reader');if(old){old.remove();document.documentElement.style.overflow='';return;}
  const cands=[...document.querySelectorAll('article,main,[role=main],.post,.article,.entry-content,#content,.content')];
  let best=null,score=0;
  for(const el of cands.length?cands:[document.body]){const n=[...el.querySelectorAll('p')].reduce((a,p)=>a+p.innerText.length,0);if(n>score){score=n;best=el;}}
  if(!best||score<200){const ps=[...document.querySelectorAll('p')];const m=new Map();ps.forEach(p=>{const k=p.parentElement;m.set(k,(m.get(k)||0)+p.innerText.length)});for(const [k,v] of m)if(v>score){score=v;best=k;}}
  best=best||document.body;
  const box=document.createElement('div');box.id='__px_reader';
  const c=best.cloneNode(true);
  c.querySelectorAll('script,style,noscript,iframe,nav,aside,footer,header,form,button,input,svg,video,[aria-hidden=true],.ad,.ads,[class*=advert],[id*=ad-]').forEach(e=>e.remove());
  c.querySelectorAll('*').forEach(e=>{e.removeAttribute('style');e.removeAttribute('class')});
  const h=document.createElement('h1');h.textContent=document.title;
  const x=document.createElement('button');x.textContent='×';x.title='Close reading mode (Esc)';
  const st=document.createElement('style');
  st.textContent='#__px_reader{position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#f7f3ea;color:#222;font:19px/1.75 Georgia,serif;padding:48px 0}#__px_reader>.in{max-width:720px;margin:0 auto;padding:0 28px}#__px_reader h1{font:700 32px/1.25 system-ui;margin:0 0 24px}#__px_reader img{max-width:100%;height:auto;border-radius:8px}#__px_reader a{color:#1a5fd0}#__px_reader>button{position:fixed;top:14px;right:20px;width:38px;height:38px;border-radius:50%;border:0;background:#222;color:#fff;font-size:22px;cursor:pointer}@media(prefers-color-scheme:dark){#__px_reader{background:#1d1d20;color:#ddd}#__px_reader a{color:#8ab4ff}#__px_reader>button{background:#eee;color:#111}}';
  const inner=document.createElement('div');inner.className='in';inner.append(h,c);
  box.append(st,x,inner);document.documentElement.append(box);document.documentElement.style.overflow='hidden';
  const close=()=>{box.remove();document.documentElement.style.overflow='';removeEventListener('keydown',k,true)};
  const k=e=>{if(e.key==='Escape')close()};x.onclick=close;addEventListener('keydown',k,true);
})()`;

/** Opens developer tools on one panel */
function openPanel(wc: WebContents, panel: string, host: PageMenuHost): void {
  const front = () => host.devTools?.frontend() ?? wc.devToolsWebContents;
  const show = () => void front()?.executeJavaScript(`DevToolsAPI.showPanel(${JSON.stringify(panel)})`).catch(() => undefined);
  const open = host.devTools?.isOpen() ?? wc.isDevToolsOpened();
  if (open) {
    show();
    front()?.focus();
    return;
  }
  wc.once('devtools-opened', () => setTimeout(show, 300));
  if (host.devTools) host.devTools.open();
  else wc.openDevTools({ mode: 'detach', activate: true });
}

/** Right-click menu for a web page, in the spirit of Chrome's but with more to do */
export function buildPageMenu(
  wc: WebContents,
  params: Electron.ContextMenuParams,
  host: PageMenuHost,
  extra: MenuItemConstructorOptions[] = []
): MenuItemConstructorOptions[] {
  const items: MenuItemConstructorOptions[] = [];
  const sep = (): void => {
    if (items.length && items[items.length - 1].type !== 'separator') items.push({ type: 'separator' });
  };
  const link = /^https?:/i.test(params.linkURL) ? params.linkURL : '';
  const src = /^(https?|data|blob):/i.test(params.srcURL) ? params.srcURL : '';
  const selection = params.selectionText.trim();
  const pageUrl = wc.getURL();
  const isWebPage = /^https?:/i.test(pageUrl);
  const flags = params.editFlags;
  const toolsOpen = (): boolean => host.devTools?.isOpen() ?? wc.isDevToolsOpened();
  const openTools = (): void => {
    if (host.devTools) host.devTools.open();
    else wc.openDevTools({ mode: 'detach', activate: true });
  };

  // Typing: spelling first, like Chrome
  if (params.isEditable) {
    if (params.misspelledWord) {
      for (const word of params.dictionarySuggestions.slice(0, 5)) {
        items.push({ label: word, click: () => wc.replaceMisspelling(word) });
      }
      if (!params.dictionarySuggestions.length) items.push({ label: 'No spelling suggestions', enabled: false });
      items.push({
        label: 'Add to dictionary',
        click: () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord)
      });
      sep();
    }
    items.push(
      { label: 'Undo', accelerator: 'Ctrl+Z', registerAccelerator: false, enabled: flags.canUndo, click: () => wc.undo() },
      { label: 'Redo', accelerator: 'Ctrl+Y', registerAccelerator: false, enabled: flags.canRedo, click: () => wc.redo() }
    );
    sep();
    items.push(
      { label: 'Cut', accelerator: 'Ctrl+X', registerAccelerator: false, enabled: flags.canCut, click: () => wc.cut() },
      { label: 'Copy', accelerator: 'Ctrl+C', registerAccelerator: false, enabled: flags.canCopy, click: () => wc.copy() },
      { label: 'Paste', accelerator: 'Ctrl+V', registerAccelerator: false, enabled: flags.canPaste, click: () => wc.paste() },
      {
        label: 'Paste as plain text',
        accelerator: 'Ctrl+Shift+V',
        registerAccelerator: false,
        enabled: flags.canPaste,
        click: () => wc.pasteAndMatchStyle()
      },
      { label: 'Select all', accelerator: 'Ctrl+A', registerAccelerator: false, enabled: flags.canSelectAll, click: () => wc.selectAll() },
      { label: 'Emoji', accelerator: 'Win+.', registerAccelerator: false, click: () => app.showEmojiPanel() }
    );
    sep();
  }

  // Selected text
  if (selection && !params.isEditable) {
    items.push({ label: 'Copy', accelerator: 'Ctrl+C', registerAccelerator: false, click: () => wc.copy() });
  }
  if (selection && isWebPage) {
    items.push({
      label: 'Copy link to highlight',
      click: () => {
        const words = selection.replace(/\s+/g, ' ').slice(0, 300);
        const base = pageUrl.split('#')[0];
        clipboard.writeText(`${base}#:~:text=${encodeURIComponent(words).replace(/-/g, '%2D')}`);
      }
    });
  }
  if (selection) {
    items.push(
      { label: `Search Google for “${clip(selection)}”`, click: () => host.openInNewTab(host.searchUrl(selection)) },
      {
        label: `Translate “${clip(selection)}” to Bangla`,
        click: () =>
          host.openInNewTab(`https://translate.google.com/?sl=auto&tl=bn&op=translate&text=${encodeURIComponent(selection.slice(0, 4000))}`)
      }
    );
    items.push({ label: 'Print selection…', click: () => void printSelection(wc) });
    if (/^\S+\.\S{2,}$/.test(selection) && !/\s/.test(selection)) {
      const url = /^https?:\/\//i.test(selection) ? selection : `https://${selection}`;
      items.push({ label: `Go to ${clip(selection, 30)}`, click: () => host.openInNewTab(url) });
    }
    sep();
  }

  // A link
  if (link) {
    items.push(
      { label: 'Open link in new tab', click: () => host.openInNewTab(link) },
      { label: 'Open link in new window', click: () => host.openInNewWindow(link) },
      { label: 'Open link in Incognito window', click: () => host.openInIncognito(link) },
      { type: 'separator' },
      { label: 'Save link as…', click: () => wc.downloadURL(link) },
      { label: 'Copy link address', click: () => clipboard.writeText(link) },
      ...(cleanLink(link) !== link
        ? [{ label: 'Copy clean link (no tracking)', click: () => clipboard.writeText(cleanLink(link)) }]
        : []),
      ...(params.linkText.trim()
        ? [{ label: 'Copy link text', click: () => clipboard.writeText(params.linkText.trim()) }]
        : [])
    );
    sep();
  }

  // An image
  if (params.mediaType === 'image' && src) {
    items.push(
      { label: 'Open image in new tab', click: () => host.openInNewTab(src) },
      { label: 'Save image as…', click: () => wc.downloadURL(src) },
      { label: 'Copy image', click: () => wc.copyImageAt(params.x, params.y) },
      { label: 'Copy image address', click: () => clipboard.writeText(src) }
    );
    if (/^https?:/i.test(src)) {
      items.push({
        label: 'Search image with Google Lens',
        click: () => host.openInNewTab(`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(src)}`)
      });
    }
    sep();
  }

  // Video and audio
  if ((params.mediaType === 'video' || params.mediaType === 'audio') && src) {
    const media = params.mediaFlags;
    const at = `document.elementFromPoint(${Math.round(params.x)}, ${Math.round(params.y)})?.closest('video, audio')`;
    const run = (code: string) => () => void wc.executeJavaScript(`(() => { const m = ${at}; if (m) { ${code} } })()`, true).catch(() => undefined);
    items.push(
      { label: media.isPaused ? 'Play' : 'Pause', click: run('m.paused ? m.play() : m.pause()') },
      { label: media.isMuted ? 'Unmute' : 'Mute', click: run('m.muted = !m.muted') },
      { label: 'Loop', type: 'checkbox', checked: media.isLooping, click: run('m.loop = !m.loop') },
      { label: 'Show controls', type: 'checkbox', checked: media.isControlsVisible, click: run('m.controls = !m.controls') }
    );
    if (params.mediaType === 'video') {
      items.push(
        { label: 'Picture in picture', enabled: media.canShowPictureInPicture !== false, click: run('m.requestPictureInPicture?.().catch(() => {})') },
        { label: 'Speed 1.5×', click: run('m.playbackRate = m.playbackRate === 1.5 ? 1 : 1.5') },
        { label: 'Speed 2×', click: run('m.playbackRate = m.playbackRate === 2 ? 1 : 2') }
      );
    }
    if (/^https?:/i.test(src)) {
      items.push(
        { label: `Save ${params.mediaType} as…`, click: () => wc.downloadURL(src) },
        { label: `Open ${params.mediaType} in new tab`, click: () => host.openInNewTab(src) },
        { label: `Copy ${params.mediaType} address`, click: () => clipboard.writeText(src) }
      );
    }
    sep();
  }

  // The page itself, when nothing more specific was clicked
  if (!link && !selection && !params.isEditable && params.mediaType === 'none') {
    const history = wc.navigationHistory;
    items.push(
      { label: 'Back', accelerator: 'Alt+Left', registerAccelerator: false, enabled: history.canGoBack(), click: () => history.goBack() },
      { label: 'Forward', accelerator: 'Alt+Right', registerAccelerator: false, enabled: history.canGoForward(), click: () => history.goForward() },
      { label: 'Reload', accelerator: 'Ctrl+R', registerAccelerator: false, click: () => wc.reload() },
      { label: 'Hard reload (skip cache)', accelerator: 'Ctrl+Shift+R', registerAccelerator: false, click: () => wc.reloadIgnoringCache() }
    );
    sep();
    if (host.askGemini) {
      const ask = host.askGemini;
      items.push({ label: 'Ask Gemini', click: () => ask() });
      sep();
    }
    items.push(
      {
        label: 'Save as…',
        accelerator: 'Ctrl+S',
        registerAccelerator: false,
        enabled: isWebPage,
        click: async () => {
          const res = await dialog.showSaveDialog(host.window, {
            defaultPath: `${fileNameFor(wc.getTitle())}.html`,
            filters: [
              { name: 'Webpage, complete', extensions: ['html'] },
              { name: 'Webpage, single file', extensions: ['mhtml'] }
            ]
          });
          if (!res.canceled && res.filePath) {
            await wc.savePage(res.filePath, /\.mhtml$/i.test(res.filePath) ? 'MHTML' : 'HTMLComplete').catch(() => undefined);
          }
        }
      },
      { label: 'Print…', accelerator: 'Ctrl+P', registerAccelerator: false, click: () => wc.print() },
      {
        label: 'Save as PDF…',
        enabled: isWebPage,
        click: async () => {
          const res = await dialog.showSaveDialog(host.window, {
            defaultPath: `${fileNameFor(wc.getTitle())}.pdf`,
            filters: [{ name: 'PDF', extensions: ['pdf'] }]
          });
          if (res.canceled || !res.filePath) return;
          const data = await wc.printToPDF({ printBackground: true }).catch(() => null);
          if (data) await import('fs').then((fs) => fs.promises.writeFile(res.filePath as string, data)).catch(() => undefined);
        }
      },
      { label: 'Take screenshot', click: () => host.screenshot() },
      { label: 'Open in reading mode', accelerator: 'Alt+Shift+R', registerAccelerator: false, enabled: isWebPage, click: () => void wc.executeJavaScript(READING_MODE).catch(() => undefined) },
      { label: 'Create QR code for this page', enabled: isWebPage, click: () => void showQr(pageUrl, host.window).catch(() => undefined) },
      { label: 'Translate page to Bangla', enabled: isWebPage, click: () => host.translatePage() },
      {
        label: 'Search this page with Google Lens',
        enabled: isWebPage,
        click: () => host.openInNewTab(`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(pageUrl)}`)
      }
    );
    sep();
    items.push(
      { label: 'Copy page address', click: () => clipboard.writeText(pageUrl) },
      ...(cleanLink(pageUrl) !== pageUrl
        ? [{ label: 'Copy clean page address (no tracking)', click: () => clipboard.writeText(cleanLink(pageUrl)) }]
        : []),
      { label: 'Copy page title', click: () => clipboard.writeText(wc.getTitle()) },
      { label: 'Select all', accelerator: 'Ctrl+A', registerAccelerator: false, click: () => wc.selectAll() },
      {
        label: wc.isAudioMuted() ? 'Unmute this tab' : 'Mute this tab',
        click: () => wc.setAudioMuted(!wc.isAudioMuted())
      },
      {
        label: 'Zoom',
        submenu: [
          { label: 'Zoom in', accelerator: 'Ctrl+=', registerAccelerator: false, click: () => wc.setZoomFactor(Math.min(3, wc.getZoomFactor() + 0.1)) },
          { label: 'Zoom out', accelerator: 'Ctrl+-', registerAccelerator: false, click: () => wc.setZoomFactor(Math.max(0.3, wc.getZoomFactor() - 0.1)) },
          { label: 'Reset to 100%', accelerator: 'Ctrl+0', registerAccelerator: false, click: () => wc.setZoomFactor(1) }
        ]
      }
    );
    sep();
  }

  if (extra.length) {
    items.push(...extra);
    sep();
  }

  // Tools for anyone building or checking a site
  const viewSource = isWebPage
    ? [
        {
          label: 'View page source',
          accelerator: 'Ctrl+U',
          registerAccelerator: false,
          click: () => host.openInNewTab(`view-source:${pageUrl}`)
        }
      ]
    : [];
  items.push(
    ...viewSource,
    ...(params.frameURL && params.frameURL !== pageUrl && /^https?:/i.test(params.frameURL)
      ? [{ label: 'View frame source', click: () => host.openInNewTab(`view-source:${params.frameURL}`) }]
      : []),
    {
      label: 'Developer tools',
      submenu: [
        { label: 'Elements', click: () => openPanel(wc, 'elements', host) },
        { label: 'Console', accelerator: 'Ctrl+Shift+J', registerAccelerator: false, click: () => openPanel(wc, 'console', host) },
        { label: 'Sources', click: () => openPanel(wc, 'sources', host) },
        { label: 'Network', click: () => openPanel(wc, 'network', host) },
        { label: 'Application (cookies and storage)', click: () => openPanel(wc, 'resources', host) },
        { type: 'separator' },
        {
          label: 'Copy page source (HTML)',
          enabled: isWebPage,
          click: async () => {
            const html = await wc.executeJavaScript('document.documentElement.outerHTML').catch(() => '');
            if (html) clipboard.writeText(`<!DOCTYPE html>\n${html}`);
          }
        },
        {
          label: 'Save page source…',
          enabled: isWebPage,
          click: async () => {
            const res = await dialog.showSaveDialog(host.window, {
              defaultPath: `${fileNameFor(wc.getTitle())}-source.html`,
              filters: [{ name: 'HTML', extensions: ['html'] }]
            });
            if (res.canceled || !res.filePath) return;
            const html = await wc.executeJavaScript('document.documentElement.outerHTML').catch(() => '');
            if (html) await import('fs').then((fs) => fs.promises.writeFile(res.filePath as string, `<!DOCTYPE html>\n${html}`)).catch(() => undefined);
          }
        },
        {
          label: 'Copy all links on this page',
          enabled: isWebPage,
          click: async () => {
            const links = await wc
              .executeJavaScript('[...new Set([...document.links].map((a) => a.href).filter((h) => /^https?:/.test(h)))].join("\\n")')
              .catch(() => '');
            if (links) clipboard.writeText(links);
          }
        },
        {
          label: "Clear this site's data and reload",
          enabled: isWebPage,
          click: async () => {
            await wc.session.clearStorageData({ origin: new URL(pageUrl).origin }).catch(() => undefined);
            wc.reloadIgnoringCache();
          }
        }
      ]
    },
    {
      label: 'Inspect',
      accelerator: 'Ctrl+Shift+I',
      registerAccelerator: false,
      click: () => {
        if (toolsOpen()) wc.inspectElement(params.x, params.y);
        else {
          wc.once('devtools-opened', () => setTimeout(() => wc.inspectElement(params.x, params.y), 200));
          openTools();
        }
      }
    }
  );
  return withIcons(items);
}
