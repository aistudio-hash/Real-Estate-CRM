/** Report helpers: step-to-step conversion and CSV export. Pure functions. */
import type { FunnelStage } from './types';
import { STAGES } from './stages';

/** Each stage as a share of the one before it (the first stage is 100%). */
export function stepConversion(funnel: Record<FunnelStage, number>) {
  return STAGES.map((s, i) => {
    const prev = i === 0 ? funnel[s.id] : funnel[STAGES[i - 1].id];
    return { stage: s.id, label: s.label, count: funnel[s.id], pct: prev ? Math.round((funnel[s.id] / prev) * 1000) / 10 : 0 };
  });
}

/** RFC 4180 CSV: quotes fields with commas, quotes or line breaks; guards against spreadsheet formula injection. */
export function toCSV(rows: Record<string, string | number | undefined>[]) {
  if (!rows.length) return '';
  const cell = (v: string | number | undefined) => {
    let s = v === undefined ? '' : String(v);
    if (/^[=+\-@]/.test(s) && typeof v === 'string') s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const keys = Object.keys(rows[0]);
  return [keys.map(cell).join(','), ...rows.map((r) => keys.map((k) => cell(r[k])).join(','))].join('\r\n');
}
