/** INR in Indian units: ₹84 L, ₹1.18 Cr. */
export function formatINR(value: number, opts: { compact?: boolean } = { compact: true }): string {
  if (!opts.compact) return '₹' + value.toLocaleString('en-IN');
  if (value >= 1e7) return '₹' + trim(value / 1e7) + ' Cr';
  if (value >= 1e5) return '₹' + trim(value / 1e5) + ' L';
  return '₹' + value.toLocaleString('en-IN');
}
export function formatINRRange(min?: number, max?: number): string {
  if (min == null && max == null) return '—';
  if (min == null) return 'up to ' + formatINR(max!);
  if (max == null || min === max) return formatINR(min);
  const unit = (v: number) => (v >= 1e7 ? 'Cr' : 'L');
  if (unit(min) === unit(max)) return formatINR(min).replace(/ (Cr|L)$/, '') + '–' + formatINR(max).replace('₹', '');
  return formatINR(min) + '–' + formatINR(max).replace('₹', '');
}
export const formatCount = (n: number) => n.toLocaleString('en-IN');
const trim = (n: number) => (Math.round(n * 100) / 100).toString();
export const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

const IST = 'Asia/Kolkata';
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: IST }); // YYYY-MM-DD in IST
/** Timeline time in IST: "Today, 09:30", "Yesterday, 18:20", "8 Dec, 19:42". */
export function formatWhen(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
  const yesterday = new Date(now.getTime() - 864e5);
  if (dayKey(d) === dayKey(now)) return `Today, ${time}`;
  if (dayKey(d) === dayKey(yesterday)) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short' })}, ${time}`;
}
/** Today's date in IST as YYYY-MM-DD, for due-date comparisons. */
export const todayIST = (now: Date = new Date()) => dayKey(now);
/** With the year, for days that may be long ago. */
export const formatDay = (ymd: string) => new Date(ymd + 'T12:00:00+05:30').toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });
export const formatDue = (ymd: string) => new Date(ymd + 'T12:00:00+05:30').toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short' });
