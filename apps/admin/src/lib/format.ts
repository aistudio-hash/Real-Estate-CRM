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
