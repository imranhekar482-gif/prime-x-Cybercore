import { brandLogo } from '../shared/brand';
import {
  ExtensionRecord,
  GithubVaultEntry,
  SearchEngineId,
  ThemeMode,
  UpdateStatusPayload
} from '../shared/types';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getThemeVars(theme: ThemeMode, accent: string): string {
  const isLight = theme === 'light';
  const darkMap: Record<string, { bg: string; surface: string; surface2: string }> = {
    dark: { bg: '#1c1c1e', surface: '#2c2c2e', surface2: '#3a3a3c' },
    midnight: { bg: '#090b12', surface: '#0f1320', surface2: '#171c30' },
    emerald: { bg: '#07100d', surface: '#0c1a15', surface2: '#13261f' },
    crimson: { bg: '#12090c', surface: '#1b0f13', surface2: '#26161b' }
  };
  const dark = darkMap[theme] || darkMap.dark;
  return `
    color-scheme: ${isLight ? 'light' : 'dark'};
    --bg: ${isLight ? '#f4f5f8' : dark.bg};
    --surface: ${isLight ? '#ffffff' : dark.surface};
    --surface-2: ${isLight ? '#eceef3' : dark.surface2};
    --border: ${isLight ? '#dadce0' : 'rgba(255,255,255,0.1)'};
    --text: ${isLight ? '#202124' : '#e8eaed'};
    --muted: ${isLight ? '#5f6368' : '#9aa0a6'};
    --accent: ${escapeHtml(accent || '#a8c7fa')};
    --accent-soft: ${isLight ? 'rgba(26,115,232,0.12)' : 'rgba(168,199,250,0.16)'};
    --danger: #f28b82;
    --success: #81c995;
  `;
}

const BRAND_LOGO_SVG = brandLogo(24);

export interface ExtensionsPageRenderInput {
  theme: ThemeMode;
  accentColor: string;
  developerMode: boolean;
  pinNewExtensions: boolean;
  selectedSlotId: number;
  extensions: ExtensionRecord[];
}

