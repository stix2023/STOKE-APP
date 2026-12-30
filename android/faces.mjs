// Draws the widget's faces from public/js/buddies.js. Run it after changing the characters: node android/faces.mjs
// Needs Playwright with Chromium. The pictures are kept in the repository, so building the app doesn't need this.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { BUDDIES, buddySvg } from '../public/js/buddies.js';
const { chromium } = createRequire(import.meta.url)('playwright'); const out = path.join(import.meta.dirname, 'res', 'drawable-nodpi'); fs.mkdirSync(out, { recursive: true });
const MOODS = ['happy', 'party', 'idle', 'hope', 'worried', 'scared', 'cold', 'sad', 'sleepy']; const b = await chromium.launch(); const p = await b.newPage(); let size = 0;
for (const id of Object.keys(BUDDIES)) for (const mood of MOODS) {
  // A little room around the drawing, because arms and hair reach past its edges.
  const svg = buddySvg(id, mood).replace('viewBox="0 0 140 150"', 'viewBox="-10 -6 160 160" width="384" height="384"');
  const data = await p.evaluate(async (s) => { const i = new Image(); i.src = `data:image/svg+xml,${encodeURIComponent(s)}`; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 384; c.getContext('2d').drawImage(i, 0, 0, 384, 384); return c.toDataURL('image/webp', 0.86).split(',')[1]; }, svg);
  const f = Buffer.from(data, 'base64'); size += f.length; fs.writeFileSync(path.join(out, `face_${id}_${mood}.webp`), f);
}
await b.close(); console.log(`${Object.keys(BUDDIES).length * MOODS.length} faces, ${Math.round(size / 1024)} KB`);
