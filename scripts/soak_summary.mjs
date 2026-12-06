// Writes state/soak-summary.txt with numbers only (no key, no token names).
// Run hourly on the machine where the soak runs:
//   node scripts/soak_summary.mjs
import { readFileSync, existsSync, writeFileSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../state/', import.meta.url).pathname;
const logPath = join(dir, 'soak-log.jsonl');
if (!existsSync(logPath)) { writeFileSync(join(dir, 'soak-summary.txt'), 'soak-log.jsonl: tidak ditemukan\n'); process.exit(0); }
const lines = readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const cycles = lines.filter(l => l.event === 'cycle');
const errors = lines.filter(l => l.event === 'error');
const warnings = lines.filter(l => l.event === 'warning');
const starts = lines.filter(l => l.event === 'start');
const last = cycles[cycles.length - 1] || {};
let archiveBytes = 0;
const snapDir = join(dir, 'snapshots');
if (existsSync(snapDir)) for (const f of readdirSync(snapDir)) archiveBytes += statSync(join(snapDir, f)).size;
const out = [
  `generated: ${new Date().toISOString()}`,
  `cycles: ${cycles.length}`,
  `errors: ${errors.length}`,
  `warnings: ${warnings.length}`,
  `starts: ${starts.length}`,
  `last_gap_sec: ${starts.length ? starts[starts.length - 1].gapSec ?? '' : ''}`,
  `estimate_today: ${last.estimateToday ?? ''}`,
  `measured_today: ${last.measuredToday ?? ''}`,
  `archive_bytes: ${archiveBytes}`,
].join('\n') + '\n';
writeFileSync(join(dir, 'soak-summary.txt'), out);
console.log('wrote state/soak-summary.txt');
