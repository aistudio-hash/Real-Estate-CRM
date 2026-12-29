/**
 * Reads a lead file in the browser: CSV (comma, semicolon or tab; UTF-8 or the UTF-16 that Meta's Leads Center exports),
 * Excel (.xlsx) or a Google Sheet downloaded as either. Columns are found by their header, so Meta's own export
 * (full_name, phone_number, email, ...) and hand-made sheets (Name, Mobile, ...) both work. Nothing leaves the browser here.
 */
export interface ImportRow { name?: string; phone?: string; email?: string; project?: string; message?: string }
export type ImportField = keyof ImportRow;

/** Column names as norm() leaves them; the Google Sheets script (sheetScript.ts) uses the same list. */
export const HEADERS: Record<ImportField, string[]> = {
  name: ['full name', 'fullname', 'name', 'customer name', 'lead name', 'client name'],
  phone: ['phone number', 'phone', 'phone no', 'mobile', 'mobile number', 'mobile no', 'mob no', 'contact', 'contact number', 'contact no', 'whatsapp', 'whatsapp number', 'whatsapp no'],
  email: ['email', 'email address', 'e mail'],
  project: ['project', 'project name', 'property'],
  message: ['message', 'notes', 'note', 'remarks', 'comments', 'requirement', 'requirements'],
};
export const norm = (h: string) => h.toLowerCase().replace(/[_\-.:]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Which column holds each field, by header; -1 when the file has none. First/last name columns are joined. */
export function mapHeader(header: string[]): Record<ImportField, number> & { first: number; last: number } {
  const h = header.map((x) => norm(String(x ?? '')));
  const find = (names: string[]) => h.findIndex((x) => names.includes(x));
  return {
    name: find(HEADERS.name), phone: find(HEADERS.phone), email: find(HEADERS.email), project: find(HEADERS.project), message: find(HEADERS.message),
    first: find(['first name', 'firstname']), last: find(['last name', 'lastname', 'surname']),
  };
}

export function toRows(table: unknown[][]): { rows: ImportRow[]; missing: ('name' | 'phone')[] } {
  const [header = [], ...body] = table;
  const m = mapHeader(header.map(String));
  const cell = (r: unknown[], i: number) => (i < 0 || r[i] === null || r[i] === undefined ? undefined : String(r[i]).trim() || undefined);
  const missing = ([['name', m.name >= 0 || m.first >= 0], ['phone', m.phone >= 0]] as const).filter(([, ok]) => !ok).map(([f]) => f);
  const rows = body.filter((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== '')).map((r) => {
    const out: ImportRow = { name: cell(r, m.name) ?? ([cell(r, m.first), cell(r, m.last)].filter(Boolean).join(' ') || undefined),
      phone: cell(r, m.phone), email: cell(r, m.email), project: cell(r, m.project), message: cell(r, m.message) };
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as ImportRow;
  });
  return { rows, missing };
}

/** A small CSV reader: quoted cells, doubled quotes, line breaks inside quotes; the separator is guessed from the header line. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const first = t.slice(0, t.search(/\r?\n/) >>> 0);
  const sep = [',', '\t', ';'].sort((a, b) => first.split(b).length - first.split(a).length)[0]!;
  const out: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (quoted) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out;
}

/** Text of a CSV file: UTF-16 (Meta's export, with its byte-order mark) or UTF-8. */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  return new TextDecoder('utf-8').decode(bytes);
}

/** The cells of a CSV or Excel file, header row included. */
export async function readTable(file: File): Promise<unknown[][]> {
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');  // loaded only when someone imports a spreadsheet
    return readSheet(file);
  }
  if (/\.(csv|tsv|txt)$/i.test(file.name)) return parseCsv(decodeCsv(new Uint8Array(await file.arrayBuffer())));
  throw new Error('Choose a .csv or .xlsx file. For a Google Sheet: File, then Download, then CSV or Microsoft Excel.');
}
export const readLeadFile = async (file: File) => toRows(await readTable(file));
