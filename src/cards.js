// หน้าตาข้อความของบอท ใช้ Discord Components V2 (container + text + separator)
import {
  AttachmentBuilder,
  ContainerBuilder,
  FileBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import { accessoryFor, bannerGif, portraitGif } from './pet.js';

export const BRAND = '縁 En';
export const V2 = MessageFlags.IsComponentsV2;

// สีแถบด้านข้าง ไล่ไปตามช่วงของประชุม (ม่วง → ฟ้า → เขียว → ส้ม)
const PALETTE = [0x8b7cf6, 0x6d8cf5, 0x4fa3e8, 0x3bb5c9, 0x3cbf98, 0x7cc46a, 0xe0a84a, 0xe57f6a];
const colorOf = (i) => PALETTE[i % PALETTE.length];
const GOLD = 0xe8b04b;

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const TZ = 'Asia/Bangkok';
const hhmm = (ms) => new Date(ms).toLocaleTimeString('th-TH', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

function progress(m) {
  return m.segments.map((_, i) => (i <= m.index ? '▰' : '▱')).join('');
}

function agendaLines(m) {
  return m.segments
    .map((s, i) => {
      if (i === m.index) return `**▸ ${i + 1}. ${s.title}**`;
      if (i < m.index || s.endedAt) return `-# ✓ ${i + 1}. ${s.title}`;
      return `-# ${i + 1}. ${s.title}`;
    })
    .join('\n');
}

const text = (c, s) => c.addTextDisplayComponents(new TextDisplayBuilder().setContent(s));
const line = (c, big = false) =>
  c.addSeparatorComponents((sep) => sep.setDivider(true).setSpacing(big ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small));
const gap = (c) => c.addSeparatorComponents((sep) => sep.setDivider(false).setSpacing(SeparatorSpacingSize.Small));

// รูปน้องชิบะ: แนบเป็นไฟล์ แล้วอ้างถึงด้วย attachment://ชื่อไฟล์
const gifFile = (buf, name) => new AttachmentBuilder(buf, { name });
const banner = (c, name) =>
  c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${name}`)));

// ---------- ประกาศช่วงใหม่ ----------
export function segmentCard(m) {
  const s = m.segments[m.index];
  const next = m.segments[m.index + 1];
  const color = colorOf(m.index);
  const c = new ContainerBuilder().setAccentColor(color);
  banner(c, 'shiba.gif');
  text(c, `-# ${BRAND}  ·  ช่วงที่ ${m.index + 1} จาก ${m.segments.length}\n## ▶  ${s.title}`);
  if (s.goal) text(c, `> ${s.goal.replace(/\n/g, '\n> ')}`);
  if (s.checklist.length) {
    line(c);
    text(c, `**สิ่งที่ต้องทำในช่วงนี้**\n${s.checklist.map((x) => `◇  ${x.text}`).join('\n')}`);
  }
  line(c);
  text(c, `\`${progress(m)}\`\n${next ? `-# ถัดไป → ${next.title}` : '-# ช่วงสุดท้ายแล้ว 🎉'}`);
  const gif = bannerGif(color, accessoryFor(s.title, m.index));
  return { components: [c], flags: V2, files: [gifFile(gif, 'shiba.gif')] };
}

// ---------- บอร์ดปักหมุด ----------
export function boardCard(m) {
  const color = colorOf(m.index);
  const c = new ContainerBuilder().setAccentColor(color);
  const cur = m.segments[m.index];
  c.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`-# ${BRAND}  ·  บอร์ดประชุม  ·  📌\n## ${m.title}`),
        new TextDisplayBuilder().setContent(`**ตอนนี้**  ▸  ${cur.title}   \`${m.index + 1}/${m.segments.length}\`\n\`${progress(m)}\``),
      )
      .setThumbnailAccessory(new ThumbnailBuilder().setURL('attachment://shiba-idle.gif')),
  );

  line(c, true);
  const members = Object.values(m.members);
  const verified = members.filter((x) => x.verified).length;
  let mem = `### 👥  สมาชิก\n-# ${members.length} คน  ·  ตรวจชื่อแล้ว ${verified}/${members.length}`;
  if (!members.length) mem += '\n\n*ยังไม่มีใครลง*\n-# พิมพ์ /member แล้วตามด้วย /task';
  for (const x of members) {
    const mid = x.tasks.filter((t) => t.part === 'mid').map((t) => t.text);
    const fin = x.tasks.filter((t) => t.part === 'final').map((t) => t.text);
    const name = x.name || x.discordName || 'ไม่ระบุชื่อ';
    mem += `\n\n${x.verified ? '✅' : '◽'}  **${name}**${x.studentId ? `  \`${x.studentId}\`` : '  *· ยังไม่ใส่เลขทะเบียน*'}`;
    mem += `\n-# กลางภาค  ·  ${mid.length ? mid.join(' / ') : '—'}`;
    mem += `\n-# ปลายภาค  ·  ${fin.length ? fin.join(' / ') : '—'}`;
  }
  text(c, clip(mem, 1700));

  line(c);
  const total = m.speakers.reduce((a, s) => a + s.minutes, 0);
  let sp = `### 🎤  ลำดับคนพูด\n-# ${m.speakers.length} คน  ·  รวม ${total} นาที`;
  if (!m.speakers.length) sp += '\n\n*ยังไม่มี* — พิมพ์ /speaker';
  else sp += '\n\n' + m.speakers.map((s, i) => `\`${i + 1}\`  ${s.name}  ·  *${s.minutes} นาที*`).join('\n');
  text(c, clip(sp, 600));

  line(c);
  let dec = '### ✅  มติที่ประชุม';
  dec += m.decisions.length ? '\n' + m.decisions.map((d) => `▸  ${d.text}`).join('\n') : '\n*ยังไม่มี*';
  text(c, clip(dec, 700));

  line(c);
  text(c, `### 🗓️  วาระ\n${agendaLines(m)}`);

  gap(c);
  text(c, `-# /member  ·  /task  ·  /speaker  ·  /note  ·  /board   —   อัปเดต ${hhmm(Date.now())}`);
  // อารมณ์ของน้อง: พักอยู่ = หลับ, เช็กลิสต์ช่วงนี้ครบ = ฉลอง, นอกนั้นใส่ของประจำช่วง
  const allDone = cur.checklist.length > 0 && cur.checklist.every((x) => x.done);
  const mood = m.paused ? 'sleep' : allDone ? 'party' : 'idle';
  const gif = portraitGif(color, accessoryFor(cur.title, m.index), mood);
  return { components: [c], flags: V2, files: [gifFile(gif, 'shiba-idle.gif')] };
}

