import type { Session } from 'electron';
import { saveSiteIcon } from './bookmarkIcons';

export interface SiteInfo {
  url: string;
  title: string;
  icon: string;
}

const MAX_HTML = 400 * 1024;
const MAX_ICON = 96 * 1024;

/** "facebook" or "facebook.com/x" -> addresses worth trying, best guess first. */
function candidates(text: string): string[] {
  const t = text.trim();
  if (!t) return [];
  if (/^https?:\/\//i.test(t)) return [t];
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+:\d+/.test(t)) return [];
  if (/^[^\s]+\.[^\s]{2,}/.test(t) || /^localhost(:|\/|$)/i.test(t)) return [`https://${t}`, `http://${t}`];
  const name = t.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return name.length >= 2
    ? [`https://www.${name}.com/`, `https://${name}.com/`, `https://${name}.org/`, `https://${name}.net/`]
    : [];
}

async function readLimited(res: Response, limit: number): Promise<Buffer> {
  const reader = res.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const parts: Buffer[] = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    parts.push(Buffer.from(value));
    size += value.length;
  }
  void reader.cancel().catch(() => undefined);
  return Buffer.concat(parts);
}

function decode(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&apos;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function attr(tag: string, name: string): string {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return decode((m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim());
}

function iconUrls(html: string, base: string): string[] {
  const found: Array<{ url: string; score: number }> = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attr(tag, 'rel').toLowerCase();
    const href = attr(tag, 'href');
    if (!href || !/(^|\s)(icon|apple-touch-icon(-precomposed)?)(\s|$)/.test(rel)) continue;
    const size = Number.parseInt(attr(tag, 'sizes'), 10) || 0;
    const svg = /\.svg(\?|$)/i.test(href) || attr(tag, 'type').includes('svg');
    let score = 40;
    if (svg) score = 90;
    else if (size >= 48 && size <= 256) score = 100 - Math.abs(96 - size) / 8;
    else if (rel.includes('apple')) score = 80;
    else if (size >= 32) score = 60;
    try {
      found.push({ url: new URL(href, base).href, score });
    } catch {
      // Ignore broken icon links
    }
  }
  found.sort((a, b) => b.score - a.score);
  return [
    ...new Set([
      ...found.slice(0, 4).map((f) => f.url),
      new URL('/favicon.ico', base).href,
      new URL('/apple-touch-icon.png', base).href
    ])
  ];
}

async function fetchIcon(ses: Session, url: string): Promise<string> {
  if (url.startsWith('data:image/')) return url.length <= MAX_ICON * 1.4 ? url : '';
  if (!/^https?:/.test(url)) return '';
  try {
    const res = await ses.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (!res.ok) return '';
    const body = await readLimited(res, MAX_ICON + 1);
    if (body.length < 8 || body.length > MAX_ICON) return '';
    let type = (res.headers.get('content-type') || '').split(';')[0].trim();
    if (!type.startsWith('image/')) {
      const magic = body.readUInt32BE(0);
      if (magic === 0x00000100) type = 'image/x-icon';
      else if (magic === 0x89504e47) type = 'image/png';
      else return '';
    }
    return `data:${type};base64,${body.toString('base64')}`;
  } catch {
    return '';
  }
}

/** Opens the site quietly (no cookies sent) to learn its address, name and logo. */
export async function lookupSite(ses: Session, text: string): Promise<SiteInfo | null> {
  for (const candidate of candidates(text)) {
    let res: Response;
    try {
      res = await ses.fetch(candidate, { credentials: 'omit', signal: AbortSignal.timeout(12000) });
    } catch {
      continue;
    }
    const finalUrl = /^https?:/.test(res.url) ? res.url : candidate;
    const html = (await readLimited(res, MAX_HTML).catch(() => Buffer.alloc(0))).toString('utf-8');
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag);
    const siteMeta = metas.find((tag) => attr(tag, 'property') === 'og:site_name');
    const pageTitle = decode(/<title[^>]*>([^<]*)/i.exec(html)?.[1] || '').trim();
    const shortest = pageTitle.split(/\s+[|–—·:-]\s+/).sort((a, b) => a.length - b.length)[0];
    const plain = new URL(finalUrl).hostname.replace(/^www\./, '').split('.')[0];
    const title =
      (siteMeta && attr(siteMeta, 'content')) ||
      (res.ok && shortest) ||
      plain.charAt(0).toUpperCase() + plain.slice(1);
    let icon = '';
    for (const url of iconUrls(html, finalUrl)) {
      icon = await fetchIcon(ses, url);
      if (icon) break;
    }
    // Keep what the user typed when it was an address; a guess uses where the site really lives
    const typedAddress = /[./]/.test(text.trim());
    const url = typedAddress ? candidate : new URL('/', finalUrl).href;
    if (icon) {
      saveSiteIcon(url, icon);
      saveSiteIcon(finalUrl, icon);
    }
    return { url, title: title.slice(0, 60), icon };
  }
  return null;
}
