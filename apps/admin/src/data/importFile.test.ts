import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, toRows } from './importFile';

describe('lead file import', () => {
  it('reads Meta\'s Leads Center export: UTF-16, tab separated, p:+91 phones', () => {
    const text = 'id\tcreated_time\tfull_name\tphone_number\temail\n1\t2026-12-14\tRavi Kumar\tp:+919812345678\travi@example.com\n';
    const bytes = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...text].map((c) => c.charCodeAt(0))).buffer)]);
    expect(toRows(parseCsv(decodeCsv(bytes)))).toEqual({ missing: [], rows: [{ name: 'Ravi Kumar', phone: 'p:+919812345678', email: 'ravi@example.com' }] });
  });
  it('reads a hand-made sheet with quotes, first and last names, and skips empty lines', () => {
    const csv = 'First Name,Last Name,Mobile Number,Remarks\r\nAsha,Rao,98765 00001,"Wants 2 BHK, near ""station"""\r\n,,,\r\n';
    expect(toRows(parseCsv(csv)).rows).toEqual([{ name: 'Asha Rao', phone: '98765 00001', message: 'Wants 2 BHK, near "station"' }]);
  });
  it.each(['Mobile No.', 'Phone No.', 'Contact No.', 'WhatsApp No.', 'Mob No', 'Mob. No.'])('finds the number under "%s"', (header) => {
    expect(toRows([['Name', header], ['Asha', '98765 00001']])).toEqual({ missing: [], rows: [{ name: 'Asha', phone: '98765 00001' }] });
  });
  it('says which needed column is missing', () => {
    expect(toRows([['Name', 'City'], ['Asha', 'Pune']]).missing).toEqual(['phone']);
  });
  it('reads Excel rows that come as numbers', () => {
    expect(toRows([['Name', 'Phone'], ['Asha', 9876500001]]).rows).toEqual([{ name: 'Asha', phone: '9876500001' }]);
  });
});
