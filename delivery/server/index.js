import path from 'node:path';
import * as D from './db.js';
import { createApp, initPassword } from './app.js';

const dir = path.resolve(process.env.DATA_DIR || 'data'); D.open(dir);
const first = initPassword(); const port = Number(process.env.PORT) || 3000;
const server = createApp().listen(port, process.env.HOST || '0.0.0.0', (e) => {
  if (e) { console.error(e.message); process.exit(1); }
  console.log(`Shops:  http://localhost:${port}\nYou:    http://localhost:${port}/staff\nYour data is in ${dir}`);
  if (first) console.log(`\n  Your password: ${first}\n  (shown once; you can change it in Settings)\n`);
});
const backup = () => { try { D.backup(); } catch (e) { console.error('Backup failed:', e.message); } };
backup(); setInterval(backup, 36e5).unref();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); server.closeAllConnections(); D.close(); process.exit(0); });
