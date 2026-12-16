// น้องชิบะพิกเซล: วาดจากตารางตัวอักษร แล้วสร้างเป็น GIF เคลื่อนไหวสำหรับการ์ดใน Discord
// มีของประจำแต่ละช่วง (หมวก แว่น ไมค์ ฯลฯ) และอารมณ์ (ปกติ / หลับ / ฉลอง / คิด)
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
  w: 0xffffff, // ขาว
  p: 0xf58fa6, // ลิ้น
  r: 0xf7a8a8, // แก้มแดง
  b: 0xd94f5c, // แดง (ผ้าพันคอ)
  y: 0xf6c445, // ทอง
  g: 0xb8bcc8, // เทา
  v: 0x8b7cf6, // ม่วง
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
  '.occcccccck',
  '..oocccccc',
  '..obbbbbbb',
  '.oOOObcccc',
  '.oOOOOcccc',
  '.oOOOOcccc',
  '.oOccoOccc',
  '..oooo.ooo',
].map((r) => r.slice(0, 10));

const PAD = 4; // เว้นด้านบนไว้ใส่หมวก
const SW = 24; // ความกว้าง sprite
const SH = 18 + PAD; // ความสูง sprite
const BODY = HALF.map((r) => r + [...r].reverse().join(''));

// หาง ม้วนอยู่ด้านขวา ขยับซ้าย-ขวา
const TAIL = [
  ['.oo.', 'oOOo', 'oOco', '.oOo', '..o.'],
  ['..oo', '.oOO', 'oOco', 'oOo.', '.o..'],
];

// ของประจำช่วง: รายการ [x, y, สี]
const span = (x0, x1, y, ch) => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y, ch]);
const ACCESSORIES = {
  none: [],
  party: [...span(9, 10, 4, 'y'), ...span(9, 10, 5, 'v'), ...span(8, 11, 6, 'w'), ...span(7, 12, 7, 'v')],
  cap: [
    ...span(5, 14, 2, 'k'), ...span(3, 16, 3, 'k'), ...span(6, 13, 4, 'k'), ...span(6, 13, 5, 'k'),
    [16, 4, 'y'], [16, 5, 'y'], [16, 6, 'y'], [17, 6, 'y'], [16, 7, 'y'],
  ],
  headband: [...span(1, 18, 8, 'w'), [9, 8, 'b'], [10, 8, 'b'], [19, 8, 'w'], [20, 7, 'w'], [21, 7, 'w'], [20, 9, 'w'], [21, 10, 'w']],
  glasses: [
    ...span(2, 5, 9, 'y'), ...span(2, 5, 12, 'y'), [2, 10, 'y'], [2, 11, 'y'], [5, 10, 'y'], [5, 11, 'y'],
    ...span(14, 17, 9, 'y'), ...span(14, 17, 12, 'y'), [14, 10, 'y'], [14, 11, 'y'], [17, 10, 'y'], [17, 11, 'y'],
    ...span(6, 13, 10, 'y'),
  ],
  mic: [
    ...span(15, 19, 11, 'k'), [15, 12, 'k'], [16, 12, 'w'], [17, 12, 'g'], [18, 12, 'g'], [19, 12, 'k'],
    [15, 13, 'k'], ...span(16, 18, 13, 'g'), [19, 13, 'k'], ...span(15, 19, 14, 'k'),
    [17, 15, 'k'], [17, 16, 'k'], [17, 17, 'k'], [17, 18, 'k'], [16, 17, 'O'], [18, 17, 'O'],
  ],
  question: ['.ww.', 'w..w', '..w.', '.w..', '....', '.w..'].flatMap((r, y) => [...r].map((ch, x) => [19 + x, y, ch]).filter((p) => p[2] !== '.')),
};

