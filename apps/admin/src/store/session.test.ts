import { describe, expect, it } from 'vitest';
import { actsAsBusinessAdmin } from './session';

const person = (role: 'super_admin' | 'business_admin' | 'sales_manager') => ({ userId: 'u', name: 'U', email: 'u@x', role, businessId: null, issuedAt: '', simulated: false });

describe('who may make business-admin changes', () => {
  it('the business admin, and a Super Admin only while acting', () => {
    expect(actsAsBusinessAdmin({ session: person('business_admin'), actingUntil: null })).toBe(true);
    expect(actsAsBusinessAdmin({ session: person('sales_manager'), actingUntil: null })).toBe(false);
    expect(actsAsBusinessAdmin({ session: person('super_admin'), actingUntil: null })).toBe(false);
    expect(actsAsBusinessAdmin({ session: person('super_admin'), actingUntil: '2026-12-12T10:00:00Z' }, Date.parse('2026-12-12T09:30:00Z'))).toBe(true);
    expect(actsAsBusinessAdmin({ session: person('super_admin'), actingUntil: '2026-12-12T10:00:00Z' }, Date.parse('2026-12-12T10:01:00Z'))).toBe(false);
  });
});
