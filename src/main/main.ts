import { app, BrowserWindow, dialog, ipcMain, Menu, protocol } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { SecurityVaultManager } from './security';
import { setupAutoUpdater } from './updater';

// Stealth Chrome-styled data directory (isolated from real Google Chrome User Data)
const devProfileDir = !app.isPackaged ? process.env.PXCC_DEV_PROFILE : undefined;
const stealthUserDataDir = devProfileDir || path.join(app.getPath('appData'), 'Google', 'ChromeData');
try {
  const legacyDir = path.join(app.getPath('appData'), 'PRIME X CYBERCORE');
  if (!devProfileDir && !fs.existsSync(stealthUserDataDir) && fs.existsSync(legacyDir)) {
    fs.mkdirSync(stealthUserDataDir, { recursive: true });
    for (const fname of ['primex-cybercore-store.json']) {
      const src = path.join(legacyDir, fname);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(stealthUserDataDir, 'ChromeProfileData.json'));
      }
    }
  } else {
    fs.mkdirSync(stealthUserDataDir, { recursive: true });
  }
  app.setPath('userData', stealthUserDataDir);
} catch {
  // Keep default if directory setup fails
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'cybercore',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  },
  {
    scheme: 'crx',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: true
    }
  }
]);

let mainWindow: BrowserWindow | null = null;
let security: SecurityVaultManager;
let coreBooted = false;

function resolveAppIcon(): string | undefined {
  const candidates = [
    path.join(__dirname, '..', '..', 'build', 'icon.ico'),
    path.join(process.resourcesPath || '', 'build', 'icon.ico')
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function bootCoreEngine(win: BrowserWindow): void {
  if (coreBooted) {
    if (security.isVaultPresent()) {
      void win.loadURL('cybercore://app/index.html');
    } else {
      void win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
    }
    return;
  }

  coreBooted = true;
  if (security.isVaultPresent()) {
    const coreCode = security.getAsset('main-core.js');
    if (!coreCode) {
      throw new Error('Encrypted core payload missing.');
    }
    const mod: {
      exports: { initCyberApp?: (w: BrowserWindow, vaultMode: boolean) => void };
    } = { exports: {} };
    const loaderFn = new Function(
      'exports',
      'require',
      'module',
      '__filename',
      '__dirname',
      coreCode
    );
    loaderFn(mod.exports, require, mod, path.join(__dirname, 'mainCore.js'), __dirname);
    if (typeof mod.exports.initCyberApp !== 'function') {
      throw new Error('Invalid core entry point.');
    }
    mod.exports.initCyberApp(win, true);
  } else {
    // Development mode fallback without vault
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const devCore = require('./mainCore') as {
      initCyberApp: (w: BrowserWindow, vaultMode: boolean) => void;
    };
    devCore.initCyberApp(win, false);
  }
}

function registerCyberProtocol(): void {
  protocol.handle('cybercore', (request) => {
    const urlObj = new URL(request.url);
    const host = urlObj.hostname;
    const pathname = urlObj.pathname;

    if (host === 'app' && security.isUnlocked()) {
      if (pathname === '/' || pathname === '/index.html') {
        const html = security.getAsset('index.html');
        if (html !== null) {
          return new Response(html, {
            headers: { 'content-type': 'text/html; charset=utf-8' }
          });
        }
      } else if (pathname === '/styles.css') {
        const css = security.getAsset('styles.css');
        if (css !== null) {
          return new Response(css, {
            headers: { 'content-type': 'text/css; charset=utf-8' }
          });
        }
      } else if (pathname === '/renderer.js') {
        const js = security.getAsset('renderer.js');
        if (js !== null) {
          return new Response(js, {
            headers: { 'content-type': 'application/javascript; charset=utf-8' }
          });
        }
      }
    }

    return new Response('Forbidden', { status: 403 });
  });
}

function registerBootstrapIpc(): void {
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:toggleMaximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
    return mainWindow.isMaximized();
  });

  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });
}

function createMainWindow(): void {
  const isDev = process.argv.includes('--dev');

  const unlockResult = security.unlockSilent();
  if (!unlockResult.ok) {
    dialog.showErrorBox(
      'PRIME X CYBERCORE™ — Integrity Verification Failed',
      unlockResult.error || 'Application integrity check failed.'
    );
    app.quit();
    return;
  }

  const appIcon = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    title: 'PRIME X CYBERCORE™',
    frame: false,
    backgroundColor: '#1c1c1e',
    ...(appIcon ? { icon: appIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: isDev
    }
  });

  if (!isDev) {
    mainWindow.setMenuBarVisibility(false);
    mainWindow.webContents.on('before-input-event', (event, input) => {
      const key = input.key.toLowerCase();
      if (
        key === 'f12' ||
        ((input.control || input.meta) && input.shift && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        event.preventDefault();
      }
    });
  }

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximizedChanged', false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    coreBooted = false;
  });

  bootCoreEngine(mainWindow);
}

// Clean Chrome 144 User-Agent & media/GPU acceleration flags for smooth video & extension sites (TikTok, YouTube, Finora)
const CHROME_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36';
app.userAgentFallback = CHROME_USER_AGENT;
app.setMaxListeners(32);
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('enable-quic');
// Keep more of each site on disk, so a slow line has less to fetch again
app.commandLine.appendSwitch('disk-cache-size', String(1024 * 1024 * 1024));
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch(
  'enable-features',
  'SharedArrayBuffer,NetworkService,PlatformHEVCDecoderSupport,CanvasOopRasterization,BackForwardCache,ParallelDownloading,D3D11VideoDecoder'
);
// v2.5 Ultra-Smooth: zero-copy GPU uploads, smooth (inertial) scrolling, native GPU memory buffers
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-smooth-scrolling');
app.commandLine.appendSwitch('enable-native-gpu-memory-buffers');

app.whenReady().then(() => {
  // Electron's default menu binds Ctrl+W to closing the whole window and Ctrl+R to reloading the shell
  Menu.setApplicationMenu(null);
  security = new SecurityVaultManager();
  registerCyberProtocol();
  registerBootstrapIpc();
  setupAutoUpdater(() => mainWindow);
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
