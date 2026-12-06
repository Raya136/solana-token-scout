// Structured facts: {id, value, unit, label, source:{callId, jsonPath}}.
// Reports are built from facts; the renderer inserts numbers ONLY from facts.
export class FactRegistry {
  constructor(lang = 'id') { this.facts = new Map(); this.n = 0; this.lang = lang; }
  add({ value, unit = '', label = '', callId, jsonPath, rounding = null }) {
    const id = `f${++this.n}`;
    const fact = { id, value, unit, label, source: { callId, jsonPath }, rounding };
    this.facts.set(id, fact);
    return fact;
  }
  get(id) { return this.facts.get(id); }
  all() { return [...this.facts.values()]; }
  // Render a fact's number as text (with declared rounding).
  text(fact) {
    if (fact.value === null || fact.value === undefined) return this.lang === 'en' ? 'unknown' : 'tidak diketahui';
    const v = Number(fact.value);
    if (Number.isNaN(v)) return String(fact.value);
    const r = fact.rounding;
    const s = r === null ? String(v) : v.toFixed(r);
    return fact.unit ? `${s} ${fact.unit}` : s;
  }
}

// Resolve a dotted jsonPath like data[0].attributes.reserve_in_usd
export function resolvePath(obj, jsonPath) {
  const parts = jsonPath.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let cur = obj;
  for (const p of parts) { if (cur == null) return undefined; cur = cur[p]; }
  return cur;
}
