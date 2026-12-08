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
  return [
    c1[0] + (c2[0] - c1[0]) * t,
    c1[1] + (c2[1] - c1[1]) * t,
    c1[2] + (c2[2] - c1[2]) * t
  ];
}

/**
 * Generates a Chrome-inspired glossy multi-segment browser orb icon:
 * - Outer 3-segment ring (Electric Cyan, Royal Indigo/Blue, Cyber Emerald)
 * - Clean dark metallic inner separator ring
 * - Glossy sapphire-cyan core orb with a crisp stylized "X" emblem in the center
 */
function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  if (len2 <= 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function createChromeStylePng(size) {
  const width = size;
  const height = size;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const outerR = size * 0.46;
  const innerRingR = size * 0.235;
  const coreR = size * 0.195;
  const sepWidth = Math.max(1.2, size * 0.022);
  const xSpan = coreR * 0.56;
  const xHalfWidth = Math.max(0.85, coreR * 0.185);

  // Segment palette: Chrome-style 3-arc layout in Prime-X-Cybercore palette
  const segCyan = [34, 211, 238];      // #22d3ee
  const segCyanDark = [8, 145, 178];   // #0891b2
  const segIndigo = [99, 102, 241];    // #6366f1
  const segIndigoDark = [67, 56, 202]; // #4338ca
  const segEmerald = [16, 185, 129];   // #10b981
  const segEmeraldDark = [5, 150, 105];// #059669

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;

    for (let x = 0; x < width; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      // Anti-aliased outer edge alpha
      const outerAlpha = Math.max(0, Math.min(1, outerR + 0.8 - dist));
      if (outerAlpha <= 0) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      let rgb = [10, 16, 31];

      if (dist <= coreR) {
        // Glossy center orb with dark metallic backing + stylized "X" logo
        const nx = dx / coreR;
        const ny = dy / coreR;
        const specDist = Math.hypot(nx + 0.36, ny + 0.36);
        const shade = Math.max(0, 1 - Math.hypot(nx, ny) * 0.5);
        rgb = mixColor([11, 42, 92], [29, 134, 219], shade);
        if (specDist < 0.55) {
          const glow = Math.pow(1 - specDist / 0.55, 2.0) * 0.42;
          rgb = mixColor(rgb, [186, 230, 253], glow);
        }

        // Stylized X strokes: primary bright slash + electric cyan secondary slash
        const dSlash1 = distToSegment(dx, dy, -xSpan, -xSpan, xSpan, xSpan);
        const dSlash2 = distToSegment(dx, dy, -xSpan, xSpan, xSpan, -xSpan);
        const dMin = Math.min(dSlash1, dSlash2);

        // Subtle dark outline halo around the X for high contrast
        const haloAlpha = Math.max(0, Math.min(1, xHalfWidth * 1.45 + 0.8 - dMin));
        if (haloAlpha > 0) {
          rgb = mixColor(rgb, [6, 15, 36], haloAlpha * 0.65);
        }

        const slash1Alpha = Math.max(0, Math.min(1, xHalfWidth + 0.65 - dSlash1));
        const slash2Alpha = Math.max(0, Math.min(1, xHalfWidth + 0.65 - dSlash2));
        if (slash2Alpha > 0) {
          const cyanAccent = mixColor([56, 189, 248], [224, 242, 254], 0.55);
          rgb = mixColor(rgb, cyanAccent, slash2Alpha);
        }
        if (slash1Alpha > 0) {
          rgb = mixColor(rgb, [248, 250, 252], slash1Alpha);
        }
      } else if (dist < innerRingR) {
        // Dark metallic separator ring around core
        rgb = [13, 19, 34];
      } else {
        // 3 Chrome-style tangential swept segments
        // Tangent offset creates Chrome's signature angled cuts between segments
        const angle = Math.atan2(dy, dx); // -PI..PI
        // Shift angle so top-left/right/bottom resemble Chrome's 3-way split
        const deg = ((angle * 180) / Math.PI + 360) % 360;

        // Tangent cut line check for clean Chrome-like angled seams
        const s1 = (dx * Math.cos(-Math.PI / 6) + dy * Math.sin(-Math.PI / 6));
        const s2 = (dx * Math.cos(Math.PI / 2) + dy * Math.sin(Math.PI / 2));
        const s3 = (dx * Math.cos((7 * Math.PI) / 6) + dy * Math.sin((7 * Math.PI) / 6));

        const radialT = (dist - innerRingR) / (outerR - innerRingR);
        // Subtle 3D shading across the ring
        const highlight = Math.max(0, 1 - radialT * 0.45) * 0.28 + (dy < 0 ? 0.1 : 0);

        if (deg >= 210 && deg < 330) {
          rgb = mixColor(segCyanDark, segCyan, 0.55 + highlight);
        } else if (deg >= 330 || deg < 90) {
          rgb = mixColor(segIndigoDark, segIndigo, 0.55 + highlight);
        } else {
          rgb = mixColor(segEmeraldDark, segEmerald, 0.55 + highlight);
        }

        // Crisp angled separator lines radiating tangentially from inner circle
        const seamDist1 = Math.abs(dx * Math.sin(Math.PI / 6) - dy * Math.cos(Math.PI / 6));
        const seamDist2 = Math.abs(dx * Math.sin((5 * Math.PI) / 6) - dy * Math.cos((5 * Math.PI) / 6));
        const seamDist3 = Math.abs(dx);
        const onSeam1 = dy < 0 && dx < 0 && seamDist1 < sepWidth && s1 < 0;
        const onSeam2 = dy < 0 && dx > 0 && seamDist2 < sepWidth && s3 < 0;
        const onSeam3 = dy > 0 && seamDist3 < sepWidth && s2 > 0;
        if (onSeam1 || onSeam2 || onSeam3) {
          rgb = mixColor(rgb, [10, 16, 31], 0.45);
        }

        // Subtle outer rim highlight
        if (outerR - dist < size * 0.025) {
          rgb = mixColor(rgb, [255, 255, 255], 0.16);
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

const png256 = createChromeStylePng(256);
const png64 = createChromeStylePng(64);
const png48 = createChromeStylePng(48);
const png32 = createChromeStylePng(32);
const png16 = createChromeStylePng(16);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
const ico = createIcoFromPngs([
  { size: 16, png: png16 },
  { size: 32, png: png32 },
  { size: 48, png: png48 },
  { size: 64, png: png64 },
  { size: 256, png: png256 }
]);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
console.log('Generated Chrome-style browser icons in build/icon.png and build/icon.ico');
