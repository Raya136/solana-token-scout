import { TraceLog } from './trace.js';

const BASE = 'https://pro-api.coingecko.com/api/v3';

// CoinGecko client with: trace, TTL cache, in-flight dedupe, exponential
// backoff honoring 429/Retry-After, and a per-run credit budget.
// The API key is read from env and never logged, traced, or put in errors.
export class CoinGeckoClient {
  constructor({ apiKey = process.env.COINGECKO_API_KEY, budget = 100, trace = new TraceLog(), fetchImpl = fetch } = {}) {
    if (!apiKey) throw new Error('COINGECKO_API_KEY missing (set it in .env)');
    this.apiKey = apiKey;
    this.budget = budget;
    this.used = 0;
    this.trace = trace;
    this.fetchImpl = fetchImpl;
    this.cache = new Map(); // url -> {at, ttl, data}
    this.inflight = new Map();
  }

  async get(path, { ttlMs = 60_000 } = {}) {
    const url = BASE + path;
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < hit.ttl) return { data: hit.data, call: hit.call, cached: true };
    if (this.inflight.has(url)) return this.inflight.get(url);
    const p = this.#fetchWithBackoff(url, path, ttlMs);
    this.inflight.set(url, p);
    try { return await p; } finally { this.inflight.delete(url); }
  }

  async #fetchWithBackoff(url, path, ttlMs) {
    if (this.used >= this.budget) throw new Error(`credit budget exhausted (${this.budget} calls this run)`);
    let delay = 500;
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await this.fetchImpl(url, { headers: { 'x-cg-pro-api-key': this.apiKey } });
      const text = await res.text();
      this.used++;
      const call = this.trace.record({ endpoint: path, status: res.status, bodyText: text });
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after')) || delay / 1000;
        await sleep(retryAfter * 1000);
        delay *= 2;
        continue;
      }
      if (!res.ok) throw new Error(`CoinGecko ${path} -> HTTP ${res.status}`);
      const data = JSON.parse(text);
      this.cache.set(url, { at: Date.now(), ttl: ttlMs, data, call });
      return { data, call, cached: false };
    }
    throw new Error(`CoinGecko ${path} -> HTTP 429 after retries (stopped, waiting is required)`);
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
