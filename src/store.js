// เก็บสถานะการประชุม และบันทึกลงไฟล์ meetings/<id>/state.json ทุกครั้งที่เปลี่ยน
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

const pad = (n) => String(n).padStart(2, '0');

function meetingId(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export function segmentElapsedMs(seg, now = Date.now()) {
  return seg.accMs + (seg.runStartedAt ? now - seg.runStartedAt : 0);
}

export class Store extends EventEmitter {
  constructor(root) {
    super();
    this.root = root;
    this.meetingsDir = path.join(root, 'meetings');
    fs.mkdirSync(this.meetingsDir, { recursive: true });
    this.m = this.#loadActive();
  }

  #loadActive() {
    const dirs = fs.readdirSync(this.meetingsDir).sort().reverse();
    for (const d of dirs) {
      const f = path.join(this.meetingsDir, d, 'state.json');
      if (!fs.existsSync(f)) continue;
      try {
        const m = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (!m.endedAt) return m;
      } catch {
        /* ไฟล์เสีย ข้ามไป */
      }
    }
    return null;
  }

  get dir() {
    return this.m ? path.join(this.meetingsDir, this.m.id) : null;
  }

  get filesDir() {
    return this.m ? path.join(this.dir, 'files') : null;
  }

  get current() {
    return this.m ? this.m.segments[this.m.index] : null;
  }

  save() {
    if (!this.m) return this.emit('change', null);
    fs.mkdirSync(this.dir, { recursive: true });
    const file = path.join(this.dir, 'state.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(this.m, null, 2));
    fs.renameSync(file + '.tmp', file);
    this.emit('change', this.m);
  }

  #require() {
    if (!this.m) throw new Error('ยังไม่ได้เริ่มประชุม');
    return this.m;
  }

  // ---------- ประชุม ----------
  start() {
    if (this.m) throw new Error('มีประชุมที่ยังไม่จบอยู่แล้ว');
    const agenda = JSON.parse(fs.readFileSync(path.join(this.root, 'agenda.json'), 'utf8'));
    const now = Date.now();
    let id = meetingId();
    while (fs.existsSync(path.join(this.meetingsDir, id))) id += '_2';
    this.m = {
      id,
      title: agenda.title || 'ประชุม',
      startedAt: now,
      endedAt: null,
      paused: false,
      index: 0,
      segments: agenda.segments.map((s, i) => ({
        title: s.title,
        minutes: Number(s.minutes) || 0,
        goal: s.goal || '',
        checklist: (s.checklist || []).map((text) => ({ id: randomUUID(), text, done: false })),
        notes: '',
        chatNotes: [],
        startedAt: i === 0 ? now : null,
        endedAt: null,
        accMs: 0,
        runStartedAt: i === 0 ? now : null,
      })),
      members: {},
      speakers: [],
      decisions: [],
      attachments: [],
      board: { messageId: null },
    };
    this.save();
    this.emit('segment', this.m);
  }

  #stopRun(seg, now) {
    if (seg.runStartedAt) {
      seg.accMs += now - seg.runStartedAt;
      seg.runStartedAt = null;
    }
  }

  goTo(index) {
    const m = this.#require();
    if (index < 0 || index >= m.segments.length || index === m.index) return;
    const now = Date.now();
    const cur = m.segments[m.index];
    this.#stopRun(cur, now);
    cur.endedAt = now;
    m.index = index;
    const next = m.segments[index];
    next.startedAt ??= now;
    next.endedAt = null;
    if (!m.paused) next.runStartedAt = now;
    this.save();
    this.emit('segment', m);
  }

  announce() {
    const m = this.#require();
    m.segments[m.index].announcedAt = Date.now();
    this.save();
    this.emit('announce', m);
  }

  pause() {
    const m = this.#require();
    if (m.paused) return;
    m.paused = true;
    this.#stopRun(m.segments[m.index], Date.now());
    this.save();
  }

  resume() {
    const m = this.#require();
    if (!m.paused) return;
    m.paused = false;
    m.segments[m.index].runStartedAt = Date.now();
    this.save();
  }

  end() {
    const m = this.#require();
    const now = Date.now();
    const cur = m.segments[m.index];
    this.#stopRun(cur, now);
    cur.endedAt = now;
    m.endedAt = now;
    this.save();
    const ended = m;
    this.m = null;
    this.emit('ended', ended);
    this.emit('change', null);
    return ended;
  }

  // ---------- เช็กลิสต์ / โน้ต ----------
  #seg(i) {
    const s = this.#require().segments[i];
    if (!s) throw new Error('ไม่พบช่วงนี้');
    return s;
  }

  toggleCheck(segIndex, id) {
    const item = this.#seg(segIndex).checklist.find((c) => c.id === id);
    if (item) item.done = !item.done;
    this.save();
  }

  addCheck(segIndex, text) {
    if (!text?.trim()) return;
    this.#seg(segIndex).checklist.push({ id: randomUUID(), text: text.trim(), done: false });
    this.save();
  }

  removeCheck(segIndex, id) {
    const s = this.#seg(segIndex);
    s.checklist = s.checklist.filter((c) => c.id !== id);
    this.save();
  }

  setNotes(segIndex, text) {
    this.#seg(segIndex).notes = String(text ?? '');
    this.save();
  }

  addChatNote(author, text) {
    const m = this.#require();
    m.segments[m.index].chatNotes.push({ author, text, at: Date.now() });
    this.save();
  }

  // ---------- แชทในห้องประชุม ----------
  addChat(author, text, files = []) {
    const m = this.#require();
    m.chat ??= [];
    m.chat.push({ author, text, files, at: Date.now(), segment: m.index });
    this.save();
  }

  // ---------- มติ ----------
  addDecision(text) {
    if (!text?.trim()) return;
    const m = this.#require();
    m.decisions.push({ id: randomUUID(), text: text.trim(), segment: m.segments[m.index].title, at: Date.now() });
    this.save();
  }

  removeDecision(id) {
    const m = this.#require();
    m.decisions = m.decisions.filter((d) => d.id !== id);
    this.save();
  }

  // ---------- สมาชิก / งาน ----------
  #member(userId, discordName) {
    const m = this.#require();
    m.members[userId] ??= { discordName, name: '', studentId: '', verified: false, tasks: [] };
    if (discordName) m.members[userId].discordName = discordName;
    return m.members[userId];
  }

  setMemberInfo(userId, discordName, { name, studentId }) {
    const mem = this.#member(userId, discordName);
    if (name) mem.name = name.trim();
    if (studentId) mem.studentId = studentId.trim();
    mem.verified = false; // ข้อมูลเปลี่ยน ต้องตรวจใหม่
    this.save();
    return mem;
  }

  addTask(userId, discordName, { part, text, due }) {
    const mem = this.#member(userId, discordName);
    const task = { id: randomUUID(), part: part === 'final' ? 'final' : 'mid', text: text.trim(), due: due?.trim() || '' };
    mem.tasks.push(task);
    this.save();
    return task;
  }

  removeTask(userId, taskId) {
    const mem = this.#require().members[userId];
    if (!mem) return;
    mem.tasks = mem.tasks.filter((t) => t.id !== taskId);
    this.save();
  }

  removeMember(userId) {
    delete this.#require().members[userId];
    this.save();
  }

  setVerified(userId, verified) {
    const mem = this.#require().members[userId];
    if (mem) mem.verified = !!verified;
    this.save();
  }

  // ---------- คนพูด ----------
  addSpeaker(name, minutes = 3) {
    if (!name?.trim()) return;
    this.#require().speakers.push({ id: randomUUID(), name: name.trim(), minutes: Number(minutes) || 3 });
    this.save();
  }

  removeSpeaker(id) {
    const m = this.#require();
    m.speakers = m.speakers.filter((s) => s.id !== id);
    this.save();
  }

  moveSpeaker(id, dir) {
    const list = this.#require().speakers;
    const i = list.findIndex((s) => s.id === id);
    const j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.save();
  }

  setSpeakerMinutes(id, minutes) {
    const s = this.#require().speakers.find((x) => x.id === id);
    if (s) s.minutes = Math.max(0, Number(minutes) || 0);
    this.save();
  }

  balanceSpeakers(totalMinutes) {
    const list = this.#require().speakers;
    if (!list.length) return;
    const each = Math.round((Number(totalMinutes) / list.length) * 2) / 2; // ปัดทีละครึ่งนาที
    list.forEach((s) => (s.minutes = each));
    this.save();
  }

  // ---------- ไฟล์แนบ ----------
  addAttachment(rec) {
    this.#require().attachments.push(rec);
    this.save();
  }

  setBoardMessage(id, style) {
    if (!this.m) return;
    this.m.board.messageId = id;
    this.m.board.style = style;
    this.save();
  }
}
