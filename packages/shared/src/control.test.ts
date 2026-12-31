import { describe, expect, it } from 'vitest';
import { contrast, featureOpen, featureRuleSchema, linkName, requestReplySchema, stageOf, textOn, type FeatureRule } from './control';

describe('feature switches', () => {
  const rules: FeatureRule[] = [{ feature: 'ai_calling', rollout: 'chosen', clientIds: ['b1'] }, { feature: 'inbox', rollout: 'amuwa', clientIds: [] }];
  it('closes every address of a feature for a client without it, and nothing else', () => {
    expect(featureOpen(rules, '/ai-calling/calls/c1', 'b1', false)).toBe(true);
    expect(featureOpen(rules, '/ai-calling/calls/c1', 'b2', false)).toBe(false);
    expect(featureOpen(rules, '/ai-calling', 'b2', true)).toBe(false); // Amuwa sees what that client sees
    expect(featureOpen(rules, '/ai-calling-notes', 'b2', false)).toBe(true);
    expect(featureOpen(rules, '/leads', 'b2', false)).toBe(true);
  });
  it('shows "Amuwa only" to Amuwa, and closes nothing without rules', () => {
    expect([featureOpen(rules, '/inbox', 'b1', false), featureOpen(rules, '/inbox', 'b1', true)]).toEqual([false, true]);
    expect(featureOpen(undefined, '/inbox', 'b1', false)).toBe(true);
    expect(featureRuleSchema.safeParse({ rollout: 'chosen', clientIds: [] }).success).toBe(false);
  });
});
describe('client requests', () => {
  it('follows the task once there is one, also when it is opened again', () => {
    expect([stageOf('price', undefined), stageOf('new', 'review'), stageOf('new', 'done'), stageOf('new', 'doing')]).toEqual(['price', 'working', 'done', 'working']);
  });
  it('needs a price to ask for one, and a reason to decline', () => {
    const reply = { price: null, reply: '', assigneeId: null };
    expect((['accept', 'price', 'decline'] as const).map((answer) => requestReplySchema.safeParse({ ...reply, answer }).success)).toEqual([true, false, false]);
  });
});
describe('a client’s look', () => {
  it('keeps letters readable on any colour', () => {
    expect([textOn('#ffe100'), textOn('#0b1f4b')]).toEqual(['#17181d', '#ffffff']);
    for (let i = 0; i < 4096; i += 7) { const c = `#${[...i.toString(16).padStart(3, '0')].map((x) => x + x).join('')}`; expect(contrast(c, textOn(c))).toBeGreaterThan(4); }
  });
  it('makes a link from the name', () => expect(linkName('  D. K. Homes & Sons ')).toBe('d-k-homes-sons'));
});
