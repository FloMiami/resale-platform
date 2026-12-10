#!/usr/bin/env node
// Runs a command under the Firestore emulator, always as project demo-resale (plan m10).
// Usage: node scripts/emu.mjs <cmd> [args...]   e.g. npm run test:e2e -- sync
import { spawnSync } from 'node:child_process';

const PROJECT = 'demo-resale';
const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
const m = /version "(\d+)/.exec((java.stderr || '') + (java.stdout || ''));
if (!m || Number(m[1]) < 21) {
  console.error('Java 21 or newer is required for the Firestore emulator (found: ' + (m ? m[1] : 'none') + '). Stopping.');
  process.exit(2);
}
const quote = (a) => (/^[\w./:=@-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`);
const inner = ['npx', ...process.argv.slice(2)].map(quote).join(' ');
const r = spawnSync('npx', ['firebase', 'emulators:exec', '--only', 'firestore', '--project', PROJECT, inner], {
  stdio: 'inherit',
  env: { ...process.env, GCLOUD_PROJECT: PROJECT, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' },
});
process.exit(r.status ?? 1);
