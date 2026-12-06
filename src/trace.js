import { createHash, randomUUID } from 'node:crypto';

// Call trace: every CoinGecko request is recorded WITHOUT the API key.
export class TraceLog {
  constructor() { this.calls = []; }
  record({ endpoint, params = {}, status, bodyText = '', startedAt = new Date().toISOString() }) {
    const call = {
      callId: randomUUID(),
      endpoint,
      params,
      startedAt,
      status,
      responseHash: createHash('sha256').update(bodyText).digest('hex'),
      summary: summarize(bodyText),
    };
    this.calls.push(call);
    return call;
  }
  byId(callId) { return this.calls.find(c => c.callId === callId); }
}

function summarize(bodyText) {
  try {
    const d = JSON.parse(bodyText);
    if (Array.isArray(d.data)) return `${d.data.length} items`;
    if (d.top_gainers) return `${d.top_gainers.length} gainers, ${(d.top_losers || []).length} losers`;
    if (d.data && typeof d.data === 'object') return `1 item (${d.data.type || 'object'})`;
    return 'object';
  } catch { return 'non-json'; }
}
