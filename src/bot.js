// บอท Discord: รับคำสั่งจากเพื่อน, โพสต์หัวข้อปัจจุบัน, บอร์ดปักหมุด, และเก็บไฟล์แนบลงเครื่อง
import fs from 'node:fs';
import path from 'node:path';
import {
  AttachmentBuilder,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js';
import { buildSummary, memberLabel } from './summary.js';

const COLOR = 0x5865f2;
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const safeName = (s) => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120);

const commands = [
  new SlashCommandBuilder()
    .setName('member')
    .setDescription('ลงชื่อจริงและเลขทะเบียนของตัวเอง')
    .addStringOption((o) => o.setName('name').setDescription('ชื่อจริง-นามสกุล').setRequired(true))
    .addStringOption((o) => o.setName('student_id').setDescription('เลขทะเบียน').setRequired(true)),
  new SlashCommandBuilder()
    .setName('task')
    .setDescription('ลงงานของตัวเอง')
    .addStringOption((o) =>
      o
        .setName('part')
        .setDescription('กลางภาค หรือ ปลายภาค')
        .setRequired(true)
        .addChoices({ name: 'กลางภาค', value: 'mid' }, { name: 'ปลายภาค', value: 'final' }),
    )
    .addStringOption((o) => o.setName('text').setDescription('งานที่ทำ').setRequired(true))
    .addStringOption((o) => o.setName('due').setDescription('จะเสร็จเมื่อไหร่ (ไม่ใส่ก็ได้)')),
  new SlashCommandBuilder()
    .setName('speaker')
    .setDescription('ลงชื่อเป็นคนพูด')
    .addStringOption((o) => o.setName('name').setDescription('ชื่อจริง').setRequired(true)),
  new SlashCommandBuilder()
    .setName('note')
    .setDescription('ส่งโน้ตเข้าช่วงประชุมตอนนี้')
    .addStringOption((o) => o.setName('text').setDescription('ข้อความ').setRequired(true)),
  new SlashCommandBuilder().setName('board').setDescription('ดูบอร์ดสรุปตอนนี้ (เห็นคนเดียว)'),
];

export function boardEmbed(m) {
  const cur = m.segments[m.index];
  const members = Object.values(m.members);
  const memberText = members.length
    ? members
        .map((mem) => {
          const mid = mem.tasks.filter((t) => t.part === 'mid').map((t) => t.text);
          const fin = mem.tasks.filter((t) => t.part === 'final').map((t) => t.text);
          return [
            `**${memberLabel(mem)}**${mem.verified ? ' ✅' : ''}`,
            mid.length ? `กลางภาค: ${mid.join(', ')}` : 'กลางภาค: —',
            fin.length ? `ปลายภาค: ${fin.join(', ')}` : 'ปลายภาค: —',
          ].join('\n');
        })
        .join('\n\n')
    : '_ยังไม่มี — ใช้ /member และ /task_';
  const speakers = m.speakers.length
    ? m.speakers.map((s, i) => `${i + 1}. ${s.name} — ${s.minutes} นาที`).join('\n')
    : '_ยังไม่มี_';
  const decisions = m.decisions.length ? m.decisions.map((d) => `• ${d.text}`).join('\n') : '_ยังไม่มี_';

  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`📋 ${m.title}`)
    .setDescription(clip(`**ตอนนี้:** ${m.index + 1}/${m.segments.length} ${cur.title}\n\n**👥 งานสมาชิก**\n${memberText}`, 3400)) // embed รวมทั้งหมดต้องไม่เกิน 6000 ตัวอักษร
    .addFields(
      { name: '🎤 ลำดับคนพูด', value: clip(speakers, 1024) },
      { name: '✅ มติ', value: clip(decisions, 1024) },
    )
    .setFooter({ text: 'คำสั่ง: /member /task /speaker /note /board' });
}

export function segmentEmbed(m) {
  const s = m.segments[m.index];
  const e = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`▶️ ตอนนี้: ${s.title}`)
    .setDescription(s.goal || '—')
    .setFooter({ text: `ช่วงที่ ${m.index + 1}/${m.segments.length}` });
  if (s.checklist.length) e.addFields({ name: 'ต้องทำในช่วงนี้', value: clip(s.checklist.map((c) => `• ${c.text}`).join('\n'), 1024) });
  return e;
}

