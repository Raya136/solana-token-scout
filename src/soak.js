// Soak runner. Run manually in a terminal; logs are read afterwards.
// Usage: node src/soak.js [--interval 60] [--daily-limit 8000] [--project-limit 100000]
// Stop: create state/STOP or Ctrl+C. Resume: run again (state/soak-state.json).
// NOTE: not live-tested yet (belum diuji live).
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { CoinGeckoClient } from './client.js';
import { TraceLog } from './trace.js';
import { scanPools, rankMovers, poolLabel } from './scanner.js';
import { Recorder, significantMoments } from './recorder.js';

if (existsSync(new URL('../.env', import.meta.url))) {
  for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > -1 ? Number(process.argv[i + 1]) : dflt; };
export const SOAK_DEFAULTS = { intervalSec: 60, dailyLimit: 8000, projectLimit: 100000, margin: 1.2, slowdownRatio: 1.25, retentionDays: 14, enrichPerHour: 5, estCreditsPerCall: 3 };

// Budget guard: spent = max(estimate, measured delta since 00:00 UTC) * margin.
export class BudgetGuard {
  constructor({ dailyLimit, projectLimit, margin = 1.2, projectSpentStart = 0 } = {}) {
    this.dailyLimit = dailyLimit; this.projectLimit = projectLimit; this.margin = margin;
    this.projectSpentStart = projectSpentStart;
  }
  check({ estimateToday, measuredDeltaToday, projectSpentTotal }) {
    const spent = Math.max(estimateToday, measuredDeltaToday) * this.margin;
    if (projectSpentTotal >= this.projectLimit) return { ok: false, reason: 'project limit reached (hard stop)', spent };
    if (spent >= this.dailyLimit) return { ok: false, reason: 'daily limit reached', spent };
    return { ok: true, spent };
  }
  shouldSlowdown({ estimateHour, measuredHour, ratio = 1.25 }) {
    return estimateHour > 0 && measuredHour > estimateHour * ratio;
  }
}

async function keyTotal(client) {
  const r = await client.get('/key');
  return r.data?.current_total_monthly_calls ?? null;
}

