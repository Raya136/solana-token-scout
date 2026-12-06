import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { sanitizeText, escapeHtml } from '../src/sanitize.js';
import { poolLabel, scanPools } from '../src/scanner.js';
import { buildReport, renderReport } from '../src/report.js';
import { FactRegistry } from '../src/facts.js';

const EVIL1 = '<img src=x onerror=alert(1)//';
const EVIL2 = '"><script>x</script>';
const mkPool = (name) => ({ attributes: { name, address: 'BGUfN3on8Jw8nWnGsTHQNcoErJ2gkWVYL18KDw5a2JgX', pool_created_at: '2026-12-05T00:00:00Z', reserve_in_usd: '5000', volume_usd: { h1: '10', h24: '500' }, fdv_usd: '1000', market_cap_usd: null, base_token_price_usd: '0.1', price_change_percentage: { h1: '1', h24: '2' }, transactions: { h24: { buys: 1, sells: 1 } }, locked_liquidity_percentage: '0' } });

test('xss: raw angle brackets stripped by sanitizeText', () => {
  for (const evil of [EVIL1, EVIL2]) {
    const out = sanitizeText(evil);
    assert.ok(!out.includes('<') && !out.includes('>'), `raw brackets survived: ${out}`);
    assert.ok(!out.includes('onerror=alert(1)//') || !out.includes('<'));
  }
});

test('xss: evil token names never raw in report/CLI-style output', () => {
  for (const evil of [EVIL1, EVIL2]) {
    const reg = new FactRegistry('en');
    const rep = buildReport({ pool: mkPool(evil), callId: 't', registry: reg, lang: 'en' });
    const text = renderReport(rep, reg, 'en');
    assert.ok(!text.includes('<img') && !text.includes('<script'), text);
    assert.ok(!poolLabel(mkPool(evil)).includes('<'));
    const esc = escapeHtml(poolLabel(mkPool(evil)));
    assert.ok(!esc.includes('<img') && !esc.includes('<script'));
  }
});

test('xss: web page uses no innerHTML for API text', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(!html.includes('innerHTML'), 'index.html must not use innerHTML');
  assert.ok(html.includes('textContent'));
});

test('privacy scanner fails closed', () => {
  const runScan = (env) => {
    try { execFileSync('node', ['scripts/privacy_scan.mjs'], { encoding: 'utf8', env: { ...process.env, ...env } }); return 0; }
    catch (e) { return e.status; }
  };
  assert.equal(runScan({ PRIVACY_TERMS_FILE: '' }), 1, 'unset env must fail');
  assert.equal(runScan({ PRIVACY_TERMS_FILE: '/nonexistent/terms.txt' }), 1, 'unreadable file must fail');
  execFileSync('sh', ['-c', 'printf "" > /tmp/empty_terms.txt']);
  assert.equal(runScan({ PRIVACY_TERMS_FILE: '/tmp/empty_terms.txt' }), 1, 'empty terms must fail');
});
