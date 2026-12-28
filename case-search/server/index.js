import path from 'node:path';
import * as D from './db.js'; import { createApp, initPassword, seedSamples } from './app.js'; import { aiFromEnv } from './ai.js';

const dir = path.resolve(process.env.DATA_DIR || 'data'); D.open(dir); const first = initPassword(); seedSamples();
const ai = aiFromEnv(); const port = Number(process.env.PORT) || 3000;
const server = createApp({ ai }).listen(port, process.env.HOST || '0.0.0.0', (e) => {
  if (e) { console.error(e.message); process.exit(1); }
  console.log(`Case search is running at http://localhost:${port}\nJudgments are kept in ${dir}`);
  if (!ai) console.log('No ANTHROPIC_API_KEY is set, so searches only match words.');
  if (first) console.log(`\n  Password for adding judgments: ${first}\n  (shown once; set ADMIN_PASSWORD to choose your own)\n`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(); server.closeAllConnections(); D.close(); process.exit(0); });
