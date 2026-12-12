import { BrowserWindow, nativeImage, NativeImage, nativeTheme } from 'electron';

/** Our own line icons for the right-click menu, drawn once at startup into small images. */
const PATHS: Record<string, string> = {
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  forward: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.3-5.7L20 8.5M20 4v4.5h-4.5"/>',
  spark: '<path d="M12 3c.5 5 4 8.5 9 9-5 .5-8.5 4-9 9-.5-5-4-8.5-9-9 5-.5 8.5-4 9-9Z"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  print: '<path d="M7 8V4h10v4M7 17H4v-7.5A1.5 1.5 0 0 1 5.5 8h13A1.5 1.5 0 0 1 20 9.5V17h-3M7 14h10v6H7z"/>',
  pdf: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h4"/>',
  camera: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z"/><circle cx="12" cy="13" r="3.5"/>',
  translate: '<path d="M3.5 6h10M8.5 3.5V6c0 4-2 7-5 8.5M6 9.5c1 2.5 3.5 4.5 6 5M11.5 20.5l4.5-10 4.5 10M13 17.5h6"/>',
  lens: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><circle cx="12" cy="12" r="3.5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  sound: '<path d="M4 10v4h3l5 4V6L7 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 10v4h3l5 4V6L7 10z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8M8 10.5h5M10.5 8v5"/>',
  code: '<path d="m8 8-4.5 4L8 16M16 8l4.5 4L16 16M13.5 5l-3 14"/>',
  inspect: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5V11M11 20H6.5A2.5 2.5 0 0 1 4 17.5v-5"/><path d="m13 13 7.5 2.5-3.3 1.2-1.2 3.3z"/>',
  tools: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  tab: '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M12 9.5v6M9 12.5h6"/>',
  window: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/>',
  incognito: '<path d="M3 11h18M6.5 11 8 5.5h8l1.5 5.5"/><circle cx="7.5" cy="16.5" r="2.8"/><circle cx="16.5" cy="16.5" r="2.8"/><path d="M10.3 16a2 2 0 0 1 3.4 0"/>',
  download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 20h14"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4 17.5 5-4.5 4 3.5 3-2.5 4 3.5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>',
  play: '<path d="M8 5.5v13l10-6.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  loop: '<path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11.5" width="6.5" height="5" rx="1"/>',
  speed: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="m12 16 4-5"/>',
  cut: '<circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.5 16 19 4M15.5 16 5 4"/>',
  paste: '<path d="M9 4h6v3H9z"/><path d="M15 5.5h2.5A1.5 1.5 0 0 1 19 7v12.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5V7a1.5 1.5 0 0 1 1.5-1.5H9"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  select: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M9 12h6"/>',
  emoji: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14.5a4 4 0 0 0 7 0M9 9.5v.5M15 9.5v.5"/>',
  console: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 10 2.5 2L7 14M12 14h5"/>',
  network: '<path d="M4 18h3l3-12 4 12 3-6h3"/>',
  storage: '<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>',
  trash: '<path d="M4 6.5h16M9 6.5V4h6v2.5M6 6.5 7 20h10l1-13.5M10 10.5v6M14 10.5v6"/>',
  dictionary: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19"/><path d="M9 8h6"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 14h2M14 18v2M17 17h3v3h-3"/>',
  text: '<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>'
};

export type MenuIconName = keyof typeof PATHS;

let icons: Record<string, { dark: NativeImage; light: NativeImage }> = {};
let started = false;

/** Draws every icon once in a hidden page; menus shown before it finishes simply have no icons. */
export function prepareMenuIcons(): void {
  if (started) return;
  started = true;
  const painter = new BrowserWindow({
    show: false,
    width: 64,
    height: 64,
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, partition: 'px-menu-icons' }
  });
  const draw = `(async () => {
    const paths = ${JSON.stringify(PATHS)};
    const out = {};
    for (const [name, d] of Object.entries(paths)) {
      for (const [tone, color] of [['dark', '#d6d6dc'], ['light', '#45454a']]) {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
        const img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await img.decode();
        const c = document.createElement('canvas');
        c.width = c.height = 32;
        c.getContext('2d').drawImage(img, 0, 0, 32, 32);
        (out[name] ||= {})[tone] = c.toDataURL('image/png');
      }
    }
    return out;
  })()`;
  void painter
    .loadURL('data:text/html,<meta charset=utf-8>')
    .then(() => painter.webContents.executeJavaScript(draw))
    .then((drawn: Record<string, { dark: string; light: string }>) => {
      const ready: typeof icons = {};
      for (const [name, tones] of Object.entries(drawn)) {
        const make = (url: string) =>
          nativeImage.createFromBuffer(nativeImage.createFromDataURL(url).toPNG(), { scaleFactor: 2 });
        ready[name] = { dark: make(tones.dark), light: make(tones.light) };
      }
      icons = ready;
    })
    .catch(() => undefined)
    .finally(() => {
      if (!painter.isDestroyed()) painter.destroy();
    });
}

export function menuIcon(name: MenuIconName): NativeImage | undefined {
  const set = icons[name];
  if (!set) return undefined;
  return nativeTheme.shouldUseDarkColors ? set.dark : set.light;
}
