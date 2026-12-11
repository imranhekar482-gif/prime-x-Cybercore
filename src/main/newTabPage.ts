import { AppStore } from './store';
import { getGoogleAppSvg } from './googleIcons';
import { readWallpaper } from './wallpaper';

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
      bg: '#f4f5f8',
      surface: '#ffffff',
      cardBg: '#ffffff',
      tileBg: '#f1f3f4',
      tileHover: '#e8eaed',
      text: '#202124',
      muted: '#5f6368',
      pillBg: '#f1f3f4',
      pillHover: '#e2e6ea',
      border: 'rgba(60, 64, 67, 0.16)',
      accent: accentColor || '#1a73e8',
      searchBg: '#ffffff',
      searchBorder: '1px solid #dfe1e5',
      searchShadow: '0 2px 8px rgba(32,33,36,0.12)'
    };
  }

  const themeBgMap: Record<string, { bg: string; surface: string; cardBg: string; tileBg: string; tileHover: string; pillBg: string; pillHover: string }> = {
    midnight: { bg: '#16192b', surface: '#1e233a', cardBg: '#252b47', tileBg: '#262b47', tileHover: '#313759', pillBg: '#232842', pillHover: '#2e3454' },
    emerald: { bg: '#13221d', surface: '#1a2e27', cardBg: '#203830', tileBg: '#213a31', tileHover: '#2a4a3f', pillBg: '#1d332c', pillHover: '#264239' },
    crimson: { bg: '#26181e', surface: '#311f27', cardBg: '#3b262f', tileBg: '#3d2730', tileHover: '#4d323d', pillBg: '#36222a', pillHover: '#452b35' },
    dark: { bg: '#0e0f13', surface: '#17181d', cardBg: '#20222a', tileBg: '#1b1d24', tileHover: '#262933', pillBg: '#1b1d24', pillHover: '#262933' }
  };

  const c = themeBgMap[theme] || themeBgMap.dark;
  return {
    ...c,
    text: '#f1f3f4',
    muted: '#c4c7c5',
    border: 'rgba(255, 255, 255, 0.12)',
    accent: accentColor || '#a8c7fa',
    searchBg: '#ffffff',
    searchBorder: 'none',
    searchShadow: '0 4px 18px rgba(0,0,0,0.28)'
  };
}

