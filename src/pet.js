// น้องชิบะพิกเซล: วาดจากตารางตัวอักษร แล้วสร้างเป็น GIF เคลื่อนไหวสำหรับการ์ดใน Discord
import gifenc from 'gifenc';

const { GIFEncoder } = gifenc;

// ---------- จานสี ----------
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const BASE = {
  '.': null, // โปร่งใส (ใช้สีพื้นหลัง)
  o: 0x4a2c1d, // เส้นขอบ
  O: 0xe8913f, // ขนส้ม
  d: 0xc9702a, // เงาส้ม
  c: 0xfbe9cf, // ขนครีม
  k: 0x1d1a1a, // ตา จมูก
  w: 0xffffff, // ประกายตา
  p: 0xf58fa6, // ลิ้น
  r: 0xf7a8a8, // แก้มแดง
  b: 0xd94f5c, // ผ้าพันคอ
};

// ---------- ชิบะหน้าตรง (ครึ่งซ้าย 10 ช่อง แล้วสะท้อนเป็นอีกครึ่ง) ----------
const HALF = [
  '..oo......',
  '.oOdo.....',
  '.oOcdo....',
  '.oOccOoooo',
  'oOOOOOOOOO',
  'oOOOOOOOOO',
  'oOOkkOOOOc',
  'oOOkwOOccc',
  'oOrcOOcccc',
  'oOcccccccc',
  '.occccccck',
  '..oocccccc',
  '..obbbbbbb',
  '.oOOObcccc',
  '.oOOOOcccc',
  '.oOOOOcccc',
  '.oOccoOccc',
  '..oooo.ooo',
].map((r) => r.slice(0, 10));

function mirror(rows) {
  return rows.map((r) => r + [...r].reverse().join(''));
}
const BODY = mirror(HALF);

// หาง ม้วนอยู่ด้านขวา ขยับซ้าย-ขวา
const TAIL = [
  ['.oo.', 'oOOo', 'oOco', '.oOo', '..o.'],
  ['..oo', '.oOO', 'oOco', 'oOo.', '.o..'],
];

function sprite({ blink = false, tongue = false, tail = 0 }) {
  const rows = BODY.map((r) => [...r]);
  if (blink) {
    for (const y of [6, 7]) for (const x of [3, 4, 15, 16]) rows[y][x] = 'O';
    for (const x of [3, 4, 15, 16]) rows[7][x] = 'k';
  }
  if (tongue) {
    rows[11][9] = 'p';
    rows[11][10] = 'p';
  }
  const grid = rows.map((r) => [...r, '.', '.', '.', '.']);
  TAIL[tail].forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && (grid[12 + y][20 + x - 1] = ch)));
  return grid; // 24 x 18
}

// ---------- ตัวช่วยวาด ----------
class Canvas {
  constructor(w, h, palette) {
    this.w = w;
    this.h = h;
    this.palette = palette;
    this.px = new Uint8Array(w * h);
    this.index = new Map(palette.map((c, i) => [c.join(','), i]));
  }
  idx(color) {
    const key = color.join(',');
    if (!this.index.has(key)) {
      this.palette.push(color);
      this.index.set(key, this.palette.length - 1);
    }
    return this.index.get(key);
  }
  fill(color) {
    this.px.fill(this.idx(color));
  }
  set(x, y, color) {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = this.idx(color);
  }
  rect(x, y, w, h, color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }
  draw(grid, ox, oy) {
    grid.forEach((row, y) => row.forEach((ch, x) => BASE[ch] != null && this.set(ox + x, oy + y, hex(BASE[ch]))));
  }
  scaled(s) {
    const out = new Uint8Array(this.w * s * this.h * s);
    for (let y = 0; y < this.h * s; y++)
      for (let x = 0; x < this.w * s; x++) out[y * this.w * s + x] = this.px[((y / s) | 0) * this.w + ((x / s) | 0)];
    return out;
  }
}

