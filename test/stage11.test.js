import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEvidence, renderEvidence } from '../src/evidence.js';
import { FactRegistry } from '../src/facts.js';

const base = (reserve, volH1 = '10') => ({ attributes: { name: 'X / SOL', pool_created_at: '2026-12-04T00:00:00Z', reserve_in_usd: reserve, volume_usd: { h1: volH1, h24: '10' }, price_change_percentage: { m5: '0', h1: '0', h6: '0', h24: '0' } } });

test('noise threshold: reserve change < 5% labeled fluctuation, not a finding', () => {
  const reg = new FactRegistry();
  const ev = buildEvidence({ pool: base('83.08'), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] }, callIds: { pool: 'p2', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T05:16:00Z', prevLiquidity: { value: 82.19 } }, registry: reg });
  assert.match(renderEvidence(ev, reg), /dalam batas fluktuasi/);
  const reg2 = new FactRegistry();
  const ev2 = buildEvidence({ pool: base('83.08'), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] }, callIds: { pool: 'p2', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T05:16:00Z', prevLiquidity: { value: 2018.34 } }, registry: reg2 });
  assert.doesNotMatch(renderEvidence(ev2, reg2), /dalam batas fluktuasi/);
});

test('no recorded trades in last hour is stated, not a bare 0.00%', () => {
  const reg = new FactRegistry();
  const ev = buildEvidence({ pool: base('83.08', '0'), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] }, callIds: { pool: 'p', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T05:16:00Z' }, registry: reg });
  assert.match(renderEvidence(ev, reg), /volume 1 jam adalah nol/);
});

test('pair derived facts name both observation callIds', () => {
  const reg = new FactRegistry();
  buildEvidence({ pool: base('82.08'), ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] }, registry: reg,
    callIds: { pool: 'obs2', ohlcv: 'obs2', trades: 'obs2', observedAt: '2026-12-05T12:00:00Z',
      prevLiquidity: { value: 2000, callId: 'obs1' } } });
  const derived = reg.all().filter(f => f.source.jsonPath.startsWith('derived:') && f.source.jsonPath.includes('reserve_in_usd@'));
  assert.equal(derived.length, 2);
  for (const f of derived) assert.ok(f.source.jsonPath.includes('@obs2') && f.source.jsonPath.includes('@obs1'), f.source.jsonPath);
});
