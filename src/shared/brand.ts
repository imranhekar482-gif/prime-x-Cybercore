let uid = 0;

/** The PRIME X CYBERCORE logo. Same drawing as build/logo.svg. */
export function brandLogo(size: number): string {
  return `<svg width="${size}" height="${size}" viewBox="2 2 124 124" aria-hidden="true"><path d="M64 64A34 34 0 0 1 64.00 4.00A60 60 0 0 1 124.00 64.00A34 34 0 0 0 64 64Z" fill="#2b6cf6"/><path d="M64 64A34 34 0 0 1 124.00 64.00A60 60 0 0 1 64.00 124.00A34 34 0 0 0 64 64Z" fill="#12b5a6"/><path d="M64 64A34 34 0 0 1 64.00 124.00A60 60 0 0 1 4.00 64.00A34 34 0 0 0 64 64Z" fill="#ffb81c"/><path d="M64 64A34 34 0 0 1 4.00 64.00A60 60 0 0 1 64.00 4.00A34 34 0 0 0 64 64Z" fill="#f5533d"/><circle cx="64" cy="64" r="21" fill="#fff"/></svg>`;
}

/** Gemini spark. The gem-live class makes it turn and breathe (GPU-only transform). */
export function geminiSpark(size: number): string {
  const n = `pxs${++uid}`;
  return `<svg class="gem-live" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${n}" x1="3" y1="20" x2="21" y2="4" gradientUnits="userSpaceOnUse"><stop stop-color="#1c7dfb"/><stop offset=".52" stop-color="#8f7bf2"/><stop offset="1" stop-color="#e0708a"/></linearGradient></defs><path fill="url(#${n})" d="M12 1c.5 5.8 5.2 10.5 11 11-5.8.5-10.5 5.2-11 11-.5-5.8-5.2-10.5-11-11C6.8 11.5 11.5 6.8 12 1z"/></svg>`;
}

export const GEMINI_LIVE_CSS = `
  .gem-live { display: block; flex-shrink: 0; will-change: transform; animation: gemLive 5s cubic-bezier(0.65, 0, 0.35, 1) infinite; }
  @keyframes gemLive {
    0% { transform: rotate(0) scale(1); }
    22% { transform: rotate(90deg) scale(0.72); }
    44% { transform: rotate(180deg) scale(1.08); }
    54%, 100% { transform: rotate(180deg) scale(1); }
  }`;
