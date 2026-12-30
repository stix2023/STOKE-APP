import fs from 'node:fs';
import path from 'node:path';
import * as D from './db.js';
import { createApp, initPassword, dailyBackup, restore } from './app.js';
import { letGo } from './queue.js';
import { hasCopy, readCopy, setAside } from './phonecopy.js';
import { startScheduler } from './notify.js';
import { sync } from './timer.js';
import { start } from './link.js';
import * as phone from './phone.js';
import { local } from './notify.js';

const dir = path.resolve(process.env.DATA_DIR || 'data'); const fresh = !fs.existsSync(path.join(dir, 'stoke.db')); D.open(dir);
const app = phone.phone.on; if (app) local.show = async (n) => { if (!phone.notifying()) return { sent: 0, devices: 0 }; phone.say({ notify: n }); return { sent: 1, devices: 1 }; };
// The Android app signs itself in, so there is no password.
// A reinstall or a new phone: Android has put our last copy back, so start from that.
if (app && fresh && hasCopy()) { try { restore(readCopy()); phone.cameBack(); } catch (e) { console.error('Could not use the phone backup:', e.message); setAside(); } }
D.tx(() => letGo()); // cards from a mistakes session that was cut short
const first = app ? null : initPassword(); const port = Number(process.env.PORT) || 3000;
const server = createApp().listen(port, process.env.HOST || '0.0.0.0', (e) => {
  if (e) {
    if (first) D.run("DELETE FROM settings WHERE key='password'"); // it was never shown, so make a new one next time
    console.error(e.code === 'EADDRINUSE' ? `Another app is already using http://localhost:${port}, or Stoke is already running.\nClose it, or start Stoke on another number:\n  Windows Command Prompt:  set PORT=4321&& npm start\n  Mac, Linux, Termux:      PORT=4321 npm start` : e.message); process.exit(1);
  }
  console.log(`Stoke is running at http://localhost:${port}\nYour data is in ${dir}`);
  if (first) console.log(`\n  Your password: ${first}\n  (shown once; you can change it in Settings)\n`);
  phone.start(stop);
});
if (!app) startScheduler(); sync({ quiet: app }); // resume a running focus timer
start();
const backup = () => { try { dailyBackup(); } catch (e) { console.error('Backup failed:', e.message); } };
backup(); setInterval(backup, 3600000).unref();
function stop() { server.close(); server.closeAllConnections(); D.close(); process.exit(0); }
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, stop);
