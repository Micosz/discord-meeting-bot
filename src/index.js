import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.js';
import { startServer, openPath } from './server.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const store = new Store(root);
const port = Number(process.env.PORT) || 3000;
const token = process.env.DISCORD_TOKEN?.trim();
const channelId = process.env.CHANNEL_ID?.trim();

let botStatus = { state: 'off', detail: 'ยังไม่ได้ใส่ DISCORD_TOKEN / CHANNEL_ID ใน .env — แผงควบคุมใช้ได้ แต่ไม่เชื่อม Discord' };
if (token && channelId) {
  const { startBot } = await import('./bot.js');
  botStatus = startBot(store, { token, channelId });
} else {
  console.warn(botStatus.detail);
}

startServer(store, { root, port, botStatus: () => botStatus });
if (!process.env.NO_OPEN) openPath(`http://localhost:${port}`);