// ---------- จบประชุม ----------
export function endCard(m, fileName) {
  const c = new ContainerBuilder().setAccentColor(GOLD);
  banner(c, 'shiba-party.gif');
  const members = Object.values(m.members);
  const tasks = members.reduce((a, x) => a + x.tasks.length, 0);
  const mins = Math.round(((m.endedAt || Date.now()) - m.startedAt) / 60000);
  text(c, `-# ${BRAND}  ·  ${hhmm(m.startedAt)} – ${hhmm(m.endedAt || Date.now())}\n## 🏁  จบประชุมแล้ว\n**${m.title}**`);
  line(c);
  text(
    c,
    [
      `⏱️  ใช้เวลา **${mins}** นาที`,
      `👥  สมาชิก **${members.length}** คน  ·  งาน **${tasks}** รายการ`,
      `✅  มติ **${m.decisions.length}** ข้อ`,
      `📎  ไฟล์แนบ **${m.attachments.length}** ไฟล์`,
    ].join('\n'),
  );
  if (m.decisions.length) {
    line(c);
    text(c, clip(`**มติ**\n${m.decisions.map((d) => `▸  ${d.text}`).join('\n')}`, 1200));
  }
  // งานของแต่ละคน ทวนอีกครั้งตอนจบ
  if (members.length) {
    line(c);
    const todo = members
      .map((x) => {
        const items = x.tasks.map((t) => `${t.text}${t.due ? ` (${t.due})` : ''}`);
        return `**${x.name || x.discordName}**\n-# ${items.length ? items.join(' / ') : '—'}`;
      })
      .join('\n');
    text(c, clip(`**ใครทำอะไร**\n${todo}`, 1500));
  }
  line(c);
  text(c, '-# สรุปฉบับเต็มอยู่ในไฟล์ด้านล่าง');
  c.addFileComponents(new FileBuilder().setURL(`attachment://${fileName}`));
  return { components: [c], flags: V2, files: [gifFile(bannerGif(GOLD, 'cap', true), 'shiba-party.gif')] };
}
