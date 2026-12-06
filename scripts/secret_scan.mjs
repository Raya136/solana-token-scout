// Secret scanner: reads the key value from .env and searches for its literal
// in tracked files and git history, WITHOUT printing it. Run before every commit.
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const envPath = new URL('../.env', import.meta.url).pathname;
if (!existsSync(envPath)) { console.log('no .env found; nothing to scan'); process.exit(0); }
const key = (readFileSync(envPath, 'utf8').match(/^COINGECKO_API_KEY=(.+)$/m) || [])[1]?.trim();
if (!key) { console.log('no key in .env; nothing to scan'); process.exit(0); }

let hits = 0;
const tracked = execSync('git ls-files', { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
for (const f of tracked) {
  try { if (readFileSync(f, 'utf8').includes(key)) { console.log(`LEAK in tracked file: ${f}`); hits++; } } catch {}
}
try {
  const hist = execSync(`git log --all -p -S"${key}" --oneline`, { encoding: 'utf8' });
  if (hist.trim()) { console.log('LEAK in git history'); hits++; }
} catch {}
console.log(hits === 0 ? 'secret scan: CLEAN (key not in tracked files or history)' : `secret scan: ${hits} LEAK(S)`);
process.exit(hits === 0 ? 0 : 1);
