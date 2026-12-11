import { app, type Session } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

/** Site logos for the bookmarks bar, saved from pages the user has visited. No outside icon service is asked. */
const MAX_BYTES = 96 * 1024;
let cache: Record<string, string> | null = null;
const failed = new Set<string>();

const file = () => path.join(app.getPath('userData'), 'bookmark-icons.json');

function load(): Record<string, string> {
  if (!cache) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file(), 'utf-8')) as unknown;
      cache = parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    } catch {
      cache = {};
    }
  }
  return cache;
}

export function hostOf(url: string | undefined): string {
  try {
    const u = new URL(url || '');
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

export interface OpenPageIcon {
  url: string;
  favicon: string;
  session: Session;
}

let pruned = false;

function persist(): void {
  fs.promises.writeFile(file(), JSON.stringify(load())).catch(() => undefined);
}

export function saveSiteIcon(url: string, icon: string): void {
  const host = hostOf(url);
  if (!host || load()[host] === icon) return;
  load()[host] = icon;
  persist();
}

export function savedSiteIcons(urls: string[]): Record<string, string> {
  const icons = load();
  return Object.fromEntries(urls.map(hostOf).filter((h) => icons[h]).map((h) => [h, icons[h]]));
}

export async function bookmarkIcons(urls: string[], open: OpenPageIcon[], alsoKeep: string[] = []): Promise<Record<string, string>> {
  const icons = load();
  const hosts = new Set(urls.map(hostOf).filter(Boolean));
  let changed = false;
  // Forget logos of removed sites, once per run so an open Add dialog never loses its find
  if (!pruned) {
    pruned = true;
    const keep = new Set([...hosts, ...alsoKeep.map(hostOf)]);
    for (const host of Object.keys(icons)) {
      if (!keep.has(host)) {
        delete icons[host];
        changed = true;
      }
    }
  }
  await Promise.all(
    [...hosts].map(async (host) => {
      if (icons[host]) return;
      const page = open.find((p) => hostOf(p.url) === host && /^(https?|data):/.test(p.favicon));
      if (!page || failed.has(page.favicon)) return;
      if (page.favicon.startsWith('data:image/')) {
        if (page.favicon.length <= MAX_BYTES * 1.4) {
          icons[host] = page.favicon;
          changed = true;
        }
        return;
      }
      try {
        const res = await page.session.fetch(page.favicon, { signal: AbortSignal.timeout(8000) });
        const type = (res.headers.get('content-type') || 'image/x-icon').split(';')[0].trim();
        const body = Buffer.from(await res.arrayBuffer());
        if (!res.ok || !type.startsWith('image/') || !body.length || body.length > MAX_BYTES) throw new Error('not an icon');
        icons[host] = `data:${type};base64,${body.toString('base64')}`;
        changed = true;
      } catch {
        failed.add(page.favicon);
      }
    })
  );
  if (changed) persist();
  return { ...icons };
}
