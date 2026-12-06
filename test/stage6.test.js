import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scanPools } from '../src/scanner.js';
import { escapeHtml, sanitizeText } from '../src/sanitize.js';
import { buildReport, renderReport } from '../src/report.js';
import { buildEvidence, renderEvidence } from '../src/evidence.js';
import { FactRegistry, resolvePath } from '../src/facts.js';
import { validateNumbers } from '../src/validate.js';

const fx = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

test('rejection metrics are exclusive and sum to rejected count', () => {
  const pools = [...fx('new_pools.json').data, ...fx('trending_pools.json').data];
  const { rejected, metrics } = scanPools(pools);
  const sum = Object.values(metrics.byReason).reduce((s, n) => s + n, 0);
  assert.equal(sum, rejected.length);
  assert.equal(metrics.accepted + rejected.length, metrics.total);
});

test('web escape: token name with markup cannot break out (XSS)', () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const out = escapeHtml(sanitizeText(evil, 60));
  assert.ok(!out.includes('<img'));
  assert.ok(!out.includes('onerror=alert(1)>'));
});

test('validator coverage: report + evidence outputs (replay fixtures) all sourced', () => {
  const reg1 = new FactRegistry();
  const rep = buildReport({ pool: fx('pool.json').data, callId: 'replay-pool', registry: reg1 });
  assert.equal(validateNumbers(renderReport(rep, reg1), reg1.all()).ok, true);
  const reg2 = new FactRegistry();
  const ev = buildEvidence({ pool: fx('pool.json').data, ohlcv: fx('ohlcv.json'), trades: fx('trades.json'), callIds: { pool: 'replay-pool', ohlcv: 'replay-ohlcv', trades: 'replay-trades' }, registry: reg2 });
  assert.equal(validateNumbers(renderEvidence(ev, reg2), reg2.all()).ok, true);
});

test('traceability: every fact value matches its jsonPath in the fixture response', () => {
  const reg = new FactRegistry();
  const poolFx = fx('pool.json');
  const rep = buildReport({ pool: poolFx.data, callId: 'replay-pool', registry: reg });
  for (const f of reg.all()) {
    if (f.source.callId !== 'replay-pool') continue;
    if (f.source.jsonPath.startsWith('derived:')) continue;
    const actual = resolvePath(poolFx, f.source.jsonPath);
    assert.equal(String(actual ?? null), String(f.value ?? null), `${f.id} ${f.source.jsonPath}`);
  }
});
