/** Indian mobile numbers: what the lead form accepts (see `indianMobile` in schemas.ts), plus a bare 91 prefix. */
export function toE164(input: string): string | null {
  const m = input.replace(/[\s-]/g, '').match(/^(?:\+?91)?([6-9]\d{9})$/);
  return m ? `+91${m[1]}` : null;
}

/** The masked form the screens show: first two and last four digits. */
export function maskPhone(e164: string): string {
  const d = e164.slice(-10);
  return `+91 ${d.slice(0, 2)}•• ••${d.slice(-4)}`;
}
