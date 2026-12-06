import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CoinGeckoClient } from '../src/client.js';

// Budget test with fake fetch + fake clock: client must stop at budget.
test('client enforces per-run credit budget (fake fetch)', async () => {
  let calls = 0;
  const fakeFetch = async () => { calls++; return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"data":[]}' }; };
  const c = new CoinGeckoClient({ apiKey: 'test', budget: 3, fetchImpl: fakeFetch });
  await c.get('/a'); await c.get('/b'); await c.get('/c');
  await assert.rejects(() => c.get('/d'), /budget exhausted/);
  assert.equal(calls, 3);
});

test('client caches within TTL and dedupes in-flight (fake clock)', async () => {
  let calls = 0;
  const fakeFetch = async () => { calls++; return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{"data":[1]}' }; };
  const c = new CoinGeckoClient({ apiKey: 'test', budget: 10, fetchImpl: fakeFetch });
  const [r1, r2] = await Promise.all([c.get('/x'), c.get('/x')]);
  assert.equal(calls, 1);
  const r3 = await c.get('/x');
  assert.equal(r3.cached, true);
  assert.equal(calls, 1);
});

test('client stops after 429 retries (fake fetch)', async () => {
  const fakeFetch = async () => ({ ok: false, status: 429, headers: { get: () => '0' }, text: async () => '{}' });
  const c = new CoinGeckoClient({ apiKey: 'test', budget: 10, fetchImpl: fakeFetch });
  await assert.rejects(() => c.get('/y'), /429/);
});
