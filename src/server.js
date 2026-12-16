// เว็บเซิร์ฟเวอร์ของแผงควบคุม: ฟังเฉพาะ 127.0.0.1 จึงเปิดได้จากเครื่องนี้เครื่องเดียว
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { buildSummary } from './summary.js';

export function openPath(target) {
  const cmd = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  try {
    spawn(cmd, [target], { detached: true, stdio: 'ignore' }).unref();
  } catch {
    /* เปิดไม่ได้ก็ไม่เป็นไร */
  }
}

export function writeSummary(store, m) {
  const dir = path.join(store.meetingsDir, m.id);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'summary.md');
  fs.writeFileSync(file, buildSummary(m));
  return file;
}

// ตรวจและจัดรูป agenda ที่ส่งมาจากหน้าเว็บ ก่อนเขียนทับ agenda.json
function cleanAgenda(input) {
  const str = (v) => String(v ?? '').trim();
  const segments = (Array.isArray(input?.segments) ? input.segments : []).map((s, i) => {
    const title = str(s.title);
    const minutes = Number(s.minutes);
    if (!title) throw new Error(`ช่วงที่ ${i + 1} ยังไม่มีชื่อ`);
    if (!(minutes > 0)) throw new Error(`ช่วง "${title}" ต้องมีเวลามากกว่า 0 นาที`);
    return {
      title,
      minutes,
      goal: str(s.goal),
      checklist: (Array.isArray(s.checklist) ? s.checklist : []).map(str).filter(Boolean),
    };
  });
  if (!segments.length) throw new Error('ต้องมีอย่างน้อย 1 ช่วง');
  return { title: str(input.title) || 'ประชุม', segments };
}

export function startServer(store, { root, port, botStatus }) {
  const clients = new Set();
  const payload = () => JSON.stringify({ meeting: store.m, now: Date.now(), bot: botStatus() });
  const broadcast = () => {
    const data = `data: ${payload()}\n\n`;
    for (const res of clients) res.write(data);
  };
  store.on('change', broadcast);
  setInterval(broadcast, 15000).unref(); // กันการเชื่อมต่อหลุด + อัปเดตสถานะบอท

  const actions = {
    start: () => store.start(),
    goto: (a) => store.goTo(Number(a.index)),
    next: () => store.goTo(store.m.index + 1),
    prev: () => store.goTo(store.m.index - 1),
    pause: () => store.pause(),
    announce: () => store.announce(),
    resume: () => store.resume(),
    end: () => {
      const m = store.m;
      if (!m) throw new Error('ยังไม่ได้เริ่มประชุม');
      store.end();
      writeSummary(store, m);
      return { summary: path.join(store.meetingsDir, m.id, 'summary.md') };
    },
    saveSummary: () => {
      if (!store.m) throw new Error('ยังไม่ได้เริ่มประชุม');
      return { summary: writeSummary(store, store.m) };
    },
    toggleCheck: (a) => store.toggleCheck(a.seg, a.id),
    addCheck: (a) => store.addCheck(a.seg, a.text),
    removeCheck: (a) => store.removeCheck(a.seg, a.id),
    setNotes: (a) => store.setNotes(a.seg, a.text),
    addDecision: (a) => store.addDecision(a.text),
    removeDecision: (a) => store.removeDecision(a.id),
    addSpeaker: (a) => store.addSpeaker(a.name, a.minutes),
    removeSpeaker: (a) => store.removeSpeaker(a.id),
    moveSpeaker: (a) => store.moveSpeaker(a.id, a.dir),
    setSpeakerMinutes: (a) => store.setSpeakerMinutes(a.id, a.minutes),
    balanceSpeakers: (a) => store.balanceSpeakers(a.total),
    setVerified: (a) => store.setVerified(a.userId, a.verified),
    removeTask: (a) => store.removeTask(a.userId, a.taskId),
    removeMember: (a) => store.removeMember(a.userId),
    addMemberManual: (a) => {
      const id = `manual-${Date.now()}`;
      store.setMemberInfo(id, a.name, { name: a.name, studentId: a.studentId });
    },
    addTaskManual: (a) => store.addTask(a.userId, null, { part: a.part, text: a.text, due: a.due }),
    getAgenda: () => ({ agenda: JSON.parse(fs.readFileSync(path.join(root, 'agenda.json'), 'utf8')) }),
    saveAgenda: (a) => {
      const agenda = cleanAgenda(a.agenda);
      fs.writeFileSync(path.join(root, 'agenda.json'), JSON.stringify(agenda, null, 2) + '\n');
      return { agenda };
    },
    openFolder: () => openPath(store.dir || store.meetingsDir),
    openAgenda: () => openPath(root),
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(fs.readFileSync(path.join(root, 'public', 'index.html')));
      }
      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
        res.write(`data: ${payload()}\n\n`);
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/action') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1e6) throw new Error('ข้อมูลใหญ่เกินไป');
        }
        const a = JSON.parse(body || '{}');
        const fn = actions[a.type];
        if (!fn) throw new Error(`ไม่รู้จักคำสั่ง ${a.type}`);
        const result = (await fn(a)) || {};
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, ...result }));
      }
      res.writeHead(404).end('not found');
    } catch (err) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
  });

  server.listen(port, '127.0.0.1', () => console.log(`แผงควบคุม: http://localhost:${port}`));
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`พอร์ต ${port} ถูกใช้อยู่ (อาจเปิดโปรแกรมซ้อนกัน) ลองปิดหน้าต่างเก่า หรือแก้ PORT ใน .env`);
    else console.error(err);
    process.exit(1);
  });
  return server;
}
