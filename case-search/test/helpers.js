import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import * as D from '../server/db.js';

export function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cases-')); D.open(dir);
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true })); return dir;
}
export const land = { name: 'Test v Boundary', citation: 'T 1', court: 'High Court', date: '2011-03-04', topics: 'customary land, trespass, logging', text: '1. The plaintiff tribe says the defendant entered customary land and felled trees without consent.\n\n2. Ownership of customary land is for the chiefs and the Local Court, not this Court.\n\n3. The injunction is granted until the chiefs decide.' };
export const job = { name: 'Test v Employer', citation: 'T 2', court: 'Court of Appeal', date: '2019', topics: 'unfair dismissal', text: '1. The worker was dismissed without notice after a complaint about wages.\n\n2. The employer gave no reason. The dismissal was unfair.' };