async function main() {
  const cfg = { ...SOAK_DEFAULTS, intervalSec: arg('--interval', 60), dailyLimit: arg('--daily-limit', 8000), projectLimit: arg('--project-limit', 100000) };
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) { console.error('ERROR: COINGECKO_API_KEY missing (.env)'); process.exit(1); }
  const stateDir = new URL('../state/', import.meta.url).pathname;
  mkdirSync(join(stateDir, 'snapshots'), { recursive: true });
  const statePath = join(stateDir, 'soak-state.json');
  const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : { startedAt: new Date().toISOString(), estimateToday: 0, dayUtc: new Date().toISOString().slice(0, 10), projectSpentStart: null, enrichHour: '', enrichCount: 0, lastRunAt: null };
  const client = new CoinGeckoClient({ apiKey, budget: 1e9 });
  const recorder = new Recorder({ dir: join(stateDir, 'snapshots') });
  if (state.projectSpentStart === null) state.projectSpentStart = await keyTotal(client);
  let dayStartTotal = await keyTotal(client);
  let hourStartTotal = dayStartTotal, hourEstimate = 0, interval = cfg.intervalSec;
  const guard = new BudgetGuard(cfg);
  const log = (o) => appendFileSync(join(stateDir, 'soak-log.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');
  log({ event: 'start', interval, projectSpentStart: state.projectSpentStart, resumed: !!state.lastRunAt, gapSec: state.lastRunAt ? Math.round((Date.now() - Date.parse(state.lastRunAt)) / 1000) : 0 });

  const prune = () => { // time-based retention + disk cap for soak archive (not repo fixtures)
    const cutoff = Date.now() - cfg.retentionDays * 86400e3;
    let totalBytes = 0;
    const files = readdirSync(join(stateDir, 'snapshots')).map(f => { const p = join(stateDir, 'snapshots', f); const s = statSync(p); return { p, mtime: s.mtimeMs, size: s.size }; }).sort((a, b) => a.mtime - b.mtime);
    for (const f of files) { if (f.mtime < cutoff) unlinkSync(f.p); else totalBytes += f.size; }
    const cap = 500 * 1024 * 1024; // 500 MB disk cap
    if (totalBytes > cap * 0.9) log({ event: 'warning', reason: 'snapshot archive near disk cap', bytes: totalBytes, cap });
    for (const f of files) { if (totalBytes <= cap) break; try { unlinkSync(f.p); totalBytes -= f.size; } catch {} }
  };

  while (true) {
    if (existsSync(join(stateDir, 'STOP'))) { log({ event: 'stop', reason: 'STOP file' }); break; }
    const today = new Date().toISOString().slice(0, 10);
    if (today !== state.dayUtc) { state.dayUtc = today; state.estimateToday = 0; dayStartTotal = await keyTotal(client); }
    const total = await keyTotal(client);
    const measuredToday = total !== null && dayStartTotal !== null ? total - dayStartTotal : 0;
    const chk = guard.check({ estimateToday: state.estimateToday, measuredDeltaToday: measuredToday, projectSpentTotal: total ?? 0 });
    if (!chk.ok) { log({ event: 'stop', reason: chk.reason, spent: chk.spent }); break; }
    if (guard.shouldSlowdown({ estimateHour: hourEstimate, measuredHour: (total ?? 0) - (hourStartTotal ?? 0), ratio: cfg.slowdownRatio })) {
      interval = Math.min(interval * 2, 600);
      log({ event: 'warning', reason: 'hourly delta > estimate+25%, slowing down', newInterval: interval });
      hourStartTotal = total; hourEstimate = 0;
    }
    try {
      const trace = new TraceLog();
      const np = await client.get('/onchain/networks/solana/new_pools?page=1', { trace });
      const tp = await client.get('/onchain/networks/solana/trending_pools?page=1', { trace });
      state.estimateToday += 2 * cfg.estCreditsPerCall; hourEstimate += 2 * cfg.estCreditsPerCall;
      const pools = [...(np.data?.data ?? []), ...(tp.data?.data ?? [])];
      const { accepted, metrics } = scanPools(pools);
      const movers = rankMovers(accepted, 'h1').slice(0, 10);
      const moments = significantMoments(pools);
      // keyframe every hour + full snapshot around big moves
      const hourKey = new Date().toISOString().slice(0, 13);
      if (state.keyframeHour !== hourKey || moments.length) {
        recorder.snapshot('new_pools', np.data, np.call); recorder.snapshot('trending_pools', tp.data, tp.call);
        state.keyframeHour = hourKey;
      }
      for (const m of moments) recorder.moment(m);
      // enrichment: biggest movers, capped per hour, OHLCV + trades for replay material
      if (state.enrichHour !== hourKey) { state.enrichHour = hourKey; state.enrichCount = 0; }
      for (const mv of movers) {
        if (state.enrichCount >= cfg.enrichPerHour) break;
        if (Math.abs(mv.change) < 20) continue;
        const addr = mv.pool.attributes.address;
        const oh = await client.get(`/onchain/networks/solana/pools/${addr}/ohlcv/hour?aggregate=1&limit=24`, { trace });
        const tr = await client.get(`/onchain/networks/solana/pools/${addr}/trades`, { trace });
        state.estimateToday += 2 * cfg.estCreditsPerCall; hourEstimate += 2 * cfg.estCreditsPerCall;
        recorder.snapshot(`ohlcv_${addr.slice(0, 8)}`, oh.data, oh.call);
        recorder.snapshot(`trades_${addr.slice(0, 8)}`, tr.data, tr.call);
        state.enrichCount++;
      }
      log({ event: 'cycle', pools: metrics.total, accepted: metrics.accepted, rejectedPct: metrics.rejectedPct, movers: movers.map(m => poolLabel(m.pool)), moments: moments.length, estimateToday: state.estimateToday, measuredToday, interval });
    } catch (e) {
      log({ event: 'error', message: String(e.message).slice(0, 200) });
    }
    state.lastRunAt = new Date().toISOString();
    writeFileSync(statePath, JSON.stringify(state, null, 2));
    prune();
    await new Promise(r => setTimeout(r, interval * 1000));
  }
  log({ event: 'end', estimateToday: state.estimateToday });
}

if (import.meta.url === `file://${process.argv[1]}`) main();
