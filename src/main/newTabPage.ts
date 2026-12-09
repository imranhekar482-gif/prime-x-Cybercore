import { AppStore } from './store';

function escAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveNewTabPalette(theme: string, accentColor: string) {
  if (theme === 'light') {
    return {
      bg: '#ffffff',
      surface: '#f1f3f4',
      tileBg: '#f1f3f4',
      tileHover: '#e8eaed',
      text: '#202124',
      muted: '#5f6368',
      pillBg: '#f1f3f4',
      pillHover: '#e2e6ea',
      accent: accentColor || '#1a73e8',
      wordmarkHtml:
        '<span style="color:#4285f4">G</span><span style="color:#ea4335">o</span><span style="color:#fbbc05">o</span><span style="color:#4285f4">g</span><span style="color:#34a853">l</span><span style="color:#ea4335">e</span>',
      searchBg: '#ffffff',
      searchBorder: '1px solid #dfe1e5',
      searchShadow: '0 2px 8px rgba(32,33,36,0.12)'
    };
  }

  const themeBgMap: Record<string, { bg: string; surface: string; tileBg: string; tileHover: string; pillBg: string; pillHover: string }> = {
    midnight: { bg: '#16192b', surface: '#20243d', tileBg: '#262b47', tileHover: '#313759', pillBg: '#232842', pillHover: '#2e3454' },
    emerald: { bg: '#13221d', surface: '#1b3029', tileBg: '#213a31', tileHover: '#2a4a3f', pillBg: '#1d332c', pillHover: '#264239' },
    crimson: { bg: '#26181e', surface: '#332028', tileBg: '#3d2730', tileHover: '#4d323d', pillBg: '#36222a', pillHover: '#452b35' },
    dark: { bg: '#322b35', surface: '#3f3643', tileBg: '#262129', tileHover: '#4c4251', pillBg: '#3f3743', pillHover: '#4e4453' }
  };

  const c = themeBgMap[theme] || themeBgMap.dark;
  return {
    ...c,
    text: '#f1f3f4',
    muted: '#c4c7c5',
    accent: accentColor || '#a8c7fa',
    wordmarkHtml: 'Google',
    searchBg: '#ffffff',
    searchBorder: 'none',
    searchShadow: '0 4px 18px rgba(0,0,0,0.28)'
  };
}

