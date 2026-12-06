#!/usr/bin/env node
// Solana Token Scout CLI. Commands: scan | explain <pool> | report <pool> | brief
// Mode: live (needs COINGECKO_API_KEY in .env) or --replay (recorded fixtures, no key).
import { readFileSync, existsSync } from 'node:fs';
// Minimal .env loader (no dependency): KEY=VALUE lines, never printed.
if (existsSync(new URL('../.env', import.meta.url))) {
  for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
import { CoinGeckoClient } from './client.js';
import { FactRegistry } from './facts.js';
import { scanPools, rankMovers, poolLabel } from './scanner.js';
import { buildReport, renderReport } from './report.js';
import { buildEvidence, renderEvidence } from './evidence.js';
import { assertValid } from './validate.js';
import { Recorder, significantMoments } from './recorder.js';
import { replayObservedAt } from './replayClock.js';
import { S } from './i18n.js';

const args = process.argv.slice(2);
const replay = args.includes('--replay');
const langIdx = args.indexOf('--lang');
const lang = langIdx >= 0 && args[langIdx + 1] === 'id' ? 'id' : 'en';
const s = S(lang);
const cmd = args.find(a => !a.startsWith('--')) || 'scan';
const target = args.slice(args.indexOf(cmd) + 1).find(a => !a.startsWith('--'));

const fx = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const reg = new FactRegistry(lang);
const recorder = new Recorder();

async function get(client, path, fixture) {
  if (replay) return { data: fx(fixture), call: { callId: `replay-${fixture}`, endpoint: path, responseHash: 'replay' } };
  return client.get(path);
}

async function main() {
  const client = replay ? null : new CoinGeckoClient({ budget: 50 });

  if (cmd === 'pair') {
    // Replay of two real saved responses (RUNNER): liquidity change + retention facts.
    const pair = fx('replay_pair_runner_lacy.json');
    const pool = { attributes: pair.obs2.runner.attributes };
    const ev = buildEvidence({ pool, ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] },
      callIds: { pool: 'replay-pair-obs2', ohlcv: 'replay-pair', trades: 'replay-pair', observedAt: pair.obs2.at,
        prevLiquidity: { value: Number(pair.obs1.runner.attributes.reserve_in_usd), callId: 'replay-pair-obs1' } }, registry: reg, lang });
    const text = renderEvidence(ev, reg, lang);
    console.log(assertValid(text, reg.all()));
    if (args.includes('--facts')) { console.log(s.factsHeader); for (const f of reg.all()) console.log(`${f.id} | ${f.label} = ${reg.text(f)} | ${f.source.callId} ${f.source.jsonPath}`); }
    return;
  }
  if (cmd === 'scan' || cmd === 'brief') {
    const np = await get(client, '/onchain/networks/solana/new_pools?page=1', 'new_pools.json');
    const tp = await get(client, '/onchain/networks/solana/trending_pools?page=1', 'trending_pools.json');
    if (!replay) { recorder.snapshot('new_pools', np.data, np.call); recorder.snapshot('trending_pools', tp.data, tp.call); }
    const all = [...np.data.data, ...tp.data.data];
    const { accepted, metrics } = scanPools(all, undefined, lang);
    const observedAt = replay ? replayObservedAt() : new Date().toISOString();
    const topIdx = args.indexOf('--top');
    const topN = topIdx >= 0 ? Number(args[topIdx + 1]) || 10 : 10;
    const moversAll = rankMovers(accepted, 'h1', undefined, observedAt);
    const movers = moversAll.slice(0, topN);
    const F = (value, label, rounding = 0, unit = '') => reg.add({ value, unit, label, callId: 'derived', jsonPath: `derived:${label}`, rounding });
    reg.add({ value: 1000, unit: 'USD', label: s.liqFloor, callId: 'config', jsonPath: 'config.minLiquidityUsd', rounding: 0 });
    reg.add({ value: 100, unit: 'USD', label: s.volFloor, callId: 'config', jsonPath: 'config.minVolume24hUsd', rounding: 0 });
    const out = [s.scanTitle(reg.text(F(metrics.total, s.totalPools)), reg.text(F(metrics.accepted, s.acceptedPools)), reg.text(F(metrics.rejectedPct, s.rejectedPct, 1, '%')))];
    for (const [reason, n] of Object.entries(metrics.byReason)) out.push(s.rejectedLine(reason, reg.text(F(n, s.rejectedCount))));
    const shownF = F(movers.length, s.moversShown); const totalF = F(moversAll.length, s.moversTotal);
    out.push(s.moversTitle(reg.text(shownF), reg.text(totalF)));
    for (const m of movers) {
      const f = reg.add({ value: m.change, unit: '%', label: s.change1hLabel, callId: np.call.callId, jsonPath: 'data[].attributes.price_change_percentage.h1', rounding: 2 });
      out.push(`- ${poolLabel(m.pool)}: ${reg.text(f)}`);
    }
    if (!replay) for (const m of significantMoments(accepted)) recorder.moment(m);
    console.log(assertValid(out.join('\n'), reg.all()));
  } else if (cmd === 'report' || cmd === 'explain') {
    if (!target && !replay) { console.error(`usage: cli ${cmd} <pool_address>`); process.exit(1); }
    const poolRes = replay
      ? { data: { data: (target ? [...fx('new_pools.json').data, ...fx('trending_pools.json').data].find(p => p.attributes.address === target) : null) || fx('pool.json').data }, call: { callId: 'replay-pool' } }
      : await client.get(`/onchain/networks/solana/pools/${target}`);
    const pool = poolRes.data.data;
    if (cmd === 'report') {
      const rep = buildReport({ pool, callId: poolRes.call.callId, registry: reg, lang });
      console.log(assertValid(renderReport(rep, reg, lang), reg.all()));
    } else {
      const ohlcv = await get(client, `/onchain/networks/solana/pools/${pool.attributes.address}/ohlcv/hour?aggregate=1&limit=24`, 'ohlcv.json');
      const trades = await get(client, `/onchain/networks/solana/pools/${pool.attributes.address}/trades`, 'trades.json');
      const ev = buildEvidence({ pool, ohlcv: ohlcv.data, trades: trades.data, callIds: { pool: poolRes.call.callId, ohlcv: ohlcv.call.callId, trades: trades.call.callId, observedAt: replay ? replayObservedAt() : new Date().toISOString() }, registry: reg, lang });
      console.log(assertValid(renderEvidence(ev, reg, lang), reg.all()));
      if (args.includes('--facts')) {
        console.log('--- fakta (ID | label = nilai | sumber) ---');
        for (const f of reg.all()) console.log(`${f.id} | ${f.label || ''} = ${f.value} ${f.unit} | ${f.source.callId} ${f.source.jsonPath}`);
      }
      if (args.includes('--save-response')) {
        const { writeFileSync, mkdirSync } = await import('node:fs');
        mkdirSync(new URL('../fixtures/', import.meta.url), { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const path = new URL(`../fixtures/saved_${stamp}_pool.json`, import.meta.url);
        writeFileSync(path, JSON.stringify(poolRes.data, null, 1));
        console.log(`respons mentah tersimpan: fixtures/saved_${stamp}_pool.json`);
      }
    }
  } else {
    console.error('commands: scan | explain <pool> | report <pool> | brief [--replay]');
    process.exit(1);
  }
  const calls = replay ? [] : client.trace.calls;
  console.log(s.apiCalls(calls.length, replay ? 'replay' : 'live'));
  for (const c of calls) console.log(`- ${c.endpoint} -> ${c.status} (${c.summary}) hash=${c.responseHash.slice(0, 12)}`);
}

main().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
