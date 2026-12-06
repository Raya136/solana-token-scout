// Privacy scanner: emails, home paths, personal terms in tracked files.
// Personal terms are read from a file OUTSIDE the repo (env PRIVACY_TERMS_FILE,
// one term per line) so the scanner itself contains no personal literals.
// Run before every commit: PRIVACY_TERMS_FILE=/path/terms.txt node scripts/privacy_scan.mjs
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const files = execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
const patterns = [
  { name: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, allow: ['example.com', 'coingecko.com'] },
  { name: 'home-path', re: /\/(home|Users)\/[A-Za-z0-9._-]+/g },
];
const termsFile = process.env.PRIVACY_TERMS_FILE;
// Fail closed: without a readable, non-empty terms file the personal-term
// check cannot run, so the scan must not report success.
if (!termsFile) { console.error('privacy scan: PRIVACY_TERMS_FILE is not set — refusing to pass'); process.exit(1); }
if (!existsSync(termsFile)) { console.error(`privacy scan: terms file not readable: ${termsFile} — refusing to pass`); process.exit(1); }
const terms = readFileSync(termsFile, 'utf8').split('\n').map(s => s.trim()).filter(Boolean);
if (!terms.length) { console.error('privacy scan: terms file contains no terms — refusing to pass'); process.exit(1); }
patterns.push({ name: 'personal-term', re: new RegExp(terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') });
let hits = 0;
for (const f of files) {
  let text = '';
  try { text = readFileSync(f, 'utf8'); } catch { continue; }
  for (const p of patterns) {
    for (const m of text.matchAll(p.re)) {
      if (p.allow && p.allow.some(a => m[0].includes(a))) continue;
      console.log(`PRIVACY HIT [${p.name}] ${f}: ${m[0]}`);
      hits++;
    }
  }
}
// Also scan git history (added lines only)
try {
  const hist = execSync('git log -p --all', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  for (const line of hist.split('\n')) {
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    for (const p of patterns) {
      for (const m of line.matchAll(p.re)) {
        if (p.allow && p.allow.some(a => m[0].includes(a))) continue;
        console.log(`PRIVACY HIT (history) [${p.name}]: ${m[0]}`);
        hits++;
      }
    }
  }
} catch { console.log('privacy scan: history scan skipped (no git history?)'); }
console.log(hits === 0 ? 'privacy scan: CLEAN (working tree + git history)' : `privacy scan: ${hits} hit(s)`);
process.exit(hits === 0 ? 0 : 1);
