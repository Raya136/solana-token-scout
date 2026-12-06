import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEvidence, renderEvidence } from '../src/evidence.js';
import { FactRegistry } from '../src/facts.js';

test('liquidity retention between own observations (two traced values)', () => {
  const reg = new FactRegistry();
  const pool = { attributes: { name: 'X / SOL', pool_created_at: '2026-12-04T00:00:00Z', reserve_in_usd: '83.08', volume_usd: { h1: '10', h24: '10' }, price_change_percentage: { m5: '0', h1: '-93.47', h6: '0', h24: '0' } } };
  const ev = buildEvidence({ pool, ohlcv: { data: { attributes: { ohlcv_list: [] } } }, trades: { data: [] }, callIds: { pool: 'obs-1216', ohlcv: 'o', trades: 't', observedAt: '2026-12-05T05:16:00Z', prevLiquidity: { value: 2018.3381, callId: 'obs-1158' } }, registry: reg });
  const text = renderEvidence(ev, reg);
  assert.match(text, /perubahan likuiditas antara dua pengamatan: -95\.88 %/);
  const f = reg.all().find(x => x.label === 'perubahan likuiditas antara dua pengamatan');
  assert.equal(f.source.callId, 'obs-1216');
});
