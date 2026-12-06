import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scanPools, rankMovers, assessPool } from '../src/scanner.js';
import { buildReport, renderReport } from '../src/report.js';
import { FactRegistry } from '../src/facts.js';
import { validateNumbers } from '../src/validate.js';

const fx = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

test('liquidity floor rejects thin pools with reasons + metrics', () => {
  const pools = fx('new_pools.json').data;
  const { accepted, rejected, metrics } = scanPools(pools);
  assert.equal(metrics.total, 20);
  assert.equal(accepted.length + rejected.length, 20);
  for (const r of rejected) assert.ok(r.reasons.length > 0);
  assert.ok(metrics.rejectedPct >= 0 && metrics.rejectedPct <= 100);
});

test('null liquidity -> tidak bisa dinilai', () => {
  const p = structuredClone(fx('pool.json').data);
  p.attributes.reserve_in_usd = null;
  const r = assessPool(p);
  assert.equal(r.assessable, false);
  assert.ok(r.reasons.includes('likuiditas null'));
});

test('movers ranked by |price change| after floors', () => {
  const mk = (liq, vol, ch) => ({ attributes: { reserve_in_usd: String(liq), volume_usd: { h24: String(vol) }, pool_created_at: '2026-12-01T00:00:00Z', price_change_percentage: { h1: String(ch) }, name: 'X' } });
  const { accepted } = scanPools([mk(5000, 500, 5), mk(5000, 500, -40), mk(10, 500, 90)]);
  const movers = rankMovers(accepted, 'h1');
  assert.equal(movers.length, 2); // thin pool excluded despite 90% move
  assert.equal(movers[0].change, -40);
});

test('report: all numbers sourced; null market cap shown as unknown', () => {
  const reg = new FactRegistry();
  const pool = fx('pool.json').data;
  const rep = buildReport({ pool, callId: 'test-call', registry: reg });
  const text = renderReport(rep, reg);
  const v = validateNumbers(text, reg.all());
  assert.equal(v.ok, true, `unsourced: ${v.unsourced}`);
  assert.ok(text.includes('bukan saran investasi'));
  if (pool.attributes.market_cap_usd === null) assert.ok(text.includes('market cap: tidak diketahui'));
});
