import { app, BrowserWindow, ipcMain } from 'electron';
import { autoUpdater } from 'electron-updater';
import { UpdateStatusPayload } from '../shared/types';
import { UPDATE_CONFIG } from '../shared/updateConfig';

let currentStatus: UpdateStatusPayload = {
  state: 'idle',
  currentVersion: app.getVersion()
};

let updaterInitialized = false;

function isFeedConfigured(): boolean {
  const url = (UPDATE_CONFIG.feedUrl || '').trim();
  return (
    Boolean(url) &&
    /^https?:\/\//i.test(url) &&
    !url.includes('YOUR_DOMAIN_OR_GITHUB_PAGES')
  );
}

function broadcastStatus(win: BrowserWindow | null, next: UpdateStatusPayload): void {
  currentStatus = next;
  if (win && !win.isDestroyed()) {
    win.webContents.send('updater:status', next);
  }
}

export function getUpdateStatus(): UpdateStatusPayload {
  return { ...currentStatus };
}

export async function checkForUpdatesNow(getWindow: () => BrowserWindow | null): Promise<UpdateStatusPayload> {
  if (!app.isPackaged) {
    broadcastStatus(getWindow(), {
      state: 'up-to-date',
      currentVersion: app.getVersion(),
      message: 'Running in dev mode'
    });
    return currentStatus;
  }

  if (!isFeedConfigured()) {
    broadcastStatus(getWindow(), {
      state: 'unconfigured',
      currentVersion: app.getVersion(),
      message: 'Set UPDATE_CONFIG.feedUrl in src/shared/updateConfig.ts to enable OTA updates.'
    });
    return currentStatus;
  }

  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    broadcastStatus(getWindow(), {
      state: 'error',
      currentVersion: app.getVersion(),
      message: err instanceof Error ? err.message : String(err)
    });
  }
  return currentStatus;
}

export function quitAndInstallNow(): void {
  if (currentStatus.state === 'downloaded') {
    autoUpdater.quitAndInstall(false, true);
  }
}

export function setupAutoUpdater(getWindow: () => BrowserWindow | null): void {
  if (updaterInitialized) return;
  updaterInitialized = true;

  (globalThis as unknown as Record<string, unknown>).__cybercoreUpdaterBridge = {
    getStatus: () => getUpdateStatus(),
    check: () => checkForUpdatesNow(getWindow),
    install: () => quitAndInstallNow()
  };

  ipcMain.handle('updater:getStatus', () => currentStatus);

  ipcMain.handle('updater:check', async () => {
    return await checkForUpdatesNow(getWindow);
  });

  ipcMain.handle('updater:quitAndInstall', () => {
    quitAndInstallNow();
  });

  if (!app.isPackaged || !isFeedConfigured()) {
    currentStatus = {
      state: isFeedConfigured() ? 'idle' : 'unconfigured',
      currentVersion: app.getVersion()
    };
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.setFeedURL({
    provider: 'generic',
    url: UPDATE_CONFIG.feedUrl
  });

  autoUpdater.on('checking-for-update', () => {
    broadcastStatus(getWindow(), {
      state: 'checking',
      currentVersion: app.getVersion(),
      message: 'Checking for updates...'
    });
  });

  autoUpdater.on('update-available', (info) => {
    broadcastStatus(getWindow(), {
      state: 'available',
      currentVersion: app.getVersion(),
      availableVersion: info.version,
      message: `Downloading v${info.version}...`
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcastStatus(getWindow(), {
      state: 'downloading',
      currentVersion: app.getVersion(),
      availableVersion: currentStatus.availableVersion,
      percent: Math.round(progress.percent),
      message: `Downloading update (${Math.round(progress.percent)}%)...`
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    broadcastStatus(getWindow(), {
      state: 'downloaded',
      currentVersion: app.getVersion(),
      availableVersion: info.version,
      percent: 100,
      message: `v${info.version} ready — Update & Restart`
    });
  });

  autoUpdater.on('update-not-available', () => {
    broadcastStatus(getWindow(), {
      state: 'up-to-date',
      currentVersion: app.getVersion(),
      message: `Up to date (v${app.getVersion()})`
    });
  });

  autoUpdater.on('error', (err) => {
    broadcastStatus(getWindow(), {
      state: 'error',
      currentVersion: app.getVersion(),
      message: err?.message || 'Update check failed'
    });
  });

  // Wait a minute: on a slow line the download must not compete with the pages being opened
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => undefined);
  }, 60_000);

  setInterval(() => {
    autoUpdater.checkForUpdates().catch(() => undefined);
  }, UPDATE_CONFIG.checkIntervalMs);
}