export function renderNewTabHtml(store: AppStore): string {
  const data = store.getState();
  const pal = resolveNewTabPalette(data.theme, data.accentColor);
  const shortcutsJson = JSON.stringify(data.newTabShortcuts || []).replace(/</g, '\\u003c');
  const quickLinksJson = JSON.stringify(data.quickLinks || []).replace(/</g, '\\u003c');
  const searchEngine = data.searchEngine || 'google';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' cybercore:; img-src https: data: cybercore:;" />
<title>New Tab</title>
<style>
  :root {
    --nt-bg: ${pal.bg};
    --nt-surface: ${pal.surface};
    --nt-tile-bg: ${pal.tileBg};
    --nt-tile-hover: ${pal.tileHover};
    --nt-pill-bg: ${pal.pillBg};
    --nt-pill-hover: ${pal.pillHover};
    --nt-text: ${pal.text};
    --nt-muted: ${pal.muted};
    --nt-accent: ${escAttr(pal.accent)};
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%;
    background: var(--nt-bg);
    color: var(--nt-text);
    font-family: 'Segoe UI', Roboto, Arial, sans-serif;
    overflow-x: hidden;
    user-select: none;
  }
  a { color: inherit; text-decoration: none; }
  .topbar {
    display: flex; align-items: center; justify-content: flex-end;
    gap: 16px; padding: 14px 20px; font-size: 13px;
  }
  .top-link { opacity: 0.92; cursor: pointer; font-weight: 500; }
  .top-link:hover { text-decoration: underline; }
  .apps-btn {
    width: 36px; height: 36px; border-radius: 50%; border: none;
    background: transparent; color: var(--nt-text);
    display: inline-flex; align-items: center; justify-content: center;
    cursor: pointer; position: relative;
  }
  .apps-btn:hover { background: var(--nt-tile-hover); }
  .avatar-pill {
    width: 32px; height: 32px; border-radius: 50%;
    background: #1a73e8; color: #fff; font-weight: 700; font-size: 13px;
    display: inline-flex; align-items: center; justify-content: center;
    cursor: pointer; border: none;
  }
  .main {
    display: flex; flex-direction: column; align-items: center;
    padding: 58px 20px 80px;
  }
  .google-wordmark {
    font-size: 74px; font-weight: 600; letter-spacing: -2px;
    line-height: 1; margin-bottom: 30px; font-family: 'Segoe UI', Arial, sans-serif;
  }
  .search-wrap {
    width: min(670px, 92vw);
    height: 46px;
    background: ${pal.searchBg};
    border: ${pal.searchBorder};
    box-shadow: ${pal.searchShadow};
    border-radius: 999px;
    display: flex; align-items: center;
    padding: 0 8px 0 16px; gap: 10px;
  }
  .search-icon { color: #5f6368; display: inline-flex; align-items: center; flex-shrink: 0; }
  .search-input {
    flex: 1; border: none; outline: none; background: transparent;
    color: #202124; font-size: 15px; min-width: 0;
  }
  .search-input::placeholder { color: #5f6368; }
  .ai-mode-btn {
    height: 32px; padding: 0 13px; border-radius: 999px;
    border: 1px solid #dadce0; background: #f1f3f4; color: #202124;
    font-size: 12.5px; font-weight: 600; cursor: pointer;
    display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;
  }
  .ai-mode-btn:hover { background: #e2e6ea; }
  .quick-ai-row {
    display: flex; align-items: center; justify-content: center;
    gap: 10px; margin-top: 16px; flex-wrap: wrap;
  }
  .quick-ai-pill {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 8px 16px; border-radius: 10px;
    background: var(--nt-pill-bg); color: var(--nt-text);
    font-size: 12px; font-weight: 500; cursor: pointer; border: none;
    transition: background 0.14s ease;
  }
  .quick-ai-pill:hover { background: var(--nt-pill-hover); }
  .quick-ai-sub { font-size: 10.5px; color: var(--nt-muted); display: block; font-weight: 400; text-align: left; }
  .shortcuts-grid {
    margin-top: 28px;
    width: min(620px, 94vw);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 8px 4px;
    justify-items: center;
  }
  .shortcut-tile {
    width: 104px; height: 104px; border-radius: 10px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 10px; padding: 8px 6px; cursor: pointer; position: relative;
    transition: background 0.14s ease;
  }
  .shortcut-tile:hover { background: var(--nt-tile-hover); }
  .shortcut-circle {
    width: 48px; height: 48px; border-radius: 50%;
    background: var(--nt-tile-bg);
    display: flex; align-items: center; justify-content: center;
    overflow: hidden; font-weight: 700; font-size: 18px; color: var(--nt-text);
  }
  .shortcut-circle img { width: 24px; height: 24px; object-fit: contain; border-radius: 4px; }
  .shortcut-title {
    font-size: 12px; max-width: 92px; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap; text-align: center;
  }
  .shortcut-more {
    position: absolute; top: 5px; right: 5px; width: 22px; height: 22px;
    border-radius: 50%; border: none; background: transparent; color: var(--nt-muted);
    cursor: pointer; display: none; align-items: center; justify-content: center; font-size: 14px;
  }
  .shortcut-tile:hover .shortcut-more { display: inline-flex; }
  .shortcut-more:hover { background: rgba(255,255,255,0.14); color: var(--nt-text); }
  .customize-btn {
    position: fixed; right: 18px; bottom: 16px;
    height: 34px; padding: 0 15px; border-radius: 999px;
    border: 1px solid rgba(255,255,255,0.12);
    background: var(--nt-pill-bg); color: var(--nt-text);
    font-size: 12.5px; font-weight: 600; cursor: pointer;
    display: inline-flex; align-items: center; gap: 7px;
    box-shadow: 0 4px 14px rgba(0,0,0,0.22);
  }
  .customize-btn:hover { background: var(--nt-pill-hover); }
  .apps-popover {
    position: fixed; top: 56px; right: 18px; width: 290px;
    background: var(--nt-surface); border: 1px solid rgba(255,255,255,0.14);
    border-radius: 14px; padding: 12px; box-shadow: 0 14px 36px rgba(0,0,0,0.45);
    display: none; grid-template-columns: repeat(3, 1fr); gap: 8px; z-index: 50;
  }
  .apps-popover.open { display: grid; }
  .app-cell {
    display: flex; flex-direction: column; align-items: center; gap: 5px;
    padding: 9px 4px; border-radius: 10px; cursor: pointer; font-size: 11px;
  }
  .app-cell:hover { background: var(--nt-tile-hover); }
  .app-dot {
    width: 28px; height: 28px; border-radius: 50%;
    display: inline-flex; align-items: center; justify-content: center;
    color: #fff; font-weight: 700; font-size: 13px;
  }
  .dialog-backdrop {
    position: fixed; inset: 0; background: rgba(0,0,0,0.55);
    display: none; align-items: center; justify-content: center; z-index: 100;
  }
  .dialog-backdrop.open { display: flex; }
  .dialog-box {
    width: min(380px, 90vw); background: var(--nt-surface); color: var(--nt-text);
    border: 1px solid rgba(255,255,255,0.14); border-radius: 12px; padding: 18px;
    display: flex; flex-direction: column; gap: 12px;
    box-shadow: 0 18px 46px rgba(0,0,0,0.5);
  }
  .dialog-title { font-size: 15px; font-weight: 700; }
  .field label { display: block; font-size: 11.5px; color: var(--nt-muted); margin-bottom: 4px; }
  .field input {
    width: 100%; height: 34px; border-radius: 7px; padding: 0 10px;
    border: 1px solid rgba(148,163,184,0.3); background: var(--nt-bg); color: var(--nt-text);
    outline: none; font-size: 13px;
  }
  .dialog-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 4px; }
  .btn-sec {
    padding: 7px 14px; border-radius: 999px; border: 1px solid rgba(148,163,184,0.3);
    background: transparent; color: var(--nt-text); cursor: pointer; font-size: 12.5px;
  }
  .btn-pri {
    padding: 7px 16px; border-radius: 999px; border: none;
    background: #1a73e8; color: #fff; cursor: pointer; font-size: 12.5px; font-weight: 600;
  }
  .btn-danger {
    padding: 7px 14px; border-radius: 999px; border: none; margin-right: auto;
    background: rgba(239,68,68,0.18); color: #f87171; cursor: pointer; font-size: 12.5px;
  }
</style>
</head>
<body>
  <header class="topbar">
    <a class="top-link" href="https://mail.google.com">Gmail</a>
    <a class="top-link" href="https://www.google.com/imghp">Images</a>
    <a class="top-link" href="https://gemini.google.com">Gemini</a>
    <button id="apps-btn" class="apps-btn" title="Google Apps" aria-label="Google Apps">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>
    </button>
    <button id="account-btn" class="avatar-pill" title="PRIME X CYBERCORE™">P</button>
  </header>

  <div id="apps-popover" class="apps-popover"></div>

  <main class="main">
    <div class="google-wordmark">${pal.wordmarkHtml}</div>

    <form id="search-form" class="search-wrap">
      <span class="search-icon">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
      </span>
      <input id="search-input" class="search-input" type="text" placeholder="Search Google or type a URL" autocomplete="off" spellcheck="false" autofocus />
      <button type="button" id="ai-mode-btn" class="ai-mode-btn" title="Google AI Mode / Gemini">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>
        <span>AI Mode</span>
      </button>
    </form>

    <div class="quick-ai-row">
      <button type="button" class="quick-ai-pill" data-url="https://gemini.google.com">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>
        <span>Ask Gemini <span class="quick-ai-sub">Online AI Workspace</span></span>
      </button>
      <button type="button" class="quick-ai-pill" data-url="https://aistudio.google.com">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 12h6M12 9v6"/></svg>
        <span>Google AI Studio <span class="quick-ai-sub">Free Gemini Models Online</span></span>
      </button>
    </div>

    <div id="shortcuts-grid" class="shortcuts-grid"></div>
  </main>

  <button id="customize-btn" class="customize-btn" type="button">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
    <span>Customize Chrome</span>
  </button>

  <div id="shortcut-dialog" class="dialog-backdrop">
    <form id="shortcut-form" class="dialog-box">
      <div id="dialog-title" class="dialog-title">Add shortcut</div>
      <div class="field">
        <label for="sc-name">Name</label>
        <input id="sc-name" type="text" placeholder="e.g. Finora" required />
      </div>
      <div class="field">
        <label for="sc-url">URL</label>
        <input id="sc-url" type="text" placeholder="https://finora.trade" required />
      </div>
      <div class="dialog-actions">
        <button id="sc-remove-btn" type="button" class="btn-danger" style="display:none;">Remove</button>
        <button id="sc-cancel-btn" type="button" class="btn-sec">Cancel</button>
        <button type="submit" class="btn-pri">Done</button>
      </div>
    </form>
  </div>

<script>
  let shortcuts = ${shortcutsJson};
  const quickLinks = ${quickLinksJson};
  const engine = ${JSON.stringify(searchEngine)};

  function buildNavUrl(raw) {
    const q = (raw || '').trim();
    if (!q) return '';
    if (/^https?:\\/\\//i.test(q)) return q;
    if (/^localhost(:\\d+)?(\\/.*)?$/i.test(q) || (!/\\s/.test(q) && /^[a-z0-9-]+(\\.[a-z0-9-]+)+(:\\d+)?(\\/.*)?$/i.test(q))) {
      return 'https://' + q;
    }
    const enc = encodeURIComponent(q);
    if (engine === 'duckduckgo') return 'https://duckduckgo.com/?q=' + enc;
    if (engine === 'bing') return 'https://www.bing.com/search?q=' + enc;
    if (engine === 'brave') return 'https://search.brave.com/search?q=' + enc;
    return 'https://www.google.com/search?q=' + enc;
  }

  document.getElementById('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const u = buildNavUrl(document.getElementById('search-input').value);
    if (u) location.href = u;
  });

  document.getElementById('ai-mode-btn').addEventListener('click', () => {
    const q = document.getElementById('search-input').value.trim();
    if (q) {
      location.href = 'https://www.google.com/search?udm=50&q=' + encodeURIComponent(q);
    } else {
      location.href = 'https://gemini.google.com';
    }
  });

  document.querySelectorAll('.quick-ai-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = btn.getAttribute('data-url');
      if (u) location.href = u;
    });
  });

  // Google Apps 9-dot popover
  const appsPopover = document.getElementById('apps-popover');
  quickLinks.forEach((item) => {
    const cell = document.createElement('div');
    cell.className = 'app-cell';
    const dot = document.createElement('span');
    dot.className = 'app-dot';
    dot.style.background = item.color || '#1a73e8';
    dot.textContent = (item.label || 'G')[0].toUpperCase();
    const lbl = document.createElement('span');
    lbl.textContent = item.label;
    cell.append(dot, lbl);
    cell.addEventListener('click', () => { location.href = item.url; });
    appsPopover.appendChild(cell);
  });
  document.getElementById('apps-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    appsPopover.classList.toggle('open');
  });
  document.addEventListener('click', () => appsPopover.classList.remove('open'));
  document.getElementById('account-btn').addEventListener('click', () => {
    fetch('cybercore://api/open-customize', { method: 'POST' }).catch(() => {});
  });
  document.getElementById('customize-btn').addEventListener('click', () => {
    fetch('cybercore://api/open-customize', { method: 'POST' }).catch(() => {});
  });

  // Shortcuts CRUD + Google favicon auto-loader
  const grid = document.getElementById('shortcuts-grid');
  const dialog = document.getElementById('shortcut-dialog');
  const scName = document.getElementById('sc-name');
  const scUrl = document.getElementById('sc-url');
  const scRemove = document.getElementById('sc-remove-btn');
  const dialogTitle = document.getElementById('dialog-title');
  let editingId = null;

  function openShortcutDialog(item) {
    editingId = item ? item.id : null;
    dialogTitle.textContent = item ? 'Edit shortcut' : 'Add shortcut';
    scName.value = item ? item.title : '';
    scUrl.value = item ? item.url : '';
    scRemove.style.display = item ? 'inline-block' : 'none';
    dialog.classList.add('open');
    setTimeout(() => scName.focus(), 30);
  }

  function closeShortcutDialog() {
    dialog.classList.remove('open');
    editingId = null;
  }

  async function mutateShortcuts(payload) {
    const res = await fetch('cybercore://api/shortcuts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      shortcuts = await res.json();
      renderShortcuts();
    }
  }

  document.getElementById('sc-cancel-btn').addEventListener('click', closeShortcutDialog);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) closeShortcutDialog(); });
  scRemove.addEventListener('click', async () => {
    if (!editingId) return;
    await mutateShortcuts({ action: 'remove', id: editingId });
    closeShortcutDialog();
  });
  document.getElementById('shortcut-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = scName.value.trim();
    const url = scUrl.value.trim();
    if (!url) return;
    if (editingId) {
      await mutateShortcuts({ action: 'update', id: editingId, title, url });
    } else {
      await mutateShortcuts({ action: 'add', title, url });
    }
    closeShortcutDialog();
  });

  function renderShortcuts() {
    grid.innerHTML = '';
    shortcuts.forEach((sc) => {
      const tile = document.createElement('div');
      tile.className = 'shortcut-tile';
      tile.title = sc.url;

      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'shortcut-more';
      more.textContent = '⋮';
      more.title = 'Edit or remove shortcut';
      more.addEventListener('click', (e) => {
        e.stopPropagation();
        openShortcutDialog(sc);
      });

      const circle = document.createElement('div');
      circle.className = 'shortcut-circle';
      try {
        const host = new URL(sc.url).hostname;
        const img = document.createElement('img');
        img.alt = sc.title;
        img.src = 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=64';
        img.onerror = () => {
          circle.textContent = (sc.title || host || 'W')[0].toUpperCase();
        };
        circle.appendChild(img);
      } catch {
        circle.textContent = (sc.title || 'W')[0].toUpperCase();
      }

      const label = document.createElement('div');
      label.className = 'shortcut-title';
      label.textContent = sc.title;

      tile.append(more, circle, label);
      tile.addEventListener('click', () => { location.href = sc.url; });
      grid.appendChild(tile);
    });

    const addTile = document.createElement('div');
    addTile.className = 'shortcut-tile';
    addTile.innerHTML = '<div class="shortcut-circle" style="font-size:24px;font-weight:400;">+</div><div class="shortcut-title">Add shortcut</div>';
    addTile.addEventListener('click', () => openShortcutDialog(null));
    grid.appendChild(addTile);
  }

  renderShortcuts();
</script>
</body>
</html>`;
}
