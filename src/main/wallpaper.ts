import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

export interface WallpaperUpdate {
  /** data:image/... URL to store, null to remove, undefined to keep the current picture */
  image?: string | null;
  dim: number;
  blur: number;
}

const clamp = (n: unknown, max: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : fallback;

function files(): { image: string; meta: string } {
  const dir = app.getPath('userData');
  return { image: path.join(dir, 'wallpaper.bin'), meta: path.join(dir, 'wallpaper.json') };
}

export function saveWallpaper(update: WallpaperUpdate): void {
  const f = files();
  if (update.image === null) {
    fs.rmSync(f.image, { force: true });
    fs.rmSync(f.meta, { force: true });
    return;
  }
  const prev = readWallpaper();
  let mime = prev?.mime || 'image/jpeg';
  let version = prev?.version || Date.now();
  if (typeof update.image === 'string') {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(update.image);
    if (!m) throw new Error('Unsupported wallpaper image.');
    mime = m[1];
    version = Date.now();
    fs.writeFileSync(f.image, Buffer.from(m[2], 'base64'));
  } else if (!prev) {
    return;
  }
  fs.writeFileSync(
    f.meta,
    JSON.stringify({ mime, version, dim: clamp(update.dim, 90, 55), blur: clamp(update.blur, 30, 0) })
  );
}

export function readWallpaper(): { mime: string; version: number; dim: number; blur: number } | null {
  const f = files();
  try {
    if (!fs.existsSync(f.image)) return null;
    const m = JSON.parse(fs.readFileSync(f.meta, 'utf-8')) as Record<string, unknown>;
    return {
      mime: /^image\/(jpeg|png|webp)$/.test(String(m.mime)) ? String(m.mime) : 'image/jpeg',
      version: Number(m.version) || 0,
      dim: clamp(m.dim, 90, 55),
      blur: clamp(m.blur, 30, 0)
    };
  } catch {
    return null;
  }
}

export function readWallpaperImage(): Buffer | null {
  try {
    return fs.readFileSync(files().image);
  } catch {
    return null;
  }
}
