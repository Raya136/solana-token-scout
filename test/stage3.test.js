import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildEvidence, renderEvidence } from '../src/evidence.js';
import { FactRegistry } from '../src/facts.js';
import { validateNumbers } from '../src/validate.js';

const fx = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

test('evidence: honest with 1-row OHLCV (new pool), all numbers sourced', () => {
  const reg = new FactRegistry();
  const ev = buildEvidence({
    pool: fx('pool.json').data, ohlcv: fx('ohlcv.json'), trades: fx('trades.json'),
    callIds: { pool: 'c-pool', ohlcv: 'c-ohlcv', trades: 'c-trades' }, registry: reg,
  });
  const text = renderEvidence(ev, reg);
  assert.ok(text.includes('belum cukup'));
  assert.ok(text.includes('tidak dapat dipastikan'));
  const v = validateNumbers(text, reg.all());
  assert.equal(v.ok, true, `unsourced: ${v.unsourced}`);
});

test('evidence: multi-candle timeline computes move + volume ratio', () => {
  const reg = new FactRegistry();
  const pool = structuredClone(fx('pool.json').data);
  pool.attributes.price_change_percentage.h1 = '30';
  const ohlcv = { data: { attributes: { ohlcv_list: [
    [1796400000, 1, 1, 1, 1, 100],
    [1796403600, 1, 1.1, 1, 1.1, 100],
    [1796407200, 1.1, 1.3, 1.1, 1.3, 300],
  ] } } };
  const trades = { data: [
    { attributes: { kind: 'buy' } }, { attributes: { kind: 'buy' } }, { attributes: { kind: 'sell' } },
  ] };
  const ev = buildEvidence({ pool, ohlcv, trades, callIds: { pool: 'c1', ohlcv: 'c2', trades: 'c3' }, registry: reg });
  const text = renderEvidence(ev, reg);
  assert.ok(text.includes('30.00 %') || text.includes('30 %') || text.includes('30.00'));
  assert.ok(ev.hypotheses.length >= 1 && ev.hypotheses[0].startsWith('hipotesis'));
  const v = validateNumbers(text, reg.all());
  assert.equal(v.ok, true, `unsourced: ${v.unsourced}`);
});