export function renderExtensionsPageHtml(input: ExtensionsPageRenderInput): string {
  const safeData = JSON.stringify({
    developerMode: input.developerMode,
    pinNewExtensions: input.pinNewExtensions,
    selectedSlotId: input.selectedSlotId,
    extensions: input.extensions
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>Extensions</title>
<style>
:root { ${getThemeVars(input.theme, input.accentColor)} }
* { box-sizing: border-box; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
body { margin: 0; background: var(--bg); color: var(--text); min-height: 100vh; display: flex; flex-direction: column; }
button, input { font-family: inherit; }
.topbar {
  height: 58px; padding: 0 22px; display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid var(--border); background: var(--bg); position: sticky; top: 0; z-index: 20; gap: 16px;
}
.brand { display: flex; align-items: center; gap: 10px; font-size: 19px; font-weight: 500; min-width: 190px; }
.search-wrap {
  flex: 1; max-width: 600px; height: 38px; border-radius: 999px; background: var(--surface-2);
  display: flex; align-items: center; padding: 0 14px; gap: 10px; border: 1px solid transparent;
}
.search-wrap:focus-within { border-color: var(--accent); background: var(--surface); }
.search-wrap input {
  border: 0; outline: 0; background: transparent; color: var(--text); width: 100%; font-size: 13.5px;
}
.dev-toggle { display: flex; align-items: center; gap: 10px; font-size: 13px; min-width: 170px; justify-content: flex-end; }
.switch {
  position: relative; width: 38px; height: 22px; border-radius: 999px; background: var(--muted);
  border: 0; cursor: pointer; transition: background 0.16s ease; padding: 0;
}
.switch::after {
  content: ''; position: absolute; left: 3px; top: 3px; width: 16px; height: 16px;
  border-radius: 50%; background: #fff; transition: transform 0.16s ease;
}
.switch.on { background: var(--accent); }
.switch.on::after { transform: translateX(16px); background: #111; }
.toolbar-strip {
  padding: 12px 22px; border-bottom: 1px solid var(--border); background: var(--surface);
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
}
.pill-btn {
  height: 32px; padding: 0 15px; border-radius: 999px; border: 1px solid var(--border);
  background: transparent; color: var(--accent); font-size: 12.5px; font-weight: 500; cursor: pointer;
}
.pill-btn:hover { background: var(--accent-soft); }
.pill-btn.primary { background: var(--accent-soft); border-color: transparent; }
.layout { display: flex; flex: 1; min-height: 0; }
.sidebar {
  width: 248px; flex-shrink: 0; padding: 16px 10px; display: flex; flex-direction: column; justify-content: space-between;
}
.nav-item {
  width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-radius: 10px;
  border: 0; background: transparent; color: var(--text); font-size: 13.5px; font-weight: 500; cursor: pointer; text-align: left;
}
.nav-item:hover { background: var(--surface-2); }
.nav-item.active { background: var(--accent-soft); color: var(--accent); }
.store-box {
  margin: 12px 10px; padding: 14px; border-top: 1px solid var(--border); font-size: 12.5px; color: var(--muted); line-height: 1.5;
}
.store-link {
  display: inline-flex; align-items: center; gap: 8px; margin-top: 8px; color: var(--accent);
  text-decoration: none; font-weight: 500; cursor: pointer; background: none; border: 0; padding: 0; font-size: 13px;
}
.store-link:hover { text-decoration: underline; }
.content { flex: 1; padding: 24px 32px 48px; overflow-y: auto; }
.content-head {
  max-width: 1060px; margin: 0 auto 18px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
}
.content-title { font-size: 16px; font-weight: 500; }
.grid {
  max-width: 1060px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px;
}
.card {
  background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px;
  display: flex; flex-direction: column; gap: 12px; transition: border-color 0.15s ease;
}
.card:hover { border-color: rgba(168,199,250,0.45); }
.card-top { display: flex; gap: 14px; align-items: flex-start; }
.ext-icon {
  width: 40px; height: 40px; border-radius: 10px; background: var(--surface-2); display: flex; align-items: center;
  justify-content: center; flex-shrink: 0; overflow: hidden; font-weight: 700; font-size: 16px; color: var(--accent);
}
.ext-icon img { width: 100%; height: 100%; object-fit: cover; }
.ext-meta { flex: 1; min-width: 0; }
.ext-name { font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ext-ver { font-size: 12px; color: var(--muted); font-weight: 400; }
.ext-desc { font-size: 12.5px; color: var(--muted); margin-top: 4px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ext-id { font-size: 11.5px; color: var(--muted); font-family: Consolas, monospace; word-break: break-all; }
.sw-badge { font-size: 11.5px; color: var(--accent); }
.ext-err { font-size: 12px; color: var(--danger); background: rgba(242,139,130,0.1); padding: 6px 10px; border-radius: 8px; }
.card-foot { display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 4px; }
.card-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.btn-sm {
  height: 29px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--border);
  background: transparent; color: var(--accent); font-size: 12px; font-weight: 500; cursor: pointer;
}
.btn-sm:hover { background: var(--accent-soft); }
.details-card {
  max-width: 780px; margin: 0 auto; background: var(--surface); border: 1px solid var(--border);
  border-radius: 16px; padding: 22px; display: flex; flex-direction: column; gap: 16px;
}
.detail-row { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-top: 1px solid var(--border); font-size: 13px; }
.toast {
  position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: #111; color: #fff;
  padding: 9px 18px; border-radius: 999px; font-size: 12.5px; border: 1px solid rgba(255,255,255,0.16); display: none; z-index: 99;
}
.empty-box {
  max-width: 680px; margin: 48px auto; text-align: center; padding: 34px; border-radius: 16px;
  border: 1px dashed var(--border); color: var(--muted);
}
@media (max-width: 780px) { .sidebar { display: none; } }
</style>
</head>
<body>
  <header class="topbar">
    <div class="brand">${BRAND_LOGO_SVG}<span>Extensions</span></div>
    <div class="search-wrap">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
      <input id="search-input" type="text" placeholder="Search extensions" />
    </div>
    <div class="dev-toggle">
      <span>Developer mode</span>
      <button id="dev-switch" class="switch" title="Developer mode"></button>
    </div>
  </header>

  <div class="toolbar-strip" id="dev-strip">
    <button class="pill-btn primary" id="btn-load-unpacked">Load unpacked</button>
    <button class="pill-btn" id="btn-pack">Pack extension</button>
    <button class="pill-btn" id="btn-update-all">Update</button>
    <span style="margin-left:auto;font-size:12px;color:var(--muted)" id="target-note">Applies to all tabs or active tab</span>
  </div>

  <div class="layout">
    <aside class="sidebar">
      <div>
        <button class="nav-item active" data-view="list">My extensions</button>
        <button class="nav-item" data-view="shortcuts">Keyboard shortcuts</button>
      </div>
      <div class="store-box">
        Discover more extensions and themes on the
        <button class="store-link" id="btn-webstore">Chrome Web Store ↗</button>
      </div>
    </aside>
    <main class="content" id="main-area"></main>
  </div>

  <div class="toast" id="toast"></div>

<script>
const state = ${safeData};
let activeView = 'list';
let detailPath = null;
let searchText = '';

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => { t.style.display = 'none'; }, 2800);
}

async function api(path, body) {
  const res = await fetch('/__api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  return res.json();
}

function syncHeader() {
  const sw = document.getElementById('dev-switch');
  sw.classList.toggle('on', Boolean(state.developerMode));
  document.getElementById('dev-strip').style.display = state.developerMode ? 'flex' : 'none';
}

function render() {
  syncHeader();
  const main = document.getElementById('main-area');
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === activeView && !detailPath);
  });

  if (activeView === 'shortcuts') {
    main.innerHTML = \`
      <div class="details-card">
        <div style="font-size:16px;font-weight:600">Keyboard shortcuts</div>
        <div class="detail-row"><span>New Tab</span><span>Ctrl + T</span></div>
        <div class="detail-row"><span>New Incognito Window</span><span>Ctrl + Shift + N</span></div>
        <div class="detail-row"><span>Extensions Manager</span><span>⋮ → Extensions</span></div>
        <div class="detail-row"><span>Close Active Tab</span><span>Ctrl + W</span></div>
        <div class="detail-row"><span>Find in Page</span><span>Ctrl + F</span></div>
        <div class="detail-row"><span>Print</span><span>Ctrl + P</span></div>
      </div>\`;
    return;
  }

  if (detailPath) {
    const ext = state.extensions.find((e) => e.path === detailPath);
    if (!ext) { detailPath = null; render(); return; }
    main.innerHTML = \`
      <div class="details-card">
        <div style="display:flex;align-items:center;gap:12px">
          <button class="btn-sm" id="btn-back-list">← Back</button>
          <div style="font-size:17px;font-weight:600">\${ext.name} <span class="ext-ver">\${ext.version || '1.0.0'}</span></div>
        </div>
        <div style="font-size:13px;color:var(--muted)">\${ext.description || 'Unpacked Chrome Manifest extension.'}</div>
        <div class="detail-row"><span>Extension ID</span><span style="font-family:Consolas,monospace">\${ext.id || 'unpacked'}</span></div>
        <div class="detail-row"><span>Folder Path</span><span style="font-family:Consolas,monospace;word-break:break-all">\${ext.path}</span></div>
        <div class="detail-row"><span>Pin to toolbar</span><button class="switch \${ext.pinned !== false ? 'on' : ''}" id="btn-detail-pin"></button></div>
        <div class="detail-row"><span>Permissions</span><span>\${(ext.permissions || []).join(', ') || 'None'}</span></div>
        <div class="detail-row"><span>Host access</span><span>\${(ext.hostPermissions || []).join(', ') || 'On click'}</span></div>
        <div style="display:flex;gap:10px;margin-top:6px">
          \${ext.popupPath ? '<button class="pill-btn primary" id="btn-open-popup">Open Popup</button>' : ''}
          <button class="pill-btn" id="btn-detail-reload">Reload extension</button>
          <button class="pill-btn" style="color:var(--danger)" id="btn-detail-remove">Remove extension</button>
        </div>
      </div>\`;
    document.getElementById('btn-back-list').onclick = () => { detailPath = null; render(); };
    document.getElementById('btn-detail-pin').onclick = async () => {
      const r = await api('extensions', { action: 'pin', path: ext.path, pinned: ext.pinned === false });
      state.extensions = r.extensions || state.extensions;
      render();
    };
    const popBtn = document.getElementById('btn-open-popup');
    if (popBtn) popBtn.onclick = () => api('extensions', { action: 'popup', path: ext.path });
    document.getElementById('btn-detail-reload').onclick = async () => {
      const r = await api('extensions', { action: 'reload', path: ext.path });
      state.extensions = r.extensions || state.extensions;
      showToast('Extension reloaded');
      render();
    };
    document.getElementById('btn-detail-remove').onclick = async () => {
      const r = await api('extensions', { action: 'remove', path: ext.path });
      state.extensions = r.extensions || state.extensions;
      detailPath = null;
      render();
    };
    return;
  }

  const query = searchText.trim().toLowerCase();
  const filtered = state.extensions.filter((e) =>
    !query || e.name.toLowerCase().includes(query) || (e.description || '').toLowerCase().includes(query) || (e.id || '').toLowerCase().includes(query)
  );

  main.innerHTML = \`
    <div class="content-head">
      <div class="content-title">All Extensions (\${filtered.length})</div>
      <div style="display:flex;align-items:center;gap:10px;font-size:13px">
        <span>Pin new extensions to Toolbar</span>
        <button class="switch \${state.pinNewExtensions ? 'on' : ''}" id="btn-pin-new"></button>
      </div>
    </div>
    \${filtered.length === 0 ? \`
      <div class="empty-box">
        <div style="font-size:16px;font-weight:500;color:var(--text);margin-bottom:8px">No extensions loaded</div>
        <div style="font-size:13px;margin-bottom:16px">Enable Developer mode and click <b>Load unpacked</b> to install any Chrome MV3/MV2 extension folder, or browse the Chrome Web Store.</div>
        <button class="pill-btn primary" id="btn-empty-load">+ Load unpacked</button>
      </div>\` : '<div class="grid" id="ext-grid"></div>'}
  \`;

  document.getElementById('btn-pin-new').onclick = async () => {
    const r = await api('extensions', { action: 'pin-new', value: !state.pinNewExtensions });
    state.pinNewExtensions = Boolean(r.pinNewExtensions);
    render();
  };

  const emptyBtn = document.getElementById('btn-empty-load');
  if (emptyBtn) emptyBtn.onclick = () => triggerLoadUnpacked();

  const grid = document.getElementById('ext-grid');
  if (!grid) return;

  for (const ext of filtered) {
    const card = document.createElement('div');
    card.className = 'card';
    const iconHtml = ext.iconDataUrl
      ? '<img src="' + ext.iconDataUrl + '" alt="" />'
      : '<span>' + (ext.name || 'E').slice(0, 1).toUpperCase() + '</span>';

    card.innerHTML = \`
      <div class="card-top">
        <div class="ext-icon">\${iconHtml}</div>
        <div class="ext-meta">
          <div class="ext-name"><span>\${ext.name}</span><span class="ext-ver">\${ext.version || ''}</span></div>
          <div class="ext-desc">\${ext.description || 'Chrome unpacked extension'}</div>
        </div>
      </div>
      <div class="ext-id">ID: \${ext.id || 'unpacked-extension'}</div>
      <div class="sw-badge">Inspect views: \${ext.hasServiceWorker ? 'service worker' : 'extension context'} (\${ext.loadedSlots || 0} slots)</div>
      \${ext.error ? '<div class="ext-err">' + ext.error + '</div>' : ''}
      <div class="card-foot">
        <div class="card-btns">
          <button class="btn-sm act-details">Details</button>
          <button class="btn-sm act-remove">Remove</button>
          <button class="btn-sm act-reload" title="Reload extension">↻</button>
        </div>
        <button class="switch \${ext.enabled ? 'on' : ''} act-toggle" title="Enable/Disable"></button>
      </div>\`;

    card.querySelector('.act-details').onclick = () => { detailPath = ext.path; render(); };
    card.querySelector('.act-remove').onclick = async () => {
      const r = await api('extensions', { action: 'remove', path: ext.path });
      state.extensions = r.extensions || state.extensions;
      showToast('Removed ' + ext.name);
      render();
    };
    card.querySelector('.act-reload').onclick = async () => {
      const r = await api('extensions', { action: 'reload', path: ext.path });
      state.extensions = r.extensions || state.extensions;
      showToast('Reloaded ' + ext.name);
      render();
    };
    card.querySelector('.act-toggle').onclick = async () => {
      const r = await api('extensions', { action: 'toggle', path: ext.path, enabled: !ext.enabled });
      state.extensions = r.extensions || state.extensions;
      render();
    };
    grid.appendChild(card);
  }
}

async function triggerLoadUnpacked() {
  try {
    const r = await api('extensions', { action: 'pick-and-add', target: 'all' });
    if (r.error) { showToast(r.error); return; }
    if (r.extensions) {
      state.extensions = r.extensions;
      if (r.added) showToast('Loaded: ' + r.added.name);
      render();
    }
  } catch (e) {
    showToast('Load failed: ' + e.message);
  }
}

document.getElementById('search-input').oninput = (e) => { searchText = e.target.value; render(); };
document.getElementById('dev-switch').onclick = async () => {
  const r = await api('extensions', { action: 'dev-mode', value: !state.developerMode });
  state.developerMode = Boolean(r.developerMode);
  render();
};
document.getElementById('btn-load-unpacked').onclick = triggerLoadUnpacked;
document.getElementById('btn-pack').onclick = async () => {
  const r = await api('extensions', { action: 'pack' });
  showToast(r.message || r.error || 'Done');
};
document.getElementById('btn-update-all').onclick = async () => {
  const r = await api('extensions', { action: 'update-all' });
  state.extensions = r.extensions || state.extensions;
  showToast('All extensions reloaded (' + state.extensions.length + ')');
  render();
};
document.getElementById('btn-webstore').onclick = () => {
  location.href = 'https://chromewebstore.google.com/category/extensions';
};
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.onclick = () => { detailPath = null; activeView = btn.dataset.view; render(); };
});
render();
</script>
</body>
</html>`;
}

export interface SettingsAboutRenderInput {
  initialSection: 'you' | 'privacy' | 'ai' | 'appearance' | 'search' | 'languages' | 'voice' | 'clear' | 'about';
  theme: ThemeMode;
  accentColor: string;
  searchEngine: SearchEngineId;
  showBookmarksBar: boolean;
  voicePermissionsAllowed: boolean;
  translateEnabled?: boolean;
  translateTargetLang?: string;
  translateAlwaysEnglish?: boolean;
  translateNeverSites?: string[];
  sessionMode: string;
  appVersion: string;
  updateStatus: UpdateStatusPayload;
  githubVault: {
    configured: boolean;
    owner: string;
    repo: string;
    branch: string;
    folder: string;
    hasToken: boolean;
  };
  vaultEntries: GithubVaultEntry[];
}

export function renderSettingsAboutHtml(input: SettingsAboutRenderInput): string {
  const safeData = JSON.stringify(input).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>${input.initialSection === 'about' ? 'About PRIME X CYBERCORE' : 'Settings'}</title>
<style>
:root { ${getThemeVars(input.theme, input.accentColor)} }
* { box-sizing: border-box; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
body { margin: 0; background: var(--bg); color: var(--text); min-height: 100vh; display: flex; flex-direction: column; }
.topbar {
  height: 58px; padding: 0 22px; display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid var(--border); position: sticky; top: 0; background: var(--bg); z-index: 20; gap: 16px;
}
.brand { display: flex; align-items: center; gap: 10px; font-size: 19px; font-weight: 500; min-width: 190px; }
.search-wrap {
  flex: 1; max-width: 580px; height: 38px; border-radius: 999px; background: var(--surface-2);
  display: flex; align-items: center; padding: 0 14px; gap: 10px;
}
.search-wrap input { border: 0; outline: 0; background: transparent; color: var(--text); width: 100%; font-size: 13.5px; }
.layout { display: flex; flex: 1; }
.sidebar { width: 256px; flex-shrink: 0; padding: 14px 10px; display: flex; flex-direction: column; gap: 2px; }
.nav-btn {
  width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px 18px; border-radius: 10px;
  border: 0; background: transparent; color: var(--text); font-size: 13.5px; cursor: pointer; text-align: left;
}
.nav-btn:hover { background: var(--surface-2); }
.nav-btn.active { background: var(--accent-soft); color: var(--accent); font-weight: 500; }
.sep { height: 1px; background: var(--border); margin: 10px 16px; }
.content { flex: 1; padding: 26px 36px 56px; }
.panel { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.sec-title { font-size: 14px; font-weight: 500; color: var(--muted); }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; overflow: hidden; }
.row {
  display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 15px 20px;
  border-top: 1px solid var(--border); font-size: 13.5px;
}
.row:first-child { border-top: 0; }
.row-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
.btn {
  height: 32px; padding: 0 15px; border-radius: 999px; border: 1px solid var(--border);
  background: transparent; color: var(--accent); font-size: 12.5px; font-weight: 500; cursor: pointer;
}
.btn:hover { background: var(--accent-soft); }
.btn.primary { background: var(--accent); color: #111; border-color: transparent; }
.switch {
  position: relative; width: 38px; height: 22px; border-radius: 999px; background: var(--muted);
  border: 0; cursor: pointer; padding: 0;
}
.switch::after {
  content: ''; position: absolute; left: 3px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.16s ease;
}
.switch.on { background: var(--accent); }
.switch.on::after { transform: translateX(16px); background: #111; }
.field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--border); }
.inp, select {
  height: 36px; border-radius: 9px; border: 1px solid var(--border); background: var(--surface-2);
  color: var(--text); padding: 0 11px; font-size: 13px; width: 100%;
}
.toast {
  position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: #111; color: #fff;
  padding: 9px 18px; border-radius: 999px; font-size: 12.5px; border: 1px solid rgba(255,255,255,0.16); display: none;
}
@media (max-width: 780px) { .sidebar { display: none; } }
</style>
</head>
<body>
  <header class="topbar">
    <div class="brand">${BRAND_LOGO_SVG}<span>Settings</span></div>
    <div class="search-wrap">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
      <input id="settings-filter" type="text" placeholder="Search settings" />
    </div>
    <div style="font-size:12px;color:var(--muted)">v${escapeHtml(input.appVersion)}</div>
  </header>
  <div class="layout">
    <aside class="sidebar" id="sidebar"></aside>
    <main class="content"><div class="panel" id="panel"></div></main>
  </div>
  <div class="toast" id="toast"></div>

<script>
const state = ${safeData};
let section = (location.hash ? location.hash.replace('#', '') : '') || state.initialSection || 'you';
let filterQuery = '';

const NAV = [
  { id: 'you', label: 'You and Browser' },
  { id: 'privacy', label: 'Privacy and security' },
  { id: 'ai', label: 'AI in Browser' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'search', label: 'Search engine' },
  { id: 'languages', label: 'Languages' },
  { id: 'voice', label: 'Voice & Permissions' },
  { id: 'clear', label: 'Delete browsing data' }
];

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.style.display = 'block';
  clearTimeout(window.__stT);
  window.__stT = setTimeout(() => el.style.display = 'none', 2800);
}

async function api(ep, payload) {
  const res = await fetch('/__api/' + ep, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {})
  });
  return res.json();
}

function renderSidebar() {
  const sb = document.getElementById('sidebar');
  sb.innerHTML = '';
  for (const item of NAV) {
    const b = document.createElement('button');
    b.className = 'nav-btn' + (section === item.id ? ' active' : '');
    b.textContent = item.label;
    b.onclick = () => { section = item.id; render(); };
    sb.appendChild(b);
  }
  const sep = document.createElement('div'); sep.className = 'sep'; sb.appendChild(sep);
  const extB = document.createElement('button');
  extB.className = 'nav-btn'; extB.textContent = 'Extensions ↗';
  extB.onclick = () => { location.href = 'cybercore://extensions'; };
  sb.appendChild(extB);

  const abB = document.createElement('button');
  abB.className = 'nav-btn' + (section === 'about' ? ' active' : '');
  abB.textContent = 'About PRIME X CYBERCORE';
  abB.onclick = () => { section = 'about'; render(); };
  sb.appendChild(abB);
}

function render() {
  renderSidebar();
  const p = document.getElementById('panel');
  if (section === 'you') {
    p.innerHTML = \`
      <div class="sec-title">You and Google</div>
      <div class="card">
        <div class="row">
          <div style="display:flex;align-items:center;gap:12px">
            <div style="width:40px;height:40px;border-radius:50%;background:#2f6bea;color:#fff;font-weight:700;font-size:17px;display:flex;align-items:center;justify-content:center">P</div>
            <div><div><b>PRIME USER — Google Profile</b></div><div class="row-sub">Gmail, Drive, Gemini &amp; Chrome Web Store share active Google login (\${state.sessionMode === 'isolated' ? 'Per-Tab Session' : 'Shared Session'})</div></div>
          </div>
          <button class="btn primary" onclick="location.href='https://accounts.google.com'">Google Sign-in ↗</button>
        </div>
        <div class="row"><div><div>Gmail &amp; Mail Services</div><div class="row-sub">Open your signed-in Gmail inbox &amp; Google Workspace</div></div><button class="btn" onclick="location.href='https://mail.google.com'">Open Gmail ↗</button></div>
        <div class="row"><div><div>Manage your Google Account</div><div class="row-sub">Security, passwords, activity &amp; connected devices</div></div><button class="btn" onclick="location.href='https://myaccount.google.com'">Manage Account ↗</button></div>
        <div class="row"><div><div>Google Drive &amp; Cloud Storage</div><div class="row-sub">Access synced Google Drive files &amp; Google One plan</div></div><button class="btn" onclick="location.href='https://drive.google.com'">Open Drive ↗</button></div>
        <div class="row">
          <div><div>Session Mode</div><div class="row-sub">\${state.sessionMode === 'isolated' ? 'Each tab keeps an independent Google login' : 'All tabs share one Chrome Google login'}</div></div>
          <button class="btn" id="btn-toggle-session">Switch to \${state.sessionMode === 'isolated' ? 'Shared' : 'Isolated'}</button>
        </div>
        <div class="row"><div><div>New Incognito Window</div><div class="row-sub">Memory-only browsing with zero history saved</div></div><button class="btn" id="btn-open-incognito">Launch Incognito</button></div>
      </div>\`;
    document.getElementById('btn-toggle-session').onclick = async () => {
      const next = state.sessionMode === 'isolated' ? 'shared' : 'isolated';
      await api('settings', { action: 'session-mode', value: next });
      state.sessionMode = next;
      toast('Session mode: ' + next);
      render();
    };
    document.getElementById('btn-open-incognito').onclick = () => api('settings', { action: 'open-incognito' });
    return;
  }

  if (section === 'privacy') {
    const gv = state.githubVault || {};
    p.innerHTML = \`
      <div class="sec-title">Privacy and security</div>
      <div class="card">
        <div class="row"><div><div><b>Delete browsing data</b></div><div class="row-sub">Clear history, cookies, cache and site data</div></div><button class="btn" id="btn-go-clear">Clear data →</button></div>
        <div class="row"><div><div><b>Safe Browsing &amp; HTTPS Security</b></div><div class="row-sub">Standard protection active against dangerous sites &amp; downloads</div></div><span style="font-size:12px;color:var(--success)">Protected</span></div>
        <div class="row"><div><div><b>Site Settings &amp; Voice Permissions</b></div><div class="row-sub">Microphone, camera, clipboard and notifications control</div></div><button class="btn" id="btn-go-voice">Permissions →</button></div>
        <div class="row"><div><div><b>Google Account Privacy &amp; Activity</b></div><div class="row-sub">Review Gmail/Google web activity, ad privacy and security checkup</div></div><button class="btn" onclick="location.href='https://myaccount.google.com/data-and-privacy'">Google Privacy ↗</button></div>
        <div class="row">
          <div><div><b>Stealth Profile Storage Directory</b></div><div class="row-sub">Stored neutrally as Chrome profile files without exposing browser branding</div></div>
          <span style="font-size:12px;color:var(--success)">Active</span>
        </div>
      </div>
      <div class="sec-title" style="margin-top:8px">Cloud Backup Vault (Private GitHub Repo)</div>
      <div class="card">
        <div class="row">
          <div><div><b>Private GitHub Sync Vault</b></div><div class="row-sub">\${gv.configured ? 'Connected to ' + gv.owner + '/' + gv.repo + ' (' + gv.folder + ')' : 'Store encrypted token + upload files or entire folders privately'}</div></div>
          <span style="font-size:12px;color:\${gv.configured ? 'var(--success)' : 'var(--muted)'}">\${gv.configured ? 'Connected' : 'Not configured'}</span>
        </div>
        <div class="field-grid">
          <input class="inp" id="gv-owner" placeholder="GitHub Username (owner)" value="\${gv.owner || ''}" />
          <input class="inp" id="gv-repo" placeholder="Private Repo Name" value="\${gv.repo || ''}" />
          <input class="inp" id="gv-branch" placeholder="Branch (e.g. main)" value="\${gv.branch || 'main'}" />
          <input class="inp" id="gv-folder" placeholder="Remote Folder (e.g. vault)" value="\${gv.folder || 'vault'}" />
          <input class="inp" id="gv-token" type="password" placeholder="\${gv.hasToken ? 'Token saved (leave blank to keep)' : 'GitHub Personal Access Token'}" style="grid-column:span 2" />
        </div>
        <div class="row">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" id="gv-save">Save Cloud Config</button>
            <button class="btn" id="gv-upload-file">Upload File…</button>
            <button class="btn" id="gv-upload-folder">Upload Folder…</button>
            <button class="btn" id="gv-refresh">Refresh List</button>
          </div>
          \${gv.configured ? '<button class="btn" style="color:var(--danger)" id="gv-clear">Disconnect</button>' : ''}
        </div>
        <div id="gv-list" style="padding:10px 20px;border-top:1px solid var(--border);font-size:12.5px"></div>
      </div>\`;

    document.getElementById('btn-go-clear').onclick = () => { section = 'clear'; render(); };
    document.getElementById('btn-go-voice').onclick = () => { section = 'voice'; render(); };
    const listEl = document.getElementById('gv-list');
    if (!state.vaultEntries || state.vaultEntries.length === 0) {
      listEl.innerHTML = '<div style="color:var(--muted)">No uploaded vault files shown yet. Save config and click Upload File / Folder or Refresh List.</div>';
    } else {
      listEl.innerHTML = state.vaultEntries.map((e) =>
        '<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)">' +
        '<span>' + (e.type === 'dir' ? '📁 ' : '📄 ') + e.name + '</span>' +
        '<span style="color:var(--muted)">' + (e.type === 'file' ? Math.round(e.size / 1024) + ' KB' : 'Folder') + '</span></div>'
      ).join('');
    }

    document.getElementById('gv-save').onclick = async () => {
      const r = await api('github-vault', {
        action: 'save',
        owner: document.getElementById('gv-owner').value,
        repo: document.getElementById('gv-repo').value,
        branch: document.getElementById('gv-branch').value,
        folder: document.getElementById('gv-folder').value,
        token: document.getElementById('gv-token').value
      });
      if (r.error) { toast(r.error); return; }
      state.githubVault = r.config;
      state.vaultEntries = r.entries || [];
      toast('Cloud vault connected!');
      render();
    };
    document.getElementById('gv-upload-file').onclick = async () => {
      const r = await api('github-vault', { action: 'upload-file' });
      if (r.error) { toast(r.error); return; }
      state.vaultEntries = r.entries || state.vaultEntries;
      toast(r.message || 'Uploaded file');
      render();
    };
    document.getElementById('gv-upload-folder').onclick = async () => {
      toast('Uploading folder to GitHub...');
      const r = await api('github-vault', { action: 'upload-folder' });
      if (r.error) { toast(r.error); return; }
      state.vaultEntries = r.entries || state.vaultEntries;
      toast(r.message || 'Folder uploaded');
      render();
    };
    document.getElementById('gv-refresh').onclick = async () => {
      const r = await api('github-vault', { action: 'list' });
      if (r.error) { toast(r.error); return; }
      state.vaultEntries = r.entries || [];
      toast('Synced vault list (' + state.vaultEntries.length + ')');
      render();
    };
    const clr = document.getElementById('gv-clear');
    if (clr) clr.onclick = async () => {
      await api('github-vault', { action: 'clear' });
      state.githubVault = { configured: false, owner: '', repo: '', branch: 'main', folder: 'vault', hasToken: false };
      state.vaultEntries = [];
      toast('Disconnected');
      render();
    };
    return;
  }

  if (section === 'ai') {
    p.innerHTML = \`
      <div class="sec-title">AI in Browser</div>
      <div class="card">
        <div class="row"><div><div><b>Gemini Side Panel</b></div><div class="row-sub">Ask Gemini alongside any open tab</div></div><button class="btn primary" id="btn-open-gemini">Open Ask Gemini</button></div>
        <div class="row"><div><div><b>AI Search & Animated New Tab</b></div><div class="row-sub">Shortcut grid with voice search & animated glow bar</div></div><button class="btn" onclick="location.href='cybercore://newtab'">Open New Tab</button></div>
      </div>\`;
    document.getElementById('btn-open-gemini').onclick = () => api('settings', { action: 'open-gemini' });
    return;
  }

  if (section === 'appearance') {
    p.innerHTML = \`
      <div class="sec-title">Appearance</div>
      <div class="card">
        <div class="row"><div><div><b>Customize Browser Side Panel</b></div><div class="row-sub">Open the Chrome-style right panel for themes, colors, and shortcuts</div></div><button class="btn primary" id="btn-open-customize">Customize Browser</button></div>
        <div class="row"><div><div>Show bookmarks bar</div><div class="row-sub">Toggle persistent bookmarks toolbar</div></div><button class="switch \${state.showBookmarksBar ? 'on' : ''}" id="sw-bm"></button></div>
        <div class="row"><div><div>Theme mode</div><div class="row-sub">Switch Light / Dark</div></div>
          <select id="sel-theme" style="width:150px">
            <option value="dark" \${state.theme === 'dark' ? 'selected' : ''}>Dark</option>
            <option value="light" \${state.theme === 'light' ? 'selected' : ''}>Light</option>
            <option value="midnight" \${state.theme === 'midnight' ? 'selected' : ''}>Midnight</option>
          </select>
        </div>
      </div>\`;
    document.getElementById('btn-open-customize').onclick = () => api('open-customize-panel');
    document.getElementById('sw-bm').onclick = async () => {
      state.showBookmarksBar = !state.showBookmarksBar;
      await api('settings', { action: 'bookmarks-bar', value: state.showBookmarksBar });
      render();
    };
    document.getElementById('sel-theme').onchange = async (e) => {
      state.theme = e.target.value;
      await api('customize', { theme: state.theme });
      location.reload();
    };
    return;
  }

  if (section === 'search') {
    p.innerHTML = \`
      <div class="sec-title">Search engine</div>
      <div class="card">
        <div class="row">
          <div><div><b>Search engine used in the address bar</b></div><div class="row-sub">Applies to Omnibox and New Tab searches across all tabs</div></div>
          <select id="sel-engine" style="width:190px">
            <option value="google" \${state.searchEngine === 'google' ? 'selected' : ''}>Google</option>
            <option value="duckduckgo" \${state.searchEngine === 'duckduckgo' ? 'selected' : ''}>DuckDuckGo</option>
            <option value="bing" \${state.searchEngine === 'bing' ? 'selected' : ''}>Microsoft Bing</option>
            <option value="brave" \${state.searchEngine === 'brave' ? 'selected' : ''}>Brave Search</option>
            <option value="yahoo" \${state.searchEngine === 'yahoo' ? 'selected' : ''}>Yahoo</option>
            <option value="ecosia" \${state.searchEngine === 'ecosia' ? 'selected' : ''}>Ecosia</option>
          </select>
        </div>
      </div>\`;
    document.getElementById('sel-engine').onchange = async (e) => {
      state.searchEngine = e.target.value;
      await api('settings', { action: 'search-engine', value: state.searchEngine });
      toast('Default search engine: ' + state.searchEngine);
    };
    return;
  }

  if (section === 'languages') {
    const langs = [
      { code: 'bn', label: 'Bangla - বাংলা' },
      { code: 'en', label: 'English' },
      { code: 'hi', label: 'Hindi - हिन्दी' },
      { code: 'ar', label: 'Arabic - العربية' },
      { code: 'ur', label: 'Urdu - اردو' },
      { code: 'es', label: 'Spanish - Español' },
      { code: 'fr', label: 'French - Français' },
      { code: 'de', label: 'German - Deutsch' },
      { code: 'ja', label: 'Japanese - 日本語' },
      { code: 'ko', label: 'Korean - 한국어' },
      { code: 'zh-CN', label: 'Chinese (Simplified) - 中文' },
      { code: 'pt', label: 'Portuguese - Português' },
      { code: 'ru', label: 'Russian - Русский' },
      { code: 'tr', label: 'Turkish - Türkçe' },
      { code: 'id', label: 'Indonesian - Bahasa' }
    ];
    const targetLang = state.translateTargetLang || 'bn';
    const neverSites = Array.isArray(state.translateNeverSites) ? state.translateNeverSites : [];
    const opts = langs.map((l) => \`<option value="\${l.code}" \${targetLang === l.code ? 'selected' : ''}>\${l.label}</option>\`).join('');
    const neverHtml = neverSites.length
      ? neverSites.map((h) => \`<div class="row"><div><b>\${esc(h)}</b></div><button class="btn rm-never-site" data-host="\${esc(h)}">Remove</button></div>\`).join('')
      : '<div class="row"><div class="row-sub">No sites added to never-translate list</div></div>';

    p.innerHTML = \`
      <div class="sec-title">Preferred languages</div>
      <div class="card">
        <div class="row"><div><div><b>1. English (United States)</b></div></div></div>
        <div class="row"><div><div><b>2. English</b></div><div class="row-sub">Used to display menus, settings, and alerts</div></div></div>
        <div class="row"><div><div><b>3. Bangla (বাংলা)</b></div><div class="row-sub">Used when translating pages</div></div></div>
      </div>
      <div class="sec-title">Google Translate</div>
      <div class="card">
        <div class="row">
          <div><div><b>Use Google Translate</b></div><div class="row-sub">Offer to translate sites into your preferred language</div></div>
          <button class="switch \${state.translateEnabled !== false ? 'on' : ''}" id="sw-tr-enabled"></button>
        </div>
        <div class="row">
          <div><div><b>Translate into this language</b></div><div class="row-sub">Default target language for page translation</div></div>
          <select class="btn" id="sel-tr-lang" style="background:var(--bg);color:var(--text);">\${opts}</select>
        </div>
        <div class="row">
          <div><div><b>Always translate English pages</b></div><div class="row-sub">Automatically translate English sites when loaded</div></div>
          <button class="switch \${state.translateAlwaysEnglish ? 'on' : ''}" id="sw-tr-always"></button>
        </div>
      </div>
      <div class="sec-title">Never offer to translate these sites</div>
      <div class="card">\${neverHtml}</div>\`;

    document.getElementById('sw-tr-enabled').onclick = async () => {
      state.translateEnabled = state.translateEnabled === false;
      await api('settings', { action: 'translate-enabled', value: state.translateEnabled });
      toast(state.translateEnabled ? 'Google Translate enabled' : 'Google Translate disabled');
      render();
    };
    document.getElementById('sel-tr-lang').onchange = async (e) => {
      state.translateTargetLang = e.target.value;
      await api('settings', { action: 'translate-lang', value: state.translateTargetLang });
      toast('Default translation language updated');
    };
    document.getElementById('sw-tr-always').onclick = async () => {
      state.translateAlwaysEnglish = !state.translateAlwaysEnglish;
      await api('settings', { action: 'translate-always', value: state.translateAlwaysEnglish });
      toast(state.translateAlwaysEnglish ? 'Always translate English enabled' : 'Always translate English disabled');
      render();
    };
    p.querySelectorAll('.rm-never-site').forEach((btn) => {
      btn.onclick = async () => {
        const host = btn.getAttribute('data-host');
        const res = await api('settings', { action: 'translate-never-remove', value: host });
        state.translateNeverSites = res.translateNeverSites || [];
        render();
      };
    });
    return;
  }

  if (section === 'voice') {
    p.innerHTML = \`
      <div class="sec-title">Voice, Microphone & Media Permissions</div>
      <div class="card">
        <div class="row">
          <div><div><b>Microphone & Voice Search</b></div><div class="row-sub">Allow voice dictation & mic access across Chrome tabs and New Tab</div></div>
          <button class="switch \${state.voicePermissionsAllowed ? 'on' : ''}" id="sw-voice"></button>
        </div>
        <div class="row"><div><div><b>Camera, Clipboard & Notifications</b></div><div class="row-sub">Sanctioned Chromium permission handler active</div></div><span style="color:var(--success);font-size:12px">Allowed</span></div>
      </div>\`;
    document.getElementById('sw-voice').onclick = async () => {
      state.voicePermissionsAllowed = !state.voicePermissionsAllowed;
      await api('settings', { action: 'voice-perm', value: state.voicePermissionsAllowed });
      toast(state.voicePermissionsAllowed ? 'Voice permissions enabled' : 'Voice permissions disabled');
      render();
    };
    return;
  }

  if (section === 'clear') {
    p.innerHTML = \`
      <div class="sec-title">Delete browsing data</div>
      <div class="card">
        <div class="row"><div><div><b>Browsing history</b></div><div class="row-sub">Clear stored tab navigation history</div></div><button class="btn" id="btn-clr-hist">Clear History</button></div>
        <div class="row"><div><div><b>Cookies & site cache</b></div><div class="row-sub">Reset active session storage and HTTP cache</div></div><button class="btn" id="btn-clr-cache">Clear Cache & Cookies</button></div>
      </div>\`;
    document.getElementById('btn-clr-hist').onclick = async () => { await api('settings', { action: 'clear-history' }); toast('History cleared'); };
    document.getElementById('btn-clr-cache').onclick = async () => { await api('settings', { action: 'clear-cache' }); toast('Cache & cookies cleared'); };
    return;
  }

  const up = state.updateStatus || {};
  p.innerHTML = \`
    <div class="sec-title">About PRIME X CYBERCORE</div>
    <div class="card">
      <div class="row">
        <div>
          <div style="font-size:16px;font-weight:600">PRIME X CYBERCORE™ v\${state.appVersion}</div>
          <div class="row-sub">Chromium 144 • Multi-Tab Chrome MV3 Engine • Build status: \${up.message || 'Up to date'}</div>
        </div>
        <button class="btn primary" id="btn-check-upd">\${up.state === 'downloaded' ? 'Restart to Update' : 'Check for updates'}</button>
      </div>
      <div class="row"><div><div>Chrome Web Store & Unpacked MV3</div><div class="row-sub">Ed25519/AES-GCM, Alarms, Scripting, Storage, Action Popups</div></div><button class="btn" onclick="location.href='cybercore://extensions'">Open Extensions</button></div>
      <div class="row"><div><div>Cloud Backup Vault</div><div class="row-sub">OS-encrypted GitHub file & recursive folder sync</div></div><button class="btn" id="btn-go-vault">Manage Vault</button></div>
    </div>\`;
  document.getElementById('btn-go-vault').onclick = () => { section = 'privacy'; render(); };
  document.getElementById('btn-check-upd').onclick = async () => {
    const r = await api('updates', { action: up.state === 'downloaded' ? 'install' : 'check' });
    if (r.status) state.updateStatus = r.status;
    toast((r.status && r.status.message) || 'Checking GitHub updates...');
    render();
  };
}

document.getElementById('settings-filter').oninput = (e) => {
  filterQuery = e.target.value.toLowerCase();
  const match = NAV.find((n) => n.label.toLowerCase().includes(filterQuery));
  if (match) { section = match.id; render(); }
};
render();
</script>
</body>
</html>`;
}

export function renderCustomizeSidePanelHtml(input: {
  theme: ThemeMode;
  accentColor: string;
  showBookmarksBar: boolean;
  showShortcuts: boolean;
  shortcutsCompact: boolean;
}): string {
  const swatches = [
    '#1a73e8', '#5f6368', '#3367d6', '#4a6572',
    '#455a64', '#00796b', '#2e7d32', '#558b2f',
    '#827717', '#e65100', '#6d4c41', '#ad1457',
    '#5e35b1', '#8e24aa', '#38bdf8'
  ];
  const safeData = JSON.stringify(input).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>Customize Browser</title>
<style>
:root { ${getThemeVars(input.theme, input.accentColor)} }
* { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }
body { margin: 0; background: var(--bg); color: var(--text); padding: 14px; font-size: 13px; }
.card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 14px; margin-bottom: 12px; }
.title { font-size: 13.5px; font-weight: 600; margin-bottom: 10px; }
.preview {
  height: 92px; border-radius: 12px; border: 3px solid var(--accent); background: var(--bg);
  overflow: hidden; display: flex; flex-direction: column; margin-bottom: 10px;
}
.p-tabs { height: 26px; background: var(--surface-2); display: flex; align-items: center; padding: 0 8px; gap: 6px; font-size: 11px; }
.p-bar { height: 24px; background: var(--surface); display: flex; align-items: center; padding: 0 8px; gap: 6px; }
.p-pill { flex: 1; height: 14px; border-radius: 999px; background: var(--surface-2); }
.seg { display: grid; grid-template-columns: 1fr 1fr; background: var(--surface-2); border-radius: 999px; padding: 3px; gap: 3px; margin-bottom: 12px; }
.seg button {
  height: 30px; border-radius: 999px; border: 0; background: transparent; color: var(--text); cursor: pointer; font-size: 12.5px; font-weight: 500;
}
.seg button.active { background: var(--accent); color: #111; }
.swatches { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.sw-btn {
  aspect-ratio: 1; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-2);
  display: flex; align-items: center; justify-content: center; cursor: pointer; position: relative; padding: 0;
}
.sw-btn.active { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.dot { width: 32px; height: 32px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.2); }
.row { display: flex; align-items: center; justify-content: space-between; padding: 6px 0; }
.switch {
  position: relative; width: 36px; height: 20px; border-radius: 999px; background: var(--muted); border: 0; cursor: pointer; padding: 0;
}
.switch::after {
  content: ''; position: absolute; left: 2px; top: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.15s ease;
}
.switch.on { background: var(--accent); }
.switch.on::after { transform: translateX(16px); background: #111; }
label.radio { display: flex; align-items: flex-start; gap: 9px; padding: 8px 0; cursor: pointer; }
.sub { font-size: 11.5px; color: var(--muted); }
</style>
</head>
<body>
  <div class="card">
    <div class="title">Appearance</div>
    <div class="preview">
      <div class="p-tabs"><span>●</span><span>PRIME X CYBERCORE</span></div>
      <div class="p-bar"><span>← →</span><div class="p-pill"></div></div>
    </div>
    <div class="seg">
      <button id="m-light">☀ Light</button>
      <button id="m-dark">☾ Dark</button>
    </div>
    <div class="swatches" id="swatch-grid"></div>
  </div>

  <div class="card">
    <div class="title">Wallpaper &amp; effects</div>
    <div class="sub" style="margin-bottom:10px">Use your own picture on New Tab and the toolbar, plus glass, focus and compact modes.</div>
    <button id="btn-labs" style="width:100%;height:34px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);color:var(--text);cursor:pointer;font-size:12.5px;font-weight:600">Open wallpaper &amp; Cyber Labs</button>
  </div>

  <div class="card">
    <div class="title">Toolbar & Shortcuts</div>
    <div class="row"><span>Show bookmarks bar</span><button class="switch" id="sw-bm"></button></div>
    <div class="row"><span>Show shortcuts</span><button class="switch" id="sw-sc"></button></div>
    <label class="radio">
      <input type="radio" name="sc-mode" id="rad-all" />
      <div><div>My shortcuts</div><div class="sub">All your curated shortcuts on New Tab</div></div>
    </label>
    <label class="radio">
      <input type="radio" name="sc-mode" id="rad-compact" />
      <div><div>Compact (Show 6)</div><div class="sub">Clean 6-tile quick strip with Show more toggle</div></div>
    </label>
  </div>

<script>
const st = ${safeData};
document.getElementById('btn-labs').onclick = () => fetch('/__api/open-labs', { method: 'POST' });
const swatches = ${JSON.stringify(swatches)};

async function save(patch) {
  Object.assign(st, patch);
  await fetch('/__api/customize', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch)
  });
  render();
}

function render() {
  document.documentElement.style.setProperty('--accent', st.accentColor);
  document.getElementById('m-light').classList.toggle('active', st.theme === 'light');
  document.getElementById('m-dark').classList.toggle('active', st.theme !== 'light');
  document.getElementById('sw-bm').classList.toggle('on', Boolean(st.showBookmarksBar));
  document.getElementById('sw-sc').classList.toggle('on', Boolean(st.showShortcuts));
  document.getElementById('rad-all').checked = !st.shortcutsCompact;
  document.getElementById('rad-compact').checked = Boolean(st.shortcutsCompact);

  const grid = document.getElementById('swatch-grid');
  grid.innerHTML = '';
  for (const hex of swatches) {
    const b = document.createElement('button');
    b.className = 'sw-btn' + (st.accentColor.toLowerCase() === hex.toLowerCase() ? ' active' : '');
    b.innerHTML = '<div class="dot" style="background:' + hex + '"></div>';
    b.onclick = () => save({ accentColor: hex });
    grid.appendChild(b);
  }
  const picker = document.createElement('label');
  picker.className = 'sw-btn';
  picker.title = 'Custom color';
  picker.innerHTML = '<span>🎨</span><input type="color" value="' + st.accentColor + '" style="position:absolute;opacity:0;inset:0;cursor:pointer" />';
  picker.querySelector('input').onchange = (e) => save({ accentColor: e.target.value });
  grid.appendChild(picker);
}

document.getElementById('m-light').onclick = () => save({ theme: 'light' });
document.getElementById('m-dark').onclick = () => save({ theme: 'dark' });
document.getElementById('sw-bm').onclick = () => save({ showBookmarksBar: !st.showBookmarksBar });
document.getElementById('sw-sc').onclick = () => save({ showShortcuts: !st.showShortcuts });
document.getElementById('rad-all').onchange = () => save({ shortcutsCompact: false });
document.getElementById('rad-compact').onchange = () => save({ shortcutsCompact: true });
render();
</script>
</body>
</html>`;
}

export function renderIncognitoPageHtml(searchEngine: SearchEngineId = 'google'): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>New Incognito Tab</title>
<style>
* { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }
body {
  margin: 0; min-height: 100vh; background: #202124; color: #e8eaed;
  display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 32px 20px;
}
.wrap { max-width: 650px; width: 100%; display: flex; flex-direction: column; align-items: center; }
.badge {
  width: 96px; height: 96px; border-radius: 50%; background: #e8eaed; color: #202124;
  display: flex; align-items: center; justify-content: center; margin-bottom: 18px;
}
h1 { font-size: 26px; font-weight: 400; margin: 0 0 12px; }
p.desc { font-size: 13.5px; color: #bdc1c6; line-height: 1.6; text-align: center; max-width: 580px; margin: 0 0 22px; }
.search-bar {
  width: min(560px, 100%); height: 42px; border-radius: 999px; background: #292a2d;
  border: 1px solid rgba(255,255,255,0.14); display: flex; align-items: center; padding: 0 16px; gap: 10px; margin-bottom: 24px;
}
.search-bar input {
  flex: 1; border: 0; outline: 0; background: transparent; color: #e8eaed; font-size: 14px;
}
.search-bar button {
  height: 28px; padding: 0 12px; border-radius: 999px; border: 0; background: #3c4043; color: #e8eaed; font-size: 12px; cursor: pointer;
}
.search-bar button:hover { background: #4b4f54; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; width: 100%; font-size: 13px; color: #bdc1c6; margin-bottom: 24px; }
.cols b { color: #e8eaed; font-weight: 500; display: block; margin-bottom: 8px; }
.cols ul { margin: 0; padding-left: 18px; line-height: 1.75; }
.cookie-box {
  width: 100%; max-width: 560px; background: #292a2d; border: 1px solid rgba(255,255,255,0.08);
  border-radius: 10px; padding: 14px 18px; font-size: 12.5px; color: #bdc1c6; line-height: 1.5;
}
.cookie-box b { color: #e8eaed; display: block; margin-bottom: 4px; }
@media (max-width: 640px) { .cols { grid-template-columns: 1fr; } }
</style>
</head>
<body>
  <div class="wrap">
    <div class="badge">
      <svg width="52" height="52" viewBox="0 0 24 24" fill="currentColor">
        <path d="M19 10H5l1.7-5.1A1.5 1.5 0 0 1 8.1 4h7.8a1.5 1.5 0 0 1 1.4 1l1.7 5zM2 11.5h20v1.5H2v-1.5zm5 2.5a3 3 0 1 0 2.83 4h.64a2 2 0 0 1 3.06 0h.64A3 3 0 1 0 17 14c-1.3 0-2.42.84-2.83 2h-4.34A3 3 0 0 0 7 14z"/>
      </svg>
    </div>
    <h1>You’ve gone Incognito</h1>
    <p class="desc">Now you can browse privately, and other people who use this device won’t see your activity. However, downloads and bookmarks you create are kept on your device.</p>
    <form class="search-bar" id="incog-form">
      <input id="incog-q" type="text" placeholder="Search privately or enter a URL…" autofocus />
      <button type="submit">Go</button>
    </form>
    <div class="cols">
      <div>
        <b>Browser won’t save:</b>
        <ul>
          <li>Your browsing history</li>
          <li>Cookies and site data</li>
          <li>Information entered in forms</li>
        </ul>
      </div>
      <div>
        <b>Your activity might still be visible to:</b>
        <ul>
          <li>Websites you visit</li>
          <li>Your employer or school</li>
          <li>Your internet service provider</li>
        </ul>
      </div>
    </div>
    <div class="cookie-box">
      <b>Ephemeral memory-only session</b>
      When all Incognito windows close, cookies, session cache, and localStorage are automatically destroyed.
    </div>
  </div>
<script>
const eng = ${JSON.stringify(searchEngine)};
document.getElementById('incog-form').onsubmit = (e) => {
  e.preventDefault();
  const q = document.getElementById('incog-q').value.trim();
  if (!q) return;
  if (/^https?:\\/\\//i.test(q)) { location.href = q; return; }
  if (!/\\s/.test(q) && /^[a-z0-9-]+(\\.[a-z0-9-]+)+(:\\d+)?(\\/.*)?$/i.test(q)) { location.href = 'https://' + q; return; }
  const enc = encodeURIComponent(q);
  if (eng === 'duckduckgo') location.href = 'https://duckduckgo.com/?q=' + enc;
  else if (eng === 'bing') location.href = 'https://www.bing.com/search?q=' + enc;
  else if (eng === 'brave') location.href = 'https://search.brave.com/search?q=' + enc;
  else if (eng === 'yahoo') location.href = 'https://search.yahoo.com/search?p=' + enc;
  else if (eng === 'ecosia') location.href = 'https://www.ecosia.org/search?q=' + enc;
  else location.href = 'https://www.google.com/search?q=' + enc;
};
</script>
</body>
</html>`;
}