export function startBot(store, { token, channelId }) {
  const status = { state: 'connecting', detail: '' };
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });
  let channel = null;

  const report = (detail) => {
    status.detail = detail;
    console.warn('[bot]', detail);
  };

  // ---------- บอร์ดปักหมุด ----------
  let boardTimer = null;
  let boardBusy = Promise.resolve();
  const scheduleBoard = () => {
    if (!channel || !store.m) return;
    clearTimeout(boardTimer);
    boardTimer = setTimeout(() => (boardBusy = boardBusy.then(updateBoard).catch((e) => report(`อัปเดตบอร์ดไม่ได้: ${e.message}`))), 1500);
  };
  async function updateBoard() {
    const m = store.m;
    if (!channel || !m) return;
    const embeds = [boardEmbed(m)];
    if (m.board.messageId) {
      try {
        const msg = await channel.messages.fetch(m.board.messageId);
        await msg.edit({ embeds });
        return;
      } catch {
        /* ข้อความถูกลบ สร้างใหม่ */
      }
    }
    const msg = await channel.send({ embeds });
    store.setBoardMessage(msg.id);
    await msg.pin().catch(() => report('ปักหมุดไม่ได้ (บอทต้องมีสิทธิ์ Pin Messages / Manage Messages)'));
  }

  store.on('change', scheduleBoard);
  store.on('segment', (m) => {
    if (!channel) return;
    channel.send({ embeds: [segmentEmbed(m)] }).catch((e) => report(`ส่งข้อความไม่ได้: ${e.message}`));
  });
  store.on('ended', (m) => {
    if (!channel) return;
    const file = new AttachmentBuilder(Buffer.from(buildSummary(m), 'utf8'), { name: `summary_${m.id}.md` });
    channel
      .send({ content: `🏁 **จบประชุม: ${m.title}** — สรุปอยู่ในไฟล์แนบ`, files: [file] })
      .catch((e) => report(`ส่งสรุปไม่ได้: ${e.message}`));
  });

  // ---------- คำสั่ง ----------
  client.on(Events.InteractionCreate, async (it) => {
    if (!it.isChatInputCommand()) return;
    const reply = (content, extra = {}) => it.reply({ content, flags: MessageFlags.Ephemeral, ...extra });
    if (it.channelId !== channelId) return reply(`ใช้คำสั่งนี้ในช่อง <#${channelId}> นะ`);
    if (!store.m) return reply('ยังไม่ได้เริ่มประชุม รอประธานกดเริ่มก่อนนะ');
    const who = it.member?.displayName || it.user.globalName || it.user.username;
    try {
      switch (it.commandName) {
        case 'member': {
          const mem = store.setMemberInfo(it.user.id, who, {
            name: it.options.getString('name'),
            studentId: it.options.getString('student_id'),
          });
          return reply(`บันทึกแล้ว: ${memberLabel(mem)}`);
        }
        case 'task': {
          const t = store.addTask(it.user.id, who, {
            part: it.options.getString('part'),
            text: it.options.getString('text'),
            due: it.options.getString('due'),
          });
          return reply(`บันทึกงาน${t.part === 'mid' ? 'กลางภาค' : 'ปลายภาค'}แล้ว: ${t.text}`);
        }
        case 'speaker': {
          store.addSpeaker(it.options.getString('name'));
          return reply('ลงชื่อคนพูดแล้ว');
        }
        case 'note': {
          store.addChatNote(who, it.options.getString('text'));
          return reply('ส่งโน้ตแล้ว');
        }
        case 'board':
          return reply(undefined, { embeds: [boardEmbed(store.m)] });
      }
    } catch (e) {
      return reply(`ผิดพลาด: ${e.message}`);
    }
  });

  // ---------- เก็บไฟล์แนบลงเครื่อง ----------
  client.on(Events.MessageCreate, async (msg) => {
    if (msg.author.bot || msg.channelId !== channelId || !store.m || !msg.attachments.size) return;
    const dir = store.filesDir;
    fs.mkdirSync(dir, { recursive: true });
    const author = msg.member?.displayName || msg.author.username;
    let saved = 0;
    for (const att of msg.attachments.values()) {
      try {
        const res = await fetch(att.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
        const savedAs = safeName(`${stamp}_${author}_${att.name}`);
        fs.writeFileSync(path.join(dir, savedAs), Buffer.from(await res.arrayBuffer()));
        store.addAttachment({ savedAs, original: att.name, author, at: Date.now(), size: att.size });
        saved++;
      } catch (e) {
        report(`ดาวน์โหลด ${att.name} ไม่ได้: ${e.message}`);
      }
    }
    if (saved) msg.react('💾').catch(() => {});
  });

  client.once(Events.ClientReady, async (c) => {
    try {
      channel = await c.channels.fetch(channelId);
      if (!channel?.isTextBased()) throw new Error('CHANNEL_ID ไม่ใช่ช่องข้อความ');
      await c.application.commands.set(commands, channel.guildId);
      status.state = 'online';
      status.detail = `${c.user.tag} → #${channel.name}`;
      console.log(`[bot] ออนไลน์: ${status.detail}`);
      scheduleBoard();
    } catch (e) {
      status.state = 'error';
      report(`หาช่องไม่เจอหรือไม่มีสิทธิ์: ${e.message}`);
    }
  });

  client.login(token).catch((e) => {
    status.state = 'error';
    report(
      e.message.includes('disallowed intents')
        ? 'ต้องเปิด Message Content Intent ใน Developer Portal > Bot'
        : `ล็อกอินบอทไม่ได้ (token ผิด?): ${e.message}`,
    );
  });

  return status;
}
