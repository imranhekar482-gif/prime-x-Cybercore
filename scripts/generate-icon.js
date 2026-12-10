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

// Signed distance to a regular pointy-top hexagon centered at (0,0) with circumradius r
function sdHexagon(px, py, r) {
  const kx = -0.866025404;
  const ky = 0.5;
  const kz = 0.577350269;
  let ax = Math.abs(px);
  let ay = Math.abs(py);
  const dot = 2 * Math.min(kx * ax + ky * ay, 0);
  ax -= dot * kx;
  ay -= dot * ky;
  ax -= Math.max(-kz * r, Math.min(kz * r, ax));
  ay -= r;
  return Math.hypot(ax, ay) * Math.sign(ay);
}

// Distance and normalized t (0..1) along a segment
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
 * Generates the PRIME X CYBERCORE™ brand icon:
 * - Chamfered Hexagonal Cyber-Stealth Armor Shield (zero Chrome circle)
 * - Dark carbon-obsidian interior with subtle cyber-matrix scanlines & HUD ring
 * - Glowing Neon Cyan + Matrix Emerald + Prime Gold cyber-blade "X" emblem
 */
function createPrimeCyberIconPng(size) {
  // v2.5 "Aurora Core" — squircle app tile, aurora gradient, white light-beam X, glowing core
  const width = size;
  const height = size;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  const c = (size - 1) / 2;
  const half = size * 0.46;
  const violet = [139, 92, 246];
  const cyan = [34, 211, 238];
  const mint = [52, 211, 153];
  const deep = [15, 23, 42];
  const white = [255, 255, 255];
  const ss = 3; // supersampling for crisp edges

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      let accR = 0, accG = 0, accB = 0, accA = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss - 0.5 - c;
          const py = y + (sy + 0.5) / ss - 0.5 - c;
          // Superellipse (squircle), n = 5
          const n = 5;
          const q = Math.pow(Math.abs(px) / half, n) + Math.pow(Math.abs(py) / half, n);
          if (q > 1) continue;
          // Diagonal aurora gradient
          const t = Math.max(0, Math.min(1, (px + py) / (half * 2) + 0.5));
          let rgb = t < 0.5 ? mixColor(violet, cyan, t * 2) : mixColor(cyan, mint, (t - 0.5) * 2);
          // Deep vignette toward bottom-right for depth
          rgb = mixColor(rgb, deep, Math.max(0, (py / half)) * 0.35);
          // Glass highlight top
          if (py < -half * 0.2) rgb = mixColor(rgb, white, Math.min(0.18, (-py / half - 0.2) * 0.25));
          // Light-beam X
          const span = half * 0.5;
          const bw = half * 0.11;
          const m1 = segmentMetrics(px, py, -span, -span, span, span);
          const m2 = segmentMetrics(px, py, -span, span, span, -span);
          const d = Math.min(m1.dist, m2.dist);
          const glow = Math.max(0, 1 - d / (bw * 3));
          rgb = mixColor(rgb, white, glow * glow * 0.35);
          if (d < bw) rgb = mixColor(rgb, white, Math.min(1, (bw - d) / 1.2 + 0.6));
          // Core
          const cd = Math.hypot(px, py);
          if (cd < bw * 1.5) rgb = mixColor(rgb, cyan, 1 - cd / (bw * 1.5));
          // Edge rim
          if (q > 0.93) rgb = mixColor(rgb, white, (q - 0.93) * 2.2);
          accR += rgb[0]; accG += rgb[1]; accB += rgb[2]; accA += 1;
        }
      }
      const idx = rowStart + 1 + x * 4;
      const n2 = ss * ss;
      if (accA === 0) { raw[idx] = raw[idx + 1] = raw[idx + 2] = raw[idx + 3] = 0; continue; }
      raw[idx] = clampByte(accR / accA);
      raw[idx + 1] = clampByte(accG / accA);
      raw[idx + 2] = clampByte(accB / accA);
      raw[idx + 3] = clampByte((accA / n2) * 255);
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

const png256 = createPrimeCyberIconPng(256);
const png64 = createPrimeCyberIconPng(64);
const png48 = createPrimeCyberIconPng(48);
const png32 = createPrimeCyberIconPng(32);
const png16 = createPrimeCyberIconPng(16);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
const ico = createIcoFromPngs([
  { size: 16, png: png16 },
  { size: 32, png: png32 },
  { size: 48, png: png48 },
  { size: 64, png: png64 },
  { size: 256, png: png256 }
]);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
console.log('Generated PRIME X CYBERCORE v2.5 Aurora Core icons in build/icon.png and build/icon.ico');
