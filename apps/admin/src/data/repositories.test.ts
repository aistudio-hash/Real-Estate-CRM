import { describe, expect, it } from 'vitest';
import { createMockRepositories } from './repositories';
import { DEMO_MFA_CODE, DEMO_PASSWORD, DEMO_RECOVERY_CODES } from './mock/platform';

const fresh = () => createMockRepositories({ latency: 0 });

describe('auth (simulated)', () => {
  it('rejects a wrong password without revealing whether the account exists', async () => {
    const r = fresh();
    await expect(r.auth.signIn({ email: 'owner@fms.demo', password: 'nope' })).rejects.toThrow(/don’t match/);
    await expect(r.auth.signIn({ email: 'nobody@x.demo', password: 'nope' })).rejects.toThrow(/don’t match/);
  });
  it('requires MFA for MFA users, then issues a session', async () => {
    const r = fresh();
    const res = await r.auth.signIn({ email: 'owner@fms.demo', password: DEMO_PASSWORD });
    expect(res.kind).toBe('mfa_required');
    if (res.kind !== 'mfa_required') return;
    await expect(r.auth.verifyMfa(res.challengeId, '000000')).rejects.toMatchObject({ field: 'code' });
    const s = await r.auth.verifyMfa(res.challengeId, DEMO_MFA_CODE);
    expect(s).toMatchObject({ role: 'super_admin', simulated: true });
  });
  it('signs in directly when MFA is off', async () => {
    const res = await fresh().auth.signIn({ email: 'siddharth@sahyadri.demo', password: DEMO_PASSWORD });
    expect(res.kind).toBe('signed_in');
  });
  it('accepts each recovery code only once', async () => {
    const r = fresh();
    const a = await r.auth.signIn({ email: 'kavya@sahyadri.demo', password: DEMO_PASSWORD });
    if (a.kind !== 'mfa_required') throw new Error('expected MFA');
    await r.auth.useRecoveryCode(a.challengeId, DEMO_RECOVERY_CODES[0].toLowerCase());
    const b = await r.auth.signIn({ email: 'kavya@sahyadri.demo', password: DEMO_PASSWORD });
    if (b.kind !== 'mfa_required') throw new Error('expected MFA');
    await expect(r.auth.useRecoveryCode(b.challengeId, DEMO_RECOVERY_CODES[0])).rejects.toThrow(/already been used/);
  });
});

describe('businesses', () => {
  it('suspending a business blocks its users from signing in and is audited', async () => {
    const r = fresh();
    await r.businesses.setStatus('b1', 'suspended', 'Test reason');
    await expect(r.auth.signIn({ email: 'siddharth@sahyadri.demo', password: DEMO_PASSWORD })).rejects.toThrow(/suspended/);
    const [latest] = await r.platform.audit();
    expect(latest).toMatchObject({ action: 'Suspended business', target: 'Sahyadri Developers', severity: 'critical' });
  });
  it('rejects duplicate business names with a field error', async () => {
    const r = fresh();
    await expect(r.businesses.create({ name: 'sahyadri developers', legalName: 'X Ltd', city: 'Pune', plan: 'Growth', ownerName: 'A B', ownerEmail: 'a@b.co', ownerPhone: '9876543210', languages: ['Hindi'] }))
      .rejects.toMatchObject({ field: 'name' });
  });
});

describe('projects', () => {
  it('creates a project with prices converted from lakh and full availability', async () => {
    const r = fresh();
    const p = await r.projects.create({ name: 'Test Towers', status: 'selling', reraId: 'P1234567', possession: 'Jun 2029', locality: 'Ulwe', city: 'Navi Mumbai', pincode: '410206', unitTypes: [{ configuration: '1 BHK', carpetSqft: 450, priceLakh: 48.5, total: 20 }] }, 'b1');
    expect(p.startingPrice).toBe(4_850_000);
    expect(p.unitTypes[0]).toMatchObject({ total: 20, available: 20 });
    expect((await r.projects.listDetailed('b1')).some((x) => x.id === p.id)).toBe(true);
  });
});