export function renderNewTabHtml(store: AppStore): string {
  const data = store.getState();
  const pal = resolveNewTabPalette(data.theme, data.accentColor);
  const shortcutsJson = JSON.stringify(data.newTabShortcuts || []).replace(/</g, '\\u003c');
  const quickLinksWithIcons = (data.quickLinks || []).map((q) => ({
    ...q,
    svg: getGoogleAppSvg(q.id, q.label, q.color)
  }));
  const quickLinksJson = JSON.stringify(quickLinksWithIcons).replace(/</g, '\\u003c');
  const searchEngine = data.searchEngine || 'google';
  const sessionMode = data.sessionMode || 'isolated';
  const showShortcuts = data.showShortcuts !== false;
  const shortcutsCompact = Boolean(data.shortcutsCompact);

  const wp = readWallpaper();
  const isLight = data.theme === 'light' && !wp;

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
    --nt-card: ${pal.cardBg};
    --nt-tile-bg: ${pal.tileBg};
    --nt-tile-hover: ${pal.tileHover};
    --nt-pill-bg: ${pal.pillBg};
    --nt-pill-hover: ${pal.pillHover};
    --nt-text: ${pal.text};
    --nt-muted: ${pal.muted};
    --nt-border: ${pal.border};
    --nt-accent: ${escAttr(pal.accent)};
    --spring: linear(0, 0.04817, 0.1608, 0.3015, 0.4461, 0.5804, 0.6966, 0.792, 0.8665, 0.9223, 0.962, 0.9887, 1.005, 1.015, 1.019, 1.02, 1.019, 1.016, 1.013, 1.01, 1.008, 1.006, 1.004, 1.002, 1.001, 1.001, 1, 0.9998, 1);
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

  @keyframes fadeSlideUp {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes popScaleIn {
    from { opacity: 0; transform: translateY(-6px) scale(0.96); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .topbar {
    display: flex; align-items: center; justify-content: flex-end;
    gap: 15px; padding: 14px 20px; font-size: 13px;
  }
  .top-link { opacity: 0.92; cursor: pointer; font-weight: 500; transition: opacity 0.14s; }
  .top-link:hover { text-decoration: underline; opacity: 1; }
  .apps-btn {
    width: 36px; height: 36px; border-radius: 50%; border: none;
    background: transparent; color: var(--nt-text);
    display: inline-flex; align-items: center; justify-content: center;
    cursor: pointer; transition: background 0.14s ease, transform 0.12s ease;
  }
  .apps-btn:hover { background: var(--nt-tile-hover); }
  .apps-btn:active { transform: scale(0.92); }
  .avatar-pill {
    width: 32px; height: 32px; border-radius: 50%;
    background: linear-gradient(135deg, #1a73e8, #4f46e5);
    color: #fff; font-weight: 700; font-size: 13px;
    display: inline-flex; align-items: center; justify-content: center;
    cursor: pointer; border: 2px solid transparent;
    transition: border-color 0.14s ease, transform 0.12s ease;
  }
  .avatar-pill:hover { border-color: rgba(255,255,255,0.45); transform: scale(1.04); }

  .main {
    display: flex; flex-direction: column; align-items: center;
    padding: 52px 20px 80px;
    animation: fadeSlideUp 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .search-wrap {
    width: min(670px, 92vw);
    height: 48px;
    background: ${pal.searchBg};
    border: ${pal.searchBorder};
    box-shadow: ${pal.searchShadow};
    border-radius: 999px;
    display: flex; align-items: center;
    padding: 0 8px 0 16px; gap: 8px;
    transition: transform 0.16s ease, box-shadow 0.16s ease;
  }
  .mic-btn {
    width: 32px; height: 32px; border-radius: 50%; border: none; background: transparent;
    color: #4285f4; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .mic-btn:hover { background: #f1f3f4; }
  .mic-btn.listening { background: #fce8e6; color: #ea4335; animation: popScaleIn 0.2s ease; }
  .search-wrap:focus-within { transform: translateY(-1px); }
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
    transition: background 0.14s ease, transform 0.12s ease;
  }
  .ai-mode-btn:hover { background: #e2e6ea; }
  .ai-mode-btn:active { transform: scale(0.95); }

  .quick-ai-row {
    display: flex; align-items: center; justify-content: center;
    gap: 10px; margin-top: 16px; flex-wrap: wrap;
  }
  .quick-ai-pill {
    display: inline-flex; align-items: center; gap: 9px;
    padding: 8px 16px; border-radius: 10px;
    background: var(--nt-pill-bg); color: var(--nt-text);
    font-size: 12px; font-weight: 600; cursor: pointer; border: none;
    transition: background 0.14s ease, transform 0.14s ease;
  }
  .quick-ai-pill:hover { background: var(--nt-pill-hover); transform: translateY(-1px); }
  .quick-ai-pill:active { transform: scale(0.97); }
  .quick-ai-sub { font-size: 10.5px; color: var(--nt-muted); display: block; font-weight: 400; text-align: left; }

  .shortcuts-grid {
    margin-top: 24px;
    width: min(656px, 95vw);
    display: grid;
    grid-template-columns: repeat(6, minmax(96px, 1fr));
    gap: 8px 4px;
    justify-items: center;
  }
  @media (max-width: 680px) {
    .shortcuts-grid { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  }
  .show-toggle-btn {
    margin-top: 10px; padding: 5px 14px; border-radius: 999px;
    border: 1px solid var(--nt-border); background: var(--nt-pill-bg); color: var(--nt-muted);
    font-size: 11.5px; font-weight: 600; cursor: pointer; transition: background 0.14s, color 0.14s;
  }
  .show-toggle-btn:hover { background: var(--nt-pill-hover); color: var(--nt-text); }
  .shortcut-tile {
    width: 104px; height: 104px; border-radius: 10px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 9px; padding: 8px 6px; cursor: pointer; position: relative;
    transition: background 0.15s ease, transform 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .shortcut-tile:hover { background: var(--nt-tile-hover); transform: translateY(-2px); }
  .shortcut-tile:active { transform: scale(0.95); }
  .shortcut-circle {
    width: 48px; height: 48px; border-radius: 50%;
    background: var(--nt-tile-bg);
    display: flex; align-items: center; justify-content: center;
    overflow: hidden; font-weight: 700; font-size: 19px; color: var(--nt-text);
    box-shadow: 0 2px 6px rgba(0,0,0,0.16);
  }
  .shortcut-circle img { width: 24px; height: 24px; object-fit: contain; border-radius: 4px; }
  .shortcut-emoji { font-size: 23px; line-height: 1; }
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
    border: 1px solid var(--nt-border);
    background: var(--nt-pill-bg); color: var(--nt-text);
    font-size: 12.5px; font-weight: 600; cursor: pointer;
    display: inline-flex; align-items: center; gap: 7px;
    box-shadow: 0 4px 14px rgba(0,0,0,0.22);
    transition: background 0.14s ease, transform 0.14s ease;
  }
  .customize-btn:hover { background: var(--nt-pill-hover); transform: translateY(-1px); }

  /* Google Apps 9-Dot Card (Your Favorites + More Google Apps + More from Google) */
  .apps-popover {
    position: fixed; top: 58px; right: 18px; width: 326px; max-height: 460px; overflow-y: auto;
    background: var(--nt-surface); border: 1px solid var(--nt-border);
    border-radius: 20px; padding: 14px; box-shadow: 0 16px 44px rgba(0,0,0,0.48);
    display: none; flex-direction: column; gap: 10px; z-index: 60;
    animation: popScaleIn 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .apps-popover.open { display: flex; }
  .apps-sec-label { font-size: 11px; font-weight: 700; color: var(--nt-muted); padding: 0 6px; letter-spacing: 0.3px; }
  .apps-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; background: var(--nt-card); padding: 10px; border-radius: 14px; }
  .app-cell {
    display: flex; flex-direction: column; align-items: center; gap: 5px;
    padding: 9px 4px; border-radius: 10px; cursor: pointer; font-size: 11.5px;
    transition: background 0.12s ease, transform 0.12s ease;
  }
  .app-cell:hover { background: var(--nt-tile-hover); transform: translateY(-1px); }
  .app-dot {
    width: 32px; height: 32px; border-radius: 50%;
    display: inline-flex; align-items: center; justify-content: center;
    color: #fff; font-weight: 700; font-size: 14px;
  }
  .apps-more-btn {
    align-self: center; padding: 7px 18px; border-radius: 999px;
    border: 1px solid var(--nt-border); background: transparent; color: var(--nt-accent);
    font-size: 12px; font-weight: 600; cursor: pointer; margin-top: 2px;
  }
  .apps-more-btn:hover { background: var(--nt-tile-hover); }

  /* Google Account Profile Popover Card */
  .account-popover {
    position: fixed; top: 58px; right: 18px; width: 320px;
    background: var(--nt-surface); border: 1px solid var(--nt-border);
    border-radius: 22px; padding: 16px; box-shadow: 0 18px 46px rgba(0,0,0,0.52);
    display: none; flex-direction: column; align-items: center; gap: 10px; z-index: 65;
    animation: popScaleIn 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .account-popover.open { display: flex; }
  .acct-sub { font-size: 12px; color: var(--nt-muted); }
  .acct-avatar-lg {
    width: 62px; height: 62px; border-radius: 50%;
    background: linear-gradient(135deg, #1a73e8, #4f46e5);
    color: #fff; font-size: 26px; font-weight: 700;
    display: flex; align-items: center; justify-content: center;
  }
  .acct-greeting { font-size: 18px; font-weight: 600; }
  .acct-manage-btn {
    padding: 8px 18px; border-radius: 999px; border: 1px solid var(--nt-border);
    background: transparent; color: var(--nt-accent); font-size: 12.5px; font-weight: 600;
    cursor: pointer; transition: background 0.14s;
  }
  .acct-manage-btn:hover { background: var(--nt-tile-hover); }
  .acct-actions-card {
    width: 100%; background: var(--nt-card); border-radius: 14px; overflow: hidden;
    display: flex; flex-direction: column;
  }
  .acct-action-btn {
    width: 100%; padding: 11px 14px; border: none; background: transparent;
    color: var(--nt-text); font-size: 12.5px; font-weight: 500;
    display: flex; align-items: center; gap: 11px; cursor: pointer; text-align: left;
    border-bottom: 1px solid var(--nt-border);
  }
  .acct-action-btn:last-child { border-bottom: none; }
  .acct-action-btn:hover { background: var(--nt-tile-hover); }
  .acct-footer { font-size: 11px; color: var(--nt-muted); display: flex; gap: 10px; margin-top: 2px; }
  .acct-footer a:hover { text-decoration: underline; }

  .dialog-backdrop {
    position: fixed; inset: 0; background: rgba(0,0,0,0.58);
    display: none; align-items: center; justify-content: center; z-index: 100;
  }
  .dialog-backdrop.open { display: flex; }
  .dialog-box {
    width: min(400px, 92vw); background: var(--nt-surface); color: var(--nt-text);
    border: 1px solid var(--nt-border); border-radius: 14px; padding: 18px;
    display: flex; flex-direction: column; gap: 12px;
    box-shadow: 0 18px 46px rgba(0,0,0,0.55);
    animation: popScaleIn 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .dialog-title { font-size: 15px; font-weight: 700; }
  .field label { display: block; font-size: 11.5px; color: var(--nt-muted); margin-bottom: 4px; }
  .field input {
    width: 100%; height: 34px; border-radius: 7px; padding: 0 10px;
    border: 1px solid var(--nt-border); background: var(--nt-bg); color: var(--nt-text);
    outline: none; font-size: 13px;
  }
  .emoji-picker-row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
  .emoji-chip {
    padding: 4px 8px; border-radius: 7px; border: 1px solid var(--nt-border);
    background: var(--nt-card); color: var(--nt-text); cursor: pointer; font-size: 12.5px;
  }
  .emoji-chip.active { border-color: var(--nt-accent); background: var(--nt-tile-hover); }
  .dialog-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 4px; }
  .btn-sec {
    padding: 7px 14px; border-radius: 999px; border: 1px solid var(--nt-border);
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

  /* Aurora Core start page */
  html, body, .brand-title { font-family: 'Segoe UI Variable Display', 'Segoe UI', Roboto, Arial, sans-serif; }
  ::-webkit-scrollbar { width: 10px; }
  ::-webkit-scrollbar-thumb { background: rgba(128,134,150,0.4); border-radius: 10px; border: 3px solid transparent; background-clip: padding-box; }
  .wallpaper { position: fixed; inset: 0; z-index: -1; overflow: hidden; background: #000; }
  .wallpaper img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .main { padding-top: clamp(20px, 7vh, 76px); }
  .clock { font-size: clamp(52px, 9vw, 84px); font-weight: 300; line-height: 1; letter-spacing: -2px; font-variant-numeric: tabular-nums; }
  .greeting { margin: 10px 0 26px; font-size: 15px; color: var(--nt-muted); }
  .brand-title { display: flex; align-items: center; gap: 9px; margin-bottom: 22px; font-size: 14px; font-weight: 700; }
  .brand-title svg { display: block; }
  .search-wrap { height: 54px; border-radius: 18px; padding: 0 10px 0 18px; transition: border-color 0.16s ease, box-shadow 0.16s ease; }
  .search-wrap:focus-within { transform: none; border-color: var(--nt-accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--nt-accent) 18%, transparent); }
  ${isLight ? '' : `
  .search-wrap { background: ${wp ? 'rgba(18,19,24,0.78)' : 'var(--nt-surface)'}; border: 1px solid var(--nt-border); box-shadow: none; }
  .search-input { color: var(--nt-text); }
  .search-input::placeholder, .search-icon { color: var(--nt-muted); }
  .mic-btn { color: var(--nt-muted); }
  .mic-btn:hover { background: var(--nt-tile-hover); color: var(--nt-text); }
  .ai-mode-btn { background: var(--nt-tile-bg); border-color: var(--nt-border); color: var(--nt-text); }
  .ai-mode-btn:hover { background: var(--nt-tile-hover); }`}
  .ai-mode-btn { height: 36px; border-radius: 11px; }
  .quick-ai-pill { border: 1px solid var(--nt-border); border-radius: 12px; }
  .shortcut-tile { border-radius: 16px; }
  .shortcut-circle { border-radius: 15px; width: 52px; height: 52px; box-shadow: none; border: 1px solid var(--nt-border); }
  .avatar-pill, .acct-avatar-lg { background: linear-gradient(135deg, #8b5cf6, #22d3ee 55%, #34d399); color: #0b0c10; }
  .btn-pri { background: var(--nt-accent); color: #0b0c10; }
  ${data.theme === 'light' ? '.btn-pri { color: #fff; background: #1a56db; }' : ''}
  ${wp ? `
  :root { --nt-text: #fff; --nt-muted: rgba(255,255,255,0.8); --nt-border: rgba(255,255,255,0.18);
    --nt-surface: #17181d; --nt-card: #20222a; --nt-bg: #0e0f13;
    --nt-tile-bg: rgba(18,19,24,0.72); --nt-tile-hover: rgba(52,55,66,0.85); --nt-pill-bg: rgba(18,19,24,0.72); --nt-pill-hover: rgba(52,55,66,0.85); }
  body { background: transparent; }
  .clock, .greeting, .brand-title, .shortcut-title, .top-link { text-shadow: 0 1px 6px rgba(0,0,0,0.55); }` : ''}
  @keyframes rise { from { transform: translateY(22px) scale(0.94); } to { transform: none; } }
  @keyframes appear { from { opacity: 0; } to { opacity: 1; } }
  .main { animation: none; }
  .main > *, .shortcut-tile { animation: rise 0.6s var(--spring) backwards, appear 0.22s ease-out backwards; }
  .main > .shortcuts-grid { animation: none; }
  .clock { animation-delay: 0.03s; } .greeting { animation-delay: 0.05s; }
  .search-wrap { animation-delay: 0.07s; } .quick-ai-row { animation-delay: 0.1s; }
  ${Array.from({ length: 12 }, (_, i) => `.shortcut-tile:nth-child(${i + 1}) { animation-delay: ${(0.12 + i * 0.022).toFixed(3)}s; }`).join(' ')}
  .shortcut-tile { transition: background 0.15s ease-out, transform 0.45s var(--spring); }
  .shortcut-tile:hover { transform: none; }
  .shortcut-tile:active { transform: scale(0.9); transition-duration: 0.1s; }
  .quick-ai-pill, .ai-mode-btn, .customize-btn { transition: background 0.15s ease-out, transform 0.45s var(--spring); }
  .quick-ai-pill:hover, .customize-btn:hover { transform: none; }
  .quick-ai-pill:active, .ai-mode-btn:active, .customize-btn:active { transform: scale(0.94); transition-duration: 0.1s; }
  .apps-popover, .account-popover { transform-origin: top right; animation: popGrow 0.46s var(--spring), appear 0.12s ease-out; }
  .dialog-box { animation: rise 0.5s var(--spring), appear 0.16s ease-out; }
  @keyframes popGrow { from { transform: scale(0.84); } to { transform: none; } }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
</style>
</head>
<body>
  ${wp ? `<div class="wallpaper"><img alt="" src="cybercore://newtab/__wallpaper?v=${wp.version}" style="filter:brightness(${(1 - wp.dim / 100).toFixed(2)})${wp.blur > 0 ? ` blur(${wp.blur}px)` : ''};${wp.blur > 0 ? 'transform:scale(1.08)' : ''}" /></div>` : ''}
  <header class="topbar">
    <a class="top-link" href="https://mail.google.com">Gmail</a>
    <a class="top-link" href="https://www.google.com/imghp">Images</a>
    <a id="top-gemini-link" class="top-link" href="https://gemini.google.com">Gemini</a>
    <button id="apps-btn" class="apps-btn" title="Google Apps" aria-label="Google Apps">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="19" cy="19" r="2"/></svg>
    </button>
    <button id="account-btn" class="avatar-pill" title="Google Account">P</button>
  </header>

  <div id="apps-popover" class="apps-popover">
    <div class="apps-sec-label">Your Favorites</div>
    <div id="apps-favorites-grid" class="apps-grid"></div>
    <div class="apps-sec-label">More Google Apps</div>
    <div id="apps-more-grid" class="apps-grid"></div>
    <button id="more-google-btn" type="button" class="apps-more-btn">More from Google</button>
  </div>

  <div id="account-popover" class="account-popover">
    <div class="acct-sub">${sessionMode === 'isolated' ? 'Isolated Tab Google Session' : 'Shared Chrome Google Session'}</div>
    <div class="acct-avatar-lg">P</div>
    <div class="acct-greeting">Hi, Prime User!</div>
    <button id="acct-manage-btn" type="button" class="acct-manage-btn">Manage your Google Account</button>
    <div class="acct-actions-card">
      <button type="button" class="acct-action-btn" data-url="https://accounts.google.com/AddSession">
        <span>+</span><span>Add another account</span>
      </button>
      <button type="button" class="acct-action-btn" data-url="https://one.google.com/about">
        <span>★</span><span>Get a Google One plan</span>
      </button>
      <button type="button" class="acct-action-btn" data-url="https://accounts.google.com/Logout">
        <span>↪</span><span>Sign out of all accounts</span>
      </button>
    </div>
    <div class="acct-footer">
      <a href="https://policies.google.com/privacy">Privacy Policy</a>
      <span>•</span>
      <a href="https://policies.google.com/terms">Terms of Service</a>
    </div>
  </div>

  <main class="main">
    <div class="brand-title"><svg width="26" height="26" viewBox="0 0 32 32" fill="none">
  <defs><linearGradient id="ntLogo" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse"><stop stop-color="#8b5cf6"/><stop offset=".5" stop-color="#22d3ee"/><stop offset="1" stop-color="#34d399"/></linearGradient></defs>
  <path d="M16 1.5c9.9 0 14.5 4.6 14.5 14.5S25.9 30.5 16 30.5 1.5 25.9 1.5 16 6.1 1.5 16 1.5Z" fill="url(#ntLogo)"/>
  <path d="M9.5 9.5 22.5 22.5M22.5 9.5 9.5 22.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
  <circle cx="16" cy="16" r="2.4" fill="#22d3ee" stroke="#fff"/>
</svg><span>PRIME X CYBERCORE</span></div>
    <div id="clock" class="clock"></div>
    <div id="greeting" class="greeting"></div>

    <form id="search-form" class="search-wrap">
      <span class="search-icon">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
      </span>
      <input id="search-input" class="search-input" type="text" placeholder="Search Google or type a URL" autocomplete="off" spellcheck="false" autofocus />
      <button type="button" id="voice-btn" class="mic-btn" title="Search by voice">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
      </button>
      <button type="button" id="ai-mode-btn" class="ai-mode-btn" title="Google AI Mode">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>
        <span>AI Mode</span>
      </button>
    </form>

    <div class="quick-ai-row">
      <button type="button" id="nt-ask-gemini-btn" class="quick-ai-pill">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>
        <span>Ask Gemini <span class="quick-ai-sub">Open Gemini Side Panel</span></span>
      </button>
      <button type="button" class="quick-ai-pill" data-url="https://aistudio.google.com">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 12h6M12 9v6"/></svg>
        <span>Google AI Studio <span class="quick-ai-sub">Online Gemini Workspace</span></span>
      </button>
    </div>

    <div id="shortcuts-grid" class="shortcuts-grid"></div>
    <button id="shortcuts-show-btn" type="button" class="show-toggle-btn" style="display:none;"></button>
  </main>

  <button id="customize-btn" class="customize-btn" type="button">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
    <span>Customize Browser</span>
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
      <div class="field">
        <label for="sc-icon">Emoji / Icon (optional — leave blank for site logo)</label>
        <input id="sc-icon" type="text" placeholder="e.g. 🚀 or leave blank for Auto Logo" />
        <div class="emoji-picker-row" id="emoji-picker-row"></div>
      </div>
      <div class="dialog-actions">
        <button id="sc-remove-btn" type="button" class="btn-danger" style="display:none;">Remove</button>
        <button id="sc-cancel-btn" type="button" class="btn-sec">Cancel</button>
        <button type="submit" class="btn-pri">Done</button>
      </div>
    </form>
  </div>

<script>
  (function startClock() {
    const clock = document.getElementById('clock');
    const greeting = document.getElementById('greeting');
    function tick() {
      const now = new Date();
      const h = now.getHours();
      clock.textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const hello = h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
      greeting.textContent = hello + ' · ' + now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
      setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 20);
    }
    tick();
  })();
  let shortcuts = ${shortcutsJson};
  const quickLinks = ${quickLinksJson};
  const engine = ${JSON.stringify(searchEngine)};
  let showShortcuts = ${JSON.stringify(showShortcuts)};
  let shortcutsCompact = ${JSON.stringify(shortcutsCompact)};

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
    if (engine === 'yahoo') return 'https://search.yahoo.com/search?p=' + enc;
    if (engine === 'ecosia') return 'https://www.ecosia.org/search?q=' + enc;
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
      fetch('/__api/open-gemini', { method: 'POST' }).catch(() => { location.href = 'https://gemini.google.com'; });
    }
  });

  document.getElementById('nt-ask-gemini-btn').addEventListener('click', () => {
    fetch('/__api/open-gemini', { method: 'POST' }).catch(() => { location.href = 'https://gemini.google.com'; });
  });

  document.querySelectorAll('.quick-ai-pill[data-url]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = btn.getAttribute('data-url');
      if (u) location.href = u;
    });
  });

  // Google Apps 9-dot popover (Your Favorites + More Google Apps + More from Google)
  const appsPopover = document.getElementById('apps-popover');
  const accountPopover = document.getElementById('account-popover');
  const favGrid = document.getElementById('apps-favorites-grid');
  const moreGrid = document.getElementById('apps-more-grid');

  quickLinks.forEach((item, idx) => {
    const cell = document.createElement('div');
    cell.className = 'app-cell';
    const iconBox = document.createElement('span');
    iconBox.className = 'app-dot';
    iconBox.style.background = 'transparent';
    iconBox.innerHTML = item.svg || '';
    const lbl = document.createElement('span');
    lbl.textContent = item.label;
    cell.append(iconBox, lbl);
    cell.addEventListener('click', () => { location.href = item.url; });
    (idx < 9 ? favGrid : moreGrid).appendChild(cell);
  });

  document.getElementById('more-google-btn').addEventListener('click', () => {
    location.href = 'https://about.google/products/';
  });

  document.getElementById('apps-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    accountPopover.classList.remove('open');
    appsPopover.classList.toggle('open');
  });

  document.getElementById('account-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    appsPopover.classList.remove('open');
    accountPopover.classList.toggle('open');
  });

  document.getElementById('acct-manage-btn').addEventListener('click', () => {
    location.href = 'https://myaccount.google.com';
  });
  document.querySelectorAll('.acct-action-btn').forEach((b) => {
    b.addEventListener('click', () => {
      const u = b.getAttribute('data-url');
      if (u) location.href = u;
    });
  });

  appsPopover.addEventListener('click', (e) => e.stopPropagation());
  accountPopover.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    appsPopover.classList.remove('open');
    accountPopover.classList.remove('open');
  });

  document.getElementById('voice-btn').addEventListener('click', () => {
    const btn = document.getElementById('voice-btn');
    const inp = document.getElementById('search-input');
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) {
      inp.placeholder = 'Voice input unavailable — type your search here';
      inp.focus();
      return;
    }
    try {
      const rec = new Rec();
      rec.lang = 'en-US';
      rec.interimResults = true;
      btn.classList.add('listening');
      rec.onresult = (ev) => {
        const transcript = Array.from(ev.results).map((r) => r[0].transcript).join('');
        inp.value = transcript;
        if (ev.results[0] && ev.results[0].isFinal && transcript.trim()) {
          const u = buildNavUrl(transcript.trim());
          if (u) location.href = u;
        }
      };
      rec.onend = () => btn.classList.remove('listening');
      rec.onerror = () => btn.classList.remove('listening');
      rec.start();
    } catch {
      btn.classList.remove('listening');
    }
  });

  document.getElementById('customize-btn').addEventListener('click', () => {
    fetch('/__api/open-customize-panel', { method: 'POST' }).catch(() => {});
  });

  // Shortcuts CRUD + Emoji/Favicon picker
  const grid = document.getElementById('shortcuts-grid');
  const dialog = document.getElementById('shortcut-dialog');
  const scName = document.getElementById('sc-name');
  const scUrl = document.getElementById('sc-url');
  const scIcon = document.getElementById('sc-icon');
  const scRemove = document.getElementById('sc-remove-btn');
  const dialogTitle = document.getElementById('dialog-title');
  const emojiPickerRow = document.getElementById('emoji-picker-row');
  let editingId = null;

  const PRESET_EMOJIS = ['', '🚀', '📈', '💰', '🤖', '🎬', '🛒', '📧', '🎮', '🔒', '⭐', '🌐'];
  PRESET_EMOJIS.forEach((em) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'emoji-chip';
    chip.textContent = em || 'Auto Logo';
    chip.addEventListener('click', () => {
      scIcon.value = em;
    });
    emojiPickerRow.appendChild(chip);
  });

  function openShortcutDialog(item) {
    editingId = item ? item.id : null;
    dialogTitle.textContent = item ? 'Edit shortcut' : 'Add shortcut';
    scName.value = item ? item.title : '';
    scUrl.value = item ? item.url : '';
    scIcon.value = item && item.icon ? item.icon : '';
    scRemove.style.display = item ? 'inline-block' : 'none';
    dialog.classList.add('open');
    setTimeout(() => scName.focus(), 30);
  }

  function closeShortcutDialog() {
    dialog.classList.remove('open');
    editingId = null;
  }

  async function mutateShortcuts(payload) {
    const res = await fetch('/__api/shortcuts', {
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
    const icon = scIcon.value.trim();
    if (!url) return;
    if (editingId) {
      await mutateShortcuts({ action: 'update', id: editingId, title, url, icon });
    } else {
      await mutateShortcuts({ action: 'add', title, url, icon });
    }
    closeShortcutDialog();
  });

  const showBtn = document.getElementById('shortcuts-show-btn');
  showBtn.addEventListener('click', async () => {
    shortcutsCompact = !shortcutsCompact;
    renderShortcuts();
    await fetch('/__api/customize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ shortcutsCompact })
    }).catch(() => {});
  });

  function renderShortcuts() {
    grid.innerHTML = '';
    if (!showShortcuts) {
      grid.style.display = 'none';
      showBtn.style.display = 'none';
      return;
    }
    grid.style.display = 'grid';
    const visibleList = shortcutsCompact ? shortcuts.slice(0, 5) : shortcuts;
    visibleList.forEach((sc) => {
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
      if (sc.icon && sc.icon.trim()) {
        const span = document.createElement('span');
        span.className = 'shortcut-emoji';
        span.textContent = sc.icon.trim();
        circle.appendChild(span);
      } else {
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

    if (shortcuts.length > 5) {
      showBtn.style.display = 'inline-flex';
      showBtn.textContent = shortcutsCompact ? 'Show more (' + shortcuts.length + ')' : 'Show less';
    } else {
      showBtn.style.display = 'none';
    }
  }

  renderShortcuts();
</script>
</body>
</html>`;
}