function encode(frames, w, h, scale, delay, palette) {
  const gif = GIFEncoder();
  const pal = palette.slice(0, 256);
  frames.forEach((f, i) => gif.writeFrame(f, w * scale, h * scale, { palette: i === 0 ? pal : undefined, delay }));
  gif.finish();
  return Buffer.from(gif.bytes());
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// ---------- ฉาก: ชิบะกระโดดข้ามแบนเนอร์ (การ์ดประกาศช่วง) ----------
function bannerFrames(accent, { confetti = false } = {}) {
  const W = 120;
  const H = 34;
  const acc = hex(accent);
  const sky = mix(hex(0x14161f), acc, 0.18);
  const sky2 = mix(hex(0x14161f), acc, 0.3);
  const ground = mix(acc, hex(0x000000), 0.35);
  const groundTop = acc;
  const star = mix(acc, hex(0xffffff), 0.7);
  const N = 40;
  const frames = [];
  let palette;
  const stars = Array.from({ length: 14 }, (_, i) => [(i * 37 + 11) % W, 2 + ((i * 13) % 16), i % 3]);
  const conf = Array.from({ length: 22 }, (_, i) => [(i * 29 + 7) % W, (i * 17) % H, [0xf6c445, 0xf58fa6, 0x7cc4f5, 0x8be08b, 0xffffff][i % 5]]);

  for (let f = 0; f < N; f++) {
    const cv = new Canvas(W, H, palette ? [...palette] : [sky]);
    cv.fill(sky);
    // แถบไล่สีท้องฟ้า
    cv.rect(0, 0, W, 6, sky2);
    // ดาวกะพริบ
    for (const [x, y, ph] of stars) if ((f + ph * 5) % 12 < 8) cv.set(x, y, star);
    // พื้น เลื่อนเป็นลาย
    cv.rect(0, H - 5, W, 5, ground);
    cv.rect(0, H - 5, W, 1, groundTop);
    for (let x = 0; x < W; x += 8) cv.set((x - f * 2 + W * 4) % W, H - 3, groundTop);
    // ชิบะวิ่งจากซ้ายไปขวา กระโดดเป็นจังหวะ
    const t = f / N;
    const x = -24 + t * (W + 24);
    const hop = Math.abs(Math.sin(t * Math.PI * 6)) * 5;
    const grid = sprite({ tail: f % 2, tongue: f % 8 < 4, blink: f % 20 === 10 });
    cv.draw(grid, x, H - 5 - 18 - hop);
    // หัวใจลอยตามหลัง
    for (let k = 1; k <= 3; k++) {
      const hx = x - k * 9;
      const hy = H - 26 - ((f + k * 3) % 8);
      if (hx > 0) heart(cv, hx, hy, hex(0xf58fa6));
    }
    if (confetti) for (const [cx, cy, col] of conf) cv.rect(cx, (cy + f) % H, 1, 2, hex(col));
    palette = cv.palette;
    frames.push(cv);
  }
  const scale = 4;
  return encode(frames.map((c) => c.scaled(scale)), W, H, scale, 70, palette);
}

function heart(cv, x, y, col) {
  for (const [dx, dy] of [[0, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2], [1, 3]]) cv.set(x + dx, y + dy, col);
}

// ---------- ฉาก: ชิบะนั่งส่ายหาง (รูปเล็กข้างบอร์ด) ----------
function idleFrames(accent) {
  const W = 30;
  const H = 26;
  const bg = mix(hex(0x1e1f26), hex(accent), 0.22);
  const N = 16;
  const frames = [];
  let palette;
  for (let f = 0; f < N; f++) {
    const cv = new Canvas(W, H, palette ? [...palette] : [bg]);
    cv.fill(bg);
    const bob = [0, 0, 1, 1, 1, 0, 0, 0][f % 8];
    cv.draw(sprite({ tail: f % 2, tongue: f >= 8, blink: f === 5 }), 3, 4 + bob);
    // ZZ / โน้ตเพลงเล็กๆ ลอย
    if (f % 8 < 6) cv.set(26, 6 - (f % 8) / 2, hex(0xfbe9cf));
    palette = cv.palette;
    frames.push(cv);
  }
  const scale = 4;
  return encode(frames.map((c) => c.scaled(scale)), W, H, scale, 110, palette);
}

const cache = new Map();
const memo = (key, fn) => (cache.has(key) ? cache.get(key) : (cache.set(key, fn()), cache.get(key)));

export const bannerGif = (accent) => memo(`banner-${accent}`, () => bannerFrames(accent));
export const partyGif = (accent) => memo(`party-${accent}`, () => bannerFrames(accent, { confetti: true }));
export const idleGif = (accent) => memo(`idle-${accent}`, () => idleFrames(accent));