// เลือกของให้เข้ากับชื่อช่วง (ถ้าไม่เข้าเงื่อนไขไหน วนตามลำดับช่วง)
export function accessoryFor(title = '', index = 0) {
  const rules = [
    [/เปิดประชุม|เริ่ม|intro/i, 'party'], // ต้องมาก่อน "ปิดประชุม" เพราะ "เปิดประชุม" มีคำนั้นอยู่ข้างใน
    [/ถามตอบ|q&a|คำถาม/i, 'question'],
    [/สรุป|ปิดประชุม|จบ/i, 'cap'],
    [/สไลด์|slide|เช็ค|ตรวจ/i, 'glasses'],
    [/พูด|ซ้อม|นำเสนอ|present/i, 'mic'],
    [/สมาชิก|บทบาท|งาน|ไฟล์|ส่ง/i, 'headband'],
  ];
  for (const [re, acc] of rules) if (re.test(title)) return acc;
  return ['party', 'headband', 'glasses', 'mic', 'question'][index % 5];
}

function sprite({ blink = false, tongue = false, tail = 0, accessory = 'none' }) {
  const grid = [
    ...Array.from({ length: PAD }, () => Array(SW).fill('.')),
    ...BODY.map((r) => [...r, '.', '.', '.', '.']),
  ];
  const put = (x, y, ch) => y >= 0 && y < SH && x >= 0 && x < SW && (grid[y][x] = ch);
  if (blink) {
    for (const x of [3, 4, 15, 16]) {
      put(x, PAD + 6, 'O');
      put(x, PAD + 7, 'k');
    }
  }
  if (tongue) {
    put(9, PAD + 11, 'p');
    put(10, PAD + 11, 'p');
  }
  TAIL[tail].forEach((r, y) => [...r].forEach((ch, x) => ch !== '.' && put(19 + x, PAD + 12 + y, ch)));
  for (const [x, y, ch] of ACCESSORIES[accessory] || []) put(x, y, ch);
  return grid;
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
  pattern(rows, x, y, color) {
    rows.forEach((r, j) => [...r].forEach((ch, i) => ch !== '.' && this.set(x + i, y + j, color)));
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

// สร้างทุกเฟรมด้วยจานสีที่ต่อกันไปเรื่อยๆ แล้วเข้ารหัสเป็น GIF วนไม่สิ้นสุด
function animate({ W, H, N, scale, delay, bg, paint }) {
  const frames = [];
  let palette = [bg];
  for (let f = 0; f < N; f++) {
    const cv = new Canvas(W, H, [...palette]);
    cv.fill(bg);
    paint(cv, f);
    palette = cv.palette;
    frames.push(cv);
  }
  const gif = GIFEncoder();
  const pal = palette.slice(0, 256);
  frames.forEach((cv, i) => gif.writeFrame(cv.scaled(scale), W * scale, H * scale, { palette: i === 0 ? pal : undefined, delay }));
  gif.finish();
  return Buffer.from(gif.bytes());
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const CONFETTI = [0xf6c445, 0xf58fa6, 0x7cc4f5, 0x8be08b, 0xffffff].map(hex);
const Z = ['xxxx', '..x.', '.x..', 'xxxx'];
const SPARK = ['.x.', 'xxx', '.x.'];

function heart(cv, x, y, col) {
  cv.pattern(['x.x.', 'xxxx', '.xx.'], x, y, col);
}

// ---------- ฉาก: ชิบะวิ่งข้ามแบนเนอร์ (การ์ดประกาศช่วง / จบประชุม) ----------
function bannerFrames(accent, accessory, confetti) {
  const W = 120;
  const H = 36;
  const acc = hex(accent);
  const sky = mix(hex(0x14161f), acc, 0.18);
  const sky2 = mix(hex(0x14161f), acc, 0.3);
  const ground = mix(acc, hex(0x000000), 0.35);
  const star = mix(acc, hex(0xffffff), 0.7);
  const stars = Array.from({ length: 14 }, (_, i) => [(i * 37 + 11) % W, 2 + ((i * 13) % 16), i % 3]);
  const conf = Array.from({ length: 26 }, (_, i) => [(i * 29 + 7) % W, (i * 17) % H, CONFETTI[i % 5]]);
  const N = 40;
  return animate({
    W, H, N, scale: 4, delay: 70, bg: sky,
    paint(cv, f) {
      cv.rect(0, 0, W, 6, sky2);
      for (const [x, y, ph] of stars) if ((f + ph * 5) % 12 < 8) cv.set(x, y, star);
      cv.rect(0, H - 5, W, 5, ground);
      cv.rect(0, H - 5, W, 1, acc);
      for (let x = 0; x < W; x += 8) cv.set((x - f * 2 + W * 4) % W, H - 3, acc);
      const t = f / N;
      const x = -SW + t * (W + SW);
      const hop = Math.abs(Math.sin(t * Math.PI * 6)) * 5;
      cv.draw(sprite({ tail: f % 2, tongue: f % 8 < 4, blink: f % 20 === 10, accessory }), x, H - 5 - SH - hop);
      for (let k = 1; k <= 3; k++) {
        const hx = x - k * 9;
        if (hx > 0) heart(cv, hx, H - 24 - ((f + k * 3) % 8), hex(0xf58fa6));
      }
      if (confetti) for (const [cx, cy, col] of conf) cv.rect(cx, (cy + f) % H, 1, 2, col);
    },
  });
}

// ---------- ฉาก: รูปเล็กข้างการ์ด ตามอารมณ์ ----------
function portraitFrames(accent, accessory, mood) {
  const W = 32;
  const H = 30;
  const base = mood === 'sleep' ? mix(hex(0x14161f), hex(accent), 0.12) : mix(hex(0x1e1f26), hex(accent), 0.24);
  const cream = hex(0xfbe9cf);
  const N = 16;
  return animate({
    W, H, N, scale: 4, delay: mood === 'sleep' ? 180 : 110, bg: base,
    paint(cv, f) {
      const ox = 3;
      if (mood === 'sleep') {
        const breathe = f % 8 < 4 ? 0 : 1;
        cv.draw(sprite({ blink: true, tail: 0, accessory }), ox, H - SH - 1 + breathe);
        const zy = 10 - (f % 8);
        cv.pattern(Z, 25, zy, cream);
        if (f % 8 > 3) cv.pattern(Z, 21, zy + 6, mix(cream, base, 0.5));
        return;
      }
      if (mood === 'party') {
        const hop = [0, 2, 4, 5, 4, 2, 0, 0][f % 8];
        for (let i = 0; i < 6; i++) {
          const sx = (i * 11 + f * 3) % W;
          const sy = (i * 7 + f * 2) % (H - 6);
          cv.pattern(SPARK, sx, sy, CONFETTI[(i + f) % 5]);
        }
        cv.draw(sprite({ tail: f % 2, tongue: true, accessory }), ox, H - SH - 1 - hop);
        return;
      }
      const bob = [0, 0, 1, 1, 1, 0, 0, 0][f % 8];
      const acc = mood === 'think' ? 'question' : accessory;
      cv.draw(sprite({ tail: f % 2, tongue: f >= 8, blink: f === 5, accessory: acc }), ox, H - SH - 1 + bob);
    },
  });
}

const cache = new Map();
const memo = (key, fn) => (cache.has(key) ? cache.get(key) : (cache.set(key, fn()), cache.get(key)));

/** แบนเนอร์ชิบะวิ่ง: confetti = ฉากฉลอง */
export const bannerGif = (accent, accessory = 'none', confetti = false) =>
  memo(`banner-${accent}-${accessory}-${confetti}`, () => bannerFrames(accent, accessory, confetti));

/** รูปเล็ก: mood = idle | sleep | party | think */
export const portraitGif = (accent, accessory = 'none', mood = 'idle') =>
  memo(`portrait-${accent}-${accessory}-${mood}`, () => portraitFrames(accent, accessory, mood));
