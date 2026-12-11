const GOOGLE_APP_SVGS: Record<string, string> = {
  google:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"/></svg>',
  maps:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#1A73E8" d="M12 2a7 7 0 0 0-7 7c0 1.9.76 3.62 2 4.88L12 19l5-5.12A7 7 0 0 0 12 2z"/><path fill="#EA4335" d="M12 2a7 7 0 0 0-6.52 4.46L12 11.2 18.52 6.46A7 7 0 0 0 12 2z"/><path fill="#FBBC04" d="M5.48 6.46A6.97 6.97 0 0 0 7 13.88L12 11.2 5.48 6.46z"/><path fill="#34A853" d="M12 11.2l-5 2.68L12 22l5-8.12-5-2.68z"/><circle fill="#FFFFFF" cx="12" cy="9" r="2.6"/></svg>',
  youtube:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#FF0000" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.3 31.3 0 0 0 0 12a31.3 31.3 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.3 31.3 0 0 0 24 12a31.3 31.3 0 0 0-.5-5.8z"/><path fill="#FFFFFF" d="M9.6 15.6V8.4L15.9 12l-6.3 3.6z"/></svg>',
  gemini:
    '<svg viewBox="0 0 24 24" width="28" height="28"><defs><linearGradient id="gGem" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse"><stop stop-color="#1C7DFB"/><stop offset="0.5" stop-color="#8B5CF6"/><stop offset="1" stop-color="#EC4899"/></linearGradient></defs><path fill="url(#gGem)" d="M12 1c.5 5.8 5.2 10.5 11 11-5.8.5-10.5 5.2-11 11-.5-5.8-5.2-10.5-11-11C6.8 11.5 11.5 6.8 12 1z"/></svg>',
  gmail:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#4285F4" d="M2 6.8V19c0 1.1.9 2 2 2h3V11.2L2 6.8z"/><path fill="#34A853" d="M17 11.2V21h3c1.1 0 2-.9 2-2V6.8l-5 4.4z"/><path fill="#FBBC04" d="M17 4.7V11.2l5-4.4V5.2c0-1.6-1.8-2.5-3.1-1.6L17 4.7z"/><path fill="#EA4335" d="M7 11.2V4.7L12 8.5l5-3.8v6.5L12 15l-5-3.8z"/><path fill="#C5221F" d="M2 5.2v1.6l5 4.4V4.7L5.1 3.6C3.8 2.7 2 3.6 2 5.2z"/></svg>',
  drive:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#34A853" d="M8.1 3L1.5 14.5l3.3 5.7L11.4 8.7 8.1 3z"/><path fill="#FBBC04" d="M15.9 3H8.1l6.6 11.5h7.8L15.9 3z"/><path fill="#4285F4" d="M19.2 20.2H4.8l-3.3-5.7h14.4l6.6 0-3.3 5.7z"/></svg>',
  translate:
    '<svg viewBox="0 0 24 24" width="28" height="28"><rect x="2" y="2" width="13" height="13" rx="3" fill="#4285F4"/><rect x="9" y="9" width="13" height="13" rx="3" fill="#E8EAED"/><path fill="#FFFFFF" d="M8.5 5.2H7.2L4.9 11.8h1.3l.5-1.5h2.3l.5 1.5h1.3L8.5 5.2zm-1.4 4l.7-2.2.7 2.2H7.1z"/><path fill="#5F6368" d="M15.5 11.5v1.2h-3.2v1.1h4.1a5.4 5.4 0 0 1-1.1 2.4c-.6-.6-1-1.3-1.2-1.8h-1.1c.3.9.8 1.8 1.6 2.6l-1.9 1.8.8.8 1.9-1.9 1.9 1.9.8-.8-1.9-1.8a6.6 6.6 0 0 0 1.4-3.2h1.2v-1.1h-3.2v-1.2h-1.1z"/></svg>',
  photos:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#FBBC04" d="M12 2a5 5 0 0 0-5 5v5h5V2z"/><path fill="#EA4335" d="M22 12a5 5 0 0 0-5-5h-5v5h10z"/><path fill="#4285F4" d="M12 22a5 5 0 0 0 5-5v-5h-5v10z"/><path fill="#34A853" d="M2 12a5 5 0 0 0 5 5h5v-5H2z"/></svg>',
  calendar:
    '<svg viewBox="0 0 24 24" width="28" height="28"><rect x="3" y="3" width="18" height="18" rx="3" fill="#FFFFFF"/><path fill="#4285F4" d="M6 3h12a3 3 0 0 1 3 3v2H3V6a3 3 0 0 1 3-3z"/><path fill="#34A853" d="M18 21h-3v-3h6v0a3 3 0 0 1-3 3z"/><path fill="#FBBC04" d="M21 8v10h-3V8h3z"/><path fill="#EA4335" d="M15 21H6a3 3 0 0 1-3-3h12v3z"/><text x="12" y="16" text-anchor="middle" font-size="8" font-weight="700" fill="#1A73E8" font-family="Arial,sans-serif">31</text></svg>',
  meet:
    '<svg viewBox="0 0 24 24" width="28" height="28"><rect x="2" y="5" width="14" height="14" rx="3" fill="#00AC47"/><path fill="#0066DA" d="M2 9V7a2 2 0 0 1 2-2h4v4H2z"/><path fill="#FFBA00" d="M16 9l5-3.5a1 1 0 0 1 1.5.9v11.2a1 1 0 0 1-1.5.9L16 15V9z"/><path fill="#EA4335" d="M2 15v2a2 2 0 0 0 2 2h4v-4H2z"/></svg>',
  docs:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#4285F4" d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path fill="#A1C2FA" d="M14 2v5h5l-5-5z"/><path fill="#FFFFFF" d="M8 11h8v1.6H8zm0 3h8v1.6H8zm0 3h5.5v1.6H8z"/></svg>',
  sheets:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#0F9D58" d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path fill="#87CEAC" d="M14 2v5h5l-5-5z"/><path fill="#FFFFFF" d="M7.5 11v7h9v-7h-9zm4 5.5H9v-1.8h2.5v1.8zm0-3H9v-1.3h2.5v1.3zm3.5 3h-2.5v-1.8H15v1.8zm0-3h-2.5v-1.3H15v1.3z"/></svg>',
  slides:
    '<svg viewBox="0 0 24 24" width="28" height="28"><path fill="#F4B400" d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path fill="#FCE8B2" d="M14 2v5h5l-5-5z"/><rect x="7.5" y="11" width="9" height="6" rx="0.8" fill="#FFFFFF"/></svg>',
  keep:
    '<svg viewBox="0 0 24 24" width="28" height="28"><rect x="3" y="2" width="18" height="20" rx="3" fill="#FBBC04"/><path fill="#FFFFFF" d="M12 6a4 4 0 0 0-2.2 7.3V15h4.4v-1.7A4 4 0 0 0 12 6zm-1.8 10.5v1.5h3.6v-1.5h-3.6z"/></svg>',
  news:
    '<svg viewBox="0 0 24 24" width="28" height="28"><rect x="2" y="4" width="20" height="16" rx="3" fill="#4285F4"/><rect x="5" y="7" width="14" height="3" rx="1" fill="#FFFFFF"/><rect x="5" y="12" width="6" height="5" rx="1" fill="#FBBC04"/><rect x="13" y="12" width="6" height="2" rx="0.8" fill="#FFFFFF"/><rect x="13" y="15" width="6" height="2" rx="0.8" fill="#FFFFFF"/></svg>',
  contacts:
    '<svg viewBox="0 0 24 24" width="28" height="28"><circle cx="12" cy="12" r="10" fill="#1A73E8"/><circle cx="12" cy="9" r="3.2" fill="#FFFFFF"/><path fill="#FFFFFF" d="M6.5 18c.8-2.8 3-4.2 5.5-4.2s4.7 1.4 5.5 4.2a8.2 8.2 0 0 1-11 0z"/></svg>',
  aistudio:
    '<svg viewBox="0 0 24 24" width="28" height="28"><rect x="2" y="2" width="20" height="20" rx="5" fill="#4F46E5"/><path fill="#FFFFFF" d="M12 6l1.5 4.5L18 12l-4.5 1.5L12 18l-1.5-4.5L6 12l4.5-1.5L12 6z"/></svg>',
  notebooklm:
    '<svg viewBox="0 0 24 24" width="28" height="28"><circle cx="12" cy="12" r="10" fill="#0F766E"/><path fill="none" stroke="#FFFFFF" stroke-width="2" d="M7 15a5 5 0 0 1 10 0M9 15a3 3 0 0 1 6 0"/></svg>'
};

export function getGoogleAppSvg(id: string, fallbackLetter = 'G', fallbackColor = '#4285F4'): string {
  const key = (id || '').toLowerCase();
  if (GOOGLE_APP_SVGS[key]) {
    return GOOGLE_APP_SVGS[key];
  }
  const ch = (fallbackLetter || 'G').charAt(0).toUpperCase();
  return `<svg viewBox="0 0 24 24" width="28" height="28"><circle cx="12" cy="12" r="10" fill="${fallbackColor}"/><text x="12" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF" font-family="Arial,sans-serif">${ch}</text></svg>`;
}

/** Sites whose own logo is drawn here, by host name. */
export const KNOWN_LOGOS: Record<string, string> = {
  'google.com': 'google',
  'youtube.com': 'youtube',
  'mail.google.com': 'gmail',
  'translate.google.com': 'translate',
  'drive.google.com': 'drive',
  'maps.google.com': 'maps',
  'photos.google.com': 'photos',
  'calendar.google.com': 'calendar',
  'meet.google.com': 'meet',
  'docs.google.com': 'docs',
  'keep.google.com': 'keep',
  'news.google.com': 'news',
  'aistudio.google.com': 'aistudio',
  'notebooklm.google.com': 'notebooklm'
};
