import { describe, expect, it } from 'vitest';
import { businessSchema, projectSchema, resetSchema, signInSchema } from './schemas';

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
