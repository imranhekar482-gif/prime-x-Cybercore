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
  const width = size;
  const height = size;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const hexR = size * 0.42;
  const borderW = Math.max(1.2, size * 0.032);
  const innerHexR = hexR - borderW * 2.1;

  // Aggressive cyber-blade X coordinates
  const xSpan = size * 0.21;
  const bladeHalf = Math.max(1.0, size * 0.048);

  // Palette: Prime Cyber-Hacker (Obsidian + Matrix Emerald + Electric Cyan + Prime Gold core)
  const bgTop = [30, 27, 75];      // v2.5 Aurora core: indigo night
  const bgBottom = [5, 6, 15];
  const neonCyan = [34, 211, 238];     // #22d3ee
  const neonEmerald = [52, 211, 153];  // #34d399 aurora mint
  const auroraViolet = [167, 139, 250]; // #a78bfa
  const primeGold = [186, 230, 253];   // v2.5: ice-blue tips (#bae6fd)
  const whiteHot = [240, 253, 250];    // #f0fdfa

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;

    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;

      // Rotate coordinates 90 deg for pointy-top hexagon (sdHexagon flat-top -> swap dx,dy)
      const sd = sdHexagon(dy, dx, hexR);
      const outerAlpha = Math.max(0, Math.min(1, 0.85 - sd));
      if (outerAlpha <= 0) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      const vNorm = y / Math.max(1, height - 1);
      let rgb = mixColor(bgTop, bgBottom, vNorm);

      // Subtle hacker scanline texture inside the dark carbon core
      if (false) {
        rgb = mixColor(rgb, [16, 36, 48], 0.28);
      }

      // Inner ambient cyber radial glow
      const cDist = Math.hypot(dx, dy) / (size * 0.45);
      if (cDist < 1) {
        const glow = Math.pow(1 - cDist, 2.0) * 0.34;
        rgb = mixColor(rgb, [6, 78, 92], glow);
      }

      // Outer luminous hexagonal neon frame (Cyan -> Matrix Emerald gradient)
      const edgeDist = -sd;
      if (edgeDist < borderW) {
        const tRim = Math.max(0, Math.min(1, ((dx + dy) / (hexR * 2.4)) + 0.5));
        const rimCol = tRim < 0.5
          ? mixColor(auroraViolet, neonCyan, tRim * 2)
          : mixColor(neonCyan, neonEmerald, (tRim - 0.5) * 2);
        const rimIntensity = 0.72 + 0.28 * Math.sin((edgeDist / borderW) * Math.PI);
        rgb = mixColor(rgb, rimCol, rimIntensity);
      } else if (edgeDist < borderW * 2.2) {
        const innerGlow = Math.pow(1 - (edgeDist - borderW) / (borderW * 1.2), 1.6) * 0.35;
        rgb = mixColor(rgb, neonCyan, innerGlow);
      }

      // Thin secondary inner HUD circuit hex ring
      const sdInner = Math.abs(sdHexagon(dy, dx, innerHexR));
      const hudLineW = Math.max(0.65, size * 0.008);
      if (sdInner < hudLineW) {
        // Break HUD ring into tactical segments (skip near cardinal axes)
        const angle = Math.atan2(dy, dx);
        const segWave = Math.abs(Math.sin(angle * 3));
        if (segWave > 0.22) {
          rgb = mixColor(rgb, neonEmerald, 0.45 * (1 - sdInner / hudLineW));
        }
      }

      // v2.5 tilted orbital ring (Aurora Core signature)
      {
        const ang = -28 * Math.PI / 180;
        const rx = dx * Math.cos(ang) + dy * Math.sin(ang);
        const ry = -dx * Math.sin(ang) + dy * Math.cos(ang);
        const e = Math.hypot(rx / (size * 0.36), ry / (size * 0.13));
        const ew = Math.max(0.018, 1.1 / size);
        if (Math.abs(e - 1) < ew * 2.2 && size >= 32) {
          const k = 1 - Math.abs(e - 1) / (ew * 2.2);
          rgb = mixColor(rgb, mixColor(auroraViolet, neonCyan, (rx / (size * 0.36) + 1) / 2), 0.7 * k);
        }
      }

      // Precision cyber-HUD reticle ring behind the X
      const ringDist = Math.abs(Math.hypot(dx, dy) - size * 0.26);
      if (ringDist < Math.max(0.7, size * 0.009) && (Math.abs(dx) > size * 0.07 && Math.abs(dy) > size * 0.07)) {
        rgb = mixColor(rgb, neonCyan, 0.42);
      }

      // Sharp chiseled cyber-blade X (tapers slightly toward razor tips)
      const m1 = segmentMetrics(dx, dy, -xSpan, -xSpan, xSpan, xSpan);
      const m2 = segmentMetrics(dx, dy, -xSpan, xSpan, xSpan, -xSpan);

      const taper1 = 1 - Math.pow(Math.abs(m1.t - 0.5) * 2, 3) * 0.42;
      const taper2 = 1 - Math.pow(Math.abs(m2.t - 0.5) * 2, 3) * 0.42;
      const w1 = bladeHalf * taper1;
      const w2 = bladeHalf * taper2;

      // Neon aura behind the X
      const minD = Math.min(m1.dist, m2.dist);
      if (minD < bladeHalf * 2.6) {
        const aura = Math.pow(1 - minD / (bladeHalf * 2.6), 2.1) * 0.42;
        rgb = mixColor(rgb, neonCyan, aura);
      }

      // Slash 1 (top-left to bottom-right): Matrix Emerald -> Electric Cyan
      const a1 = Math.max(0, Math.min(1, w1 + 0.65 - m1.dist));
      if (a1 > 0) {
        const col1 = mixColor(neonEmerald, neonCyan, m1.t);
        const ridge1 = Math.max(0, 1 - m1.dist / Math.max(0.5, w1)) * 0.35;
        rgb = mixColor(rgb, mixColor(col1, whiteHot, ridge1), a1);
      }

      // Dark cyber slash shadow where Slash 2 crosses Slash 1
      const crossCut = Math.max(0, Math.min(1, w2 * 1.45 + 0.6 - m2.dist));
      if (a1 > 0 && crossCut > 0) {
        rgb = mixColor(rgb, [2, 6, 14], crossCut * 0.72);
      }

      // Slash 2 (bottom-left to top-right): Electric Cyan -> Prime Gold-White tip
      const a2 = Math.max(0, Math.min(1, w2 + 0.65 - m2.dist));
      if (a2 > 0) {
        const col2 = m2.t < 0.5
          ? mixColor(neonCyan, whiteHot, m2.t * 1.4)
          : mixColor(whiteHot, primeGold, (m2.t - 0.5) * 1.5);
        rgb = mixColor(rgb, col2, a2);
      }

      // Central Prime Diamond Core Flare
      const coreDiamond = (Math.abs(dx) + Math.abs(dy)) / (size * 0.085);
      if (coreDiamond < 1) {
        rgb = mixColor(rgb, whiteHot, Math.pow(1 - coreDiamond, 1.5) * 0.92);
      }

      // 4 micro circuit nodes at X outer corners
      const nodeR = Math.max(0.8, size * 0.017);
      const nodeOff = xSpan * 1.14;
      for (const [nx, ny] of [[-nodeOff, -nodeOff], [nodeOff, -nodeOff], [-nodeOff, nodeOff], [nodeOff, nodeOff]]) {
        const nd = Math.hypot(dx - nx, dy - ny);
        if (nd < nodeR) {
          rgb = mixColor(rgb, nx * ny > 0 ? neonEmerald : primeGold, 1 - nd / nodeR);
        }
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
