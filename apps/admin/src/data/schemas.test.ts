import { describe, expect, it } from 'vitest';
import { businessSchema, enquirySchema, leadEditSchema, projectSchema, resaleSchema, resaleTitle, resetSchema, signInSchema, taskSchema, visitSchema } from './schemas';

describe('signInSchema', () => {
  it('requires a valid email and a password', () => {
    const r = signInSchema.safeParse({ email: 'not-an-email', password: '' });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(['email', 'password']);
  });
});

describe('resetSchema', () => {
  it('enforces the password rules and matching confirmation', () => {
    expect(resetSchema.safeParse({ password: 'short', confirm: 'short' }).success).toBe(false);
    const mismatch = resetSchema.safeParse({ password: 'Longenough1', confirm: 'Longenough2' });
    expect(mismatch.error?.issues[0].path).toEqual(['confirm']);
    expect(resetSchema.safeParse({ password: 'Longenough1', confirm: 'Longenough1' }).success).toBe(true);
  });
});

describe('businessSchema', () => {
  const valid = { name: 'Test Realty', legalName: 'Test Realty LLP', city: 'Pune', plan: 'Growth', ownerName: 'A B', ownerEmail: 'a@b.co', ownerPhone: '9876543210', languages: ['Hindi'] };
  it('accepts Indian mobile numbers with or without +91', () => {
    expect(businessSchema.safeParse(valid).success).toBe(true);
    expect(businessSchema.safeParse({ ...valid, ownerPhone: '+91 9876543210' }).success).toBe(true);
    expect(businessSchema.safeParse({ ...valid, ownerPhone: '1234567890' }).success).toBe(false);
  });
  it('needs at least one language', () => {
    expect(businessSchema.safeParse({ ...valid, languages: [] }).success).toBe(false);
  });
});

describe('projectSchema', () => {
  const valid = { name: 'Kharghar Hills', status: 'pre_launch', reraId: 'Applied', possession: 'Dec 2028', locality: 'Sector 5', city: 'Navi Mumbai', pincode: '410210', unitTypes: [{ configuration: '2 BHK', carpetSqft: 700, priceLakh: 75, total: 50 }] };
  it('accepts a complete project', () => expect(projectSchema.safeParse(valid).success).toBe(true));
  it('rejects a bad possession format and PIN code', () => {
    const r = projectSchema.safeParse({ ...valid, possession: '2028-12', pincode: '0123' });
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(['pincode', 'possession']);
  });
  it('treats prices as lakh (minimum ₹5 L)', () => {
    expect(projectSchema.safeParse({ ...valid, unitTypes: [{ ...valid.unitTypes[0], priceLakh: 2 }] }).success).toBe(false);
  });
});

describe('dates a person picks', () => {
  const visit = { leadId: 'l1', projectId: 'p1', time: '11:00' };
  const problem = (date: string) => visitSchema.safeParse({ ...visit, date }).error?.issues.map((i) => [i.path[0], i.message])[0];
  const inDays = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  it('must exist in the calendar', () => {
    for (const date of ['2026-02-31', '2027-02-29', '2026-13-01', '', 'tomorrow']) expect(problem(date), date).toEqual(['date', 'Pick a date']);
    expect(taskSchema.safeParse({ title: 'Call back', due: '2026-02-31' }).error?.issues[0]).toMatchObject({ path: ['due'], message: 'Pick a date' });
    expect(taskSchema.safeParse({ title: 'Call back', due: '2028-02-29' }).success).toBe(true);
    expect(enquirySchema.safeParse({ name: 'A B', phone: '98765 43210', configuration: '2 BHK', wantsVisit: true, visitDate: '2026-02-31', visitTime: '11:00', consent: true }).success).toBe(false);
  });
  it('for a visit is at most a year ahead', () => {
    expect(problem(inDays(1))).toBeUndefined();
    expect(problem(inDays(364))).toBeUndefined();
    for (const date of [inDays(367), '2099-01-01']) expect(problem(date), date).toEqual(['date', 'Pick a date within the next year']);
  });
});

describe('property type', () => {
  it('is a short text', () => {
    const lead = { customerName: 'Farhan Qureshi', language: 'Hindi', projectId: 'p1', source: 'Walk-in', ownerId: '' };
    expect(leadEditSchema.safeParse({ ...lead, propertyType: 'x'.repeat(80) }).success).toBe(true);
    expect(leadEditSchema.safeParse({ ...lead, propertyType: 'x'.repeat(5000) }).error?.issues[0]).toMatchObject({ path: ['propertyType'], message: 'Keep the property type under 80 characters' });
  });
});

describe('resaleSchema', () => {
  const flat = { configuration: '2 BHK', building: 'Sai Heights', name: '2 BHK resale, Sai Heights', areaSqft: 690, floor: '7', condition: 'vacant', locality: 'Kharghar', city: 'Navi Mumbai', pincode: '410210', priceLakh: 82, ownerName: 'Mahesh Patil', ownerPhone: '98000 00101', ownerNote: '' };
  const fields = (over: object) => resaleSchema.safeParse({ ...flat, ...over }).error?.issues.map((i) => i.path[0]) ?? [];
  it('takes a flat, a plot without a building, and a small cheap shop', () => {
    expect(fields({})).toEqual([]);
    expect(fields({ configuration: 'Plot', building: '' })).toEqual([]);
    expect(fields({ configuration: 'Shop', areaSqft: 60, priceLakh: 1 })).toEqual([]);
  });
  it('asks for the building of anything but a plot, already while the other steps are empty', () => {
    expect(fields({ building: '' })).toEqual(['building']);
    expect(fields({ building: '', locality: '', ownerName: '' })).toContain('building');
  });
  it('needs the owner, an Indian mobile number and a price', () => {
    expect(fields({ ownerName: '', ownerPhone: '12', priceLakh: Number.NaN }).sort()).toEqual(['ownerName', 'ownerPhone', 'priceLakh']);
  });
  it('suggests a title from the type and the building, or the locality for a plot, within 60 characters', () => {
    expect(resaleTitle('2 BHK', ' Sai Heights ', 'Kharghar')).toBe('2 BHK resale, Sai Heights');
    expect(resaleTitle('Plot', '', 'Ulwe')).toBe('Plot resale, Ulwe');
    expect(resaleTitle('2 BHK', 'x'.repeat(80), '').length).toBeLessThanOrEqual(60);
  });
});
