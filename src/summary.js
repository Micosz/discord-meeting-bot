// สร้างสรุปการประชุมเป็น Markdown
import { segmentElapsedMs } from './store.js';

const TZ = 'Asia/Bangkok';
export const fmtTime = (ms) =>
  ms ? new Date(ms).toLocaleTimeString('th-TH', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '-';
export const fmtDate = (ms) =>
  new Date(ms).toLocaleDateString('th-TH', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const mins = (ms) => Math.round(ms / 60000);

export const memberLabel = (mem) => {
  const name = mem.name || mem.discordName || 'ไม่ระบุชื่อ';
  return mem.studentId ? `${name} (${mem.studentId})` : name;
};

export function buildSummary(m) {
  const now = Date.now();
  const L = [];
  L.push(`# สรุป: ${m.title}`, '');
  L.push(`- วันที่: ${fmtDate(m.startedAt)}`);
  L.push(`- เวลา: ${fmtTime(m.startedAt)} – ${m.endedAt ? fmtTime(m.endedAt) : '(ยังไม่จบ)'}`, '');

  L.push('## งานของสมาชิก', '');
  const members = Object.values(m.members);
  if (!members.length) L.push('_ไม่มีข้อมูล_');
  for (const mem of members) {
    L.push(`### ${memberLabel(mem)}${mem.verified ? ' ✅ ตรวจแล้ว' : ''}`);
    for (const [part, label] of [['mid', 'กลางภาค'], ['final', 'ปลายภาค']]) {
      const tasks = mem.tasks.filter((t) => t.part === part);
      if (!tasks.length) continue;
      L.push(`- **${label}**`);
      for (const t of tasks) L.push(`  - ${t.text}${t.due ? ` (เสร็จ: ${t.due})` : ''}`);
    }
    L.push('');
  }

  L.push('## ลำดับคนพูด', '');
  if (!m.speakers.length) L.push('_ไม่มีข้อมูล_');
  m.speakers.forEach((s, i) => L.push(`${i + 1}. ${s.name} — ${s.minutes} นาที`));
  const total = m.speakers.reduce((a, s) => a + s.minutes, 0);
  if (m.speakers.length) L.push('', `รวม ${total} นาที`);
  L.push('');

  L.push('## มติที่ประชุม', '');
  if (!m.decisions.length) L.push('_ไม่มี_');
  for (const d of m.decisions) L.push(`- ${d.text} _(ช่วง: ${d.segment})_`);
  L.push('');

  L.push('## รายละเอียดแต่ละช่วง', '');
  m.segments.forEach((s, i) => {
    const used = segmentElapsedMs(s, now);
    const status = s.startedAt ? `ใช้ ${mins(used)}/${s.minutes} นาที` : 'ไม่ได้เข้าช่วงนี้';
    L.push(`### ${i + 1}. ${s.title} (${status})`);
    for (const c of s.checklist) L.push(`- [${c.done ? 'x' : ' '}] ${c.text}`);
    if (s.notes.trim()) L.push('', '**โน้ต**', '', s.notes.trim());
    if (s.chatNotes.length) {
      L.push('', '**โน้ตจาก Discord**');
      for (const n of s.chatNotes) L.push(`- ${n.author}: ${n.text}`);
    }
    L.push('');
  });

  L.push('## แชทระหว่างประชุม', '');
  const chat = m.chat || [];
  if (!chat.length) L.push('_ไม่มี_');
  let lastSeg = -1;
  for (const c of chat) {
    if (c.segment !== lastSeg) {
      L.push('', `**${c.segment + 1}. ${m.segments[c.segment]?.title ?? ''}**`);
      lastSeg = c.segment;
    }
    const files = c.files?.length ? ` 📎 ${c.files.join(', ')}` : '';
    L.push(`- \`${fmtTime(c.at)}\` **${c.author}**: ${c.text.replace(/\n/g, ' ')}${files}`);
  }
  L.push('');

  L.push('## ไฟล์แนบ', '');
  if (!m.attachments.length) L.push('_ไม่มี_');
  for (const a of m.attachments) L.push(`- \`files/${a.savedAs}\` — จาก ${a.author} (${fmtTime(a.at)})`);
  L.push('');
  return L.join('\n');
}
