const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 helper for PNG chunks
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function mixColor(c1, c2, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    c1[0] + (c2[0] - c1[0]) * k,
    c1[1] + (c2[1] - c1[1]) * k,
    c1[2] + (c2[2] - c1[2]) * k
  ];
}

// Signed distance to a rounded rectangle centered at (0,0) with half-extents (bx, by) and radius r
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Distance and normalized parameter t (0..1) along a line segment
function segmentMetrics(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  if (len2 <= 0) return { dist: Math.hypot(px - x1, py - y1), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
  return {
    dist: Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy)),
    t
  };
}

/**
 * Generates the PRIME X CYBERCORE™ browser icon:
 * - Sleek dark obsidian rounded-square badge with subtle luminous border
 * - Bold stylized crossed "X" emblem (Electric Cyan blade + Royal Violet/Indigo blade)
 * - Soft luminous core flare at the X intersection (matching the PRIME X brand family)
 */
function createCyberXIconPng(size) {
  const width = size;
  const height = size;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const halfBox = size * 0.43;
  const cornerR = size * 0.19;
  const borderWidth = Math.max(1.0, size * 0.028);

  // Diagonal X geometry inside the rounded badge
  const xSpan = size * 0.235;
  const bladeHalfW = Math.max(1.1, size * 0.056);

  // Brand palette for PRIME X CYBERCORE™
  const bgTop = [14, 19, 40];        // #0e1328
  const bgBottom = [8, 11, 24];      // #080b18
  const borderCol = [56, 189, 248];  // #38bdf8
  const borderCol2 = [129, 140, 248];// #818cf8

  // Blade 1 (top-left to bottom-right): Electric Cyan -> Sky Blue
  const blade1Start = [34, 211, 238]; // #22d3ee
  const blade1End = [59, 130, 246];   // #3b82f6

  // Blade 2 (bottom-left to top-right): Royal Indigo -> Cyber Violet
  const blade2Start = [129, 140, 248]; // #818cf8
  const blade2End = [192, 132, 252];   // #c084fc

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;

    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;

      const sd = sdRoundedBox(dx, dy, halfBox, halfBox, cornerR);
      const outerAlpha = Math.max(0, Math.min(1, 0.75 - sd));
      if (outerAlpha <= 0) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Base dark obsidian gradient with soft ambient indigo/cyan center glow
      const vNorm = (y / Math.max(1, height - 1));
      let rgb = mixColor(bgTop, bgBottom, vNorm);
      const centerDist = Math.hypot(dx, dy) / (size * 0.45);
      if (centerDist < 1) {
        const ambient = Math.pow(1 - centerDist, 2.2) * 0.35;
        rgb = mixColor(rgb, [49, 46, 129], ambient);
      }

      // Subtle luminous rim inside rounded square edge
      const distFromEdge = -sd;
      if (distFromEdge < borderWidth * 1.4) {
        const rimAlpha = Math.max(0, 1 - distFromEdge / (borderWidth * 1.4)) * 0.45;
        const rimMix = mixColor(borderCol, borderCol2, (dx / (halfBox * 2)) + 0.5);
        rgb = mixColor(rgb, rimMix, rimAlpha);
      }

      // Stylized X blades with crisp flat-cut ends (horizontal top/bottom cutoff feel via clipped diagonal)
      const m1 = segmentMetrics(dx, dy, -xSpan, -xSpan, xSpan, xSpan);
      const m2 = segmentMetrics(dx, dy, -xSpan, xSpan, xSpan, -xSpan);

      // Soft neon aura behind the X
      const minD = Math.min(m1.dist, m2.dist);
      if (minD < bladeHalfW * 2.5) {
        const aura = Math.pow(1 - minD / (bladeHalfW * 2.5), 2.0) * 0.3;
        rgb = mixColor(rgb, [56, 189, 248], aura);
      }

      // Blade 1 (back slash)
      const a1 = Math.max(0, Math.min(1, bladeHalfW + 0.65 - m1.dist));
      if (a1 > 0) {
        const b1Color = mixColor(blade1Start, blade1End, m1.t);
        rgb = mixColor(rgb, b1Color, a1);
      }

      // Subtle shadow where Blade 2 crosses over Blade 1
      const crossShadow = Math.max(0, Math.min(1, bladeHalfW * 1.38 + 0.6 - m2.dist));
      if (a1 > 0 && crossShadow > 0) {
        rgb = mixColor(rgb, [6, 10, 24], crossShadow * 0.45);
      }

      // Blade 2 (forward slash)
      const a2 = Math.max(0, Math.min(1, bladeHalfW + 0.65 - m2.dist));
      if (a2 > 0) {
        const b2Color = mixColor(blade2Start, blade2End, m2.t);
        rgb = mixColor(rgb, b2Color, a2);
      }

      // Bright core starburst flare at center intersection of the X
      const coreDist = Math.hypot(dx, dy);
      const flareR = size * 0.13;
      if (coreDist < flareR) {
        const flare = Math.pow(1 - coreDist / flareR, 2.2) * 0.85;
        rgb = mixColor(rgb, [240, 249, 255], flare);
      }

      raw[idx] = clampByte(rgb[0]);
      raw[idx + 1] = clampByte(rgb[1]);
      raw[idx + 2] = clampByte(rgb[2]);
      raw[idx + 3] = clampByte(outerAlpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function createIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let offset = 6 + entries.length * 16;

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

const buildDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(buildDir, { recursive: true });

const png256 = createCyberXIconPng(256);
const png64 = createCyberXIconPng(64);
const png48 = createCyberXIconPng(48);
const png32 = createCyberXIconPng(32);
const png16 = createCyberXIconPng(16);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
const ico = createIcoFromPngs([
  { size: 16, png: png16 },
  { size: 32, png: png32 },
  { size: 48, png: png48 },
  { size: 64, png: png64 },
  { size: 256, png: png256 }
]);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
console.log('Generated PRIME X CYBERCORE icons in build/icon.png and build/icon.ico');
