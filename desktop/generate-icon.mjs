import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.join(__dirname, 'assets');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

// Precompute CRC-32 table for PNG chunks.
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function blendPixel(buf, idx, r, g, b, a) {
  if (a <= 0) return;
  const alpha = Math.min(1, a);
  const inv = 1 - alpha;
  const dstA = buf[idx + 3] / 255;
  const outA = alpha + dstA * inv;
  if (outA <= 0) return;
  buf[idx] = Math.round((r * alpha + buf[idx] * dstA * inv) / outA);
  buf[idx + 1] = Math.round((g * alpha + buf[idx + 1] * dstA * inv) / outA);
  buf[idx + 2] = Math.round((b * alpha + buf[idx + 2] * dstA * inv) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, radius) {
  const dx = Math.abs(px - cx) - halfW + radius;
  const dy = Math.abs(py - cy) - halfH + radius;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - radius;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const lenSq = bax * bax + bay * bay;
  const h = lenSq > 0 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / lenSq)) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Renders the 256x256 vector artwork into an RGBA buffer at `size x size`
 * using 4x4 supersampling so even 16x16 icons stay crisp.
 */
function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const sub = 4;
  const invSamples = 1 / (sub * sub);
  const scale = 256 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < sub; sy++) {
        for (let sx = 0; sx < sub; sx++) {
          const px = (x + (sx + 0.5) / sub) * scale;
          const py = (y + (sy + 0.5) / sub) * scale;
          const sample = Buffer.alloc(4);

          // 1. Rounded dark square background (#101317) + border (#2a313a)
          const bgDist = sdRoundedBox(px, py, 128, 128, 120, 120, 48);
          if (bgDist <= 0) {
            blendPixel(sample, 0, 0x10, 0x13, 0x17, 1);
            if (bgDist >= -6) {
              blendPixel(sample, 0, 0x2a, 0x31, 0x3a, 1);
            }
          }

          // 2. Subtle inner maze wall accents (#2a313a)
          if (bgDist <= -3) {
            const wallD = Math.min(
              sdSegment(px, py, 52, 56, 112, 56),
              sdSegment(px, py, 52, 56, 52, 116),
              sdSegment(px, py, 140, 200, 204, 200),
              sdSegment(px, py, 204, 148, 204, 200)
            );
            if (wallD <= 5) {
              blendPixel(sample, 0, 0x2a, 0x31, 0x3a, 1);
            }
          }

          // 3. Blue player dot + soft radial glow (bottom-left)
          const pDist = Math.hypot(px - 76, py - 176);
          if (pDist < 46) {
            const glowA = 0.55 * (1 - pDist / 46);
            blendPixel(sample, 0, 0x5a, 0xa9, 0xff, glowA);
          }
          if (pDist <= 26) {
            blendPixel(sample, 0, 0x5a, 0xa9, 0xff, 1);
          }
          if (pDist <= 10) {
            blendPixel(sample, 0, 0xea, 0xfc, 0xff, 1);
          }

          // 4. Red one-eyed bot (top-right)
          if (sdSegment(px, py, 162, 74, 174, 46) <= 3.5 || Math.hypot(px - 176, py - 42) <= 8) {
            blendPixel(sample, 0, 0x98, 0xa2, 0xad, 1);
          }
          if (
            sdRoundedBox(px, py, 141, 164, 13, 6, 4) <= 0 ||
            sdRoundedBox(px, py, 183, 164, 13, 6, 4) <= 0
          ) {
            blendPixel(sample, 0, 0x2a, 0x31, 0x3a, 1);
          }
          if (sdRoundedBox(px, py, 162, 116, 46, 42, 26) <= 0) {
            blendPixel(sample, 0, 0xef, 0x5b, 0x6b, 1);
          }
          if (Math.hypot(px - 162, py - 112) <= 23) {
            blendPixel(sample, 0, 0xf6, 0xf7, 0xf9, 1);
          }
          if (Math.hypot(px - 155, py - 116) <= 11) {
            blendPixel(sample, 0, 0x14, 0x18, 0x1d, 1);
          }

          const a = sample[3] / 255;
          accR += sample[0] * a;
          accG += sample[1] * a;
          accB += sample[2] * a;
          accA += a;
        }
      }

      const outIdx = (y * size + x) * 4;
      const finalA = accA * invSamples;
      if (finalA > 0) {
        rgba[outIdx] = Math.round(accR * invSamples / finalA);
        rgba[outIdx + 1] = Math.round(accG * invSamples / finalA);
        rgba[outIdx + 2] = Math.round(accB * invSamples / finalA);
        rgba[outIdx + 3] = Math.round(finalA * 255);
      }
    }
  }

  return rgba;
}

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirSize = entries.length * 16;
  let offset = 6 + dirSize;
  const dir = Buffer.alloc(dirSize);

  entries.forEach((entry, i) => {
    const base = i * 16;
    dir[base] = entry.size >= 256 ? 0 : entry.size;
    dir[base + 1] = entry.size >= 256 ? 0 : entry.size;
    dir[base + 2] = 0; // palette colors
    dir[base + 3] = 0; // reserved
    dir.writeUInt16LE(1, base + 4); // color planes
    dir.writeUInt16LE(32, base + 6); // bits per pixel
    dir.writeUInt32LE(entry.png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += entry.png.length;
  });

  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

fs.mkdirSync(ASSETS_DIR, { recursive: true });
const pngEntries = SIZES.map((size) => ({
  size,
  png: encodePng(size, size, renderIcon(size))
}));

const largest = pngEntries[pngEntries.length - 1];
fs.writeFileSync(path.join(ASSETS_DIR, 'icon.png'), largest.png);
fs.writeFileSync(path.join(ASSETS_DIR, 'icon.ico'), buildIco(pngEntries));
console.log(`Generated icon.png (256x256) and icon.ico (${SIZES.join(', ')})`);
