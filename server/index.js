import path from 'node:path';
import * as D from './db.js';
import { createApp, initPassword, dailyBackup } from './app.js';
import { startScheduler } from './notify.js';
import { sync } from './timer.js';
import { start } from './link.js';

const dir = path.resolve(process.env.DATA_DIR || 'data'); D.open(dir);
const first = initPassword(); const port = Number(process.env.PORT) || 3000;
const server = createApp().listen(port, process.env.HOST || '0.0.0.0', (e) => {
  if (e) { console.error(e.message); process.exit(1); }
  console.log(`Stoke is running at http://localhost:${port}\nYour data is in ${dir}`);
  if (first) console.log(`\n  Your password: ${first}\n  (shown once; you can change it in Settings)\n`);
});
startScheduler(); sync(); // resume a running focus timer
start();
const backup = () => { try { dailyBackup(); } catch (e) { console.error('Backup failed:', e.message); } };
backup(); setInterval(backup, 3600000).unref();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); server.closeAllConnections(); D.close(); process.exit(0); });
