import { describe, expect, it } from 'vitest';
import { addRule, describeRule, parseRuleValue, removeRule } from './fastening';

const rule = { catalogItemId: 'fastener.screw.3in', pattern: 'perJoint', value: 2 } as const;
describe('fastening rules', () => {
  it('adds to nothing and to an existing spec', () => {
    expect(addRule(undefined, rule)).toEqual({ rules: [rule] });
    expect(addRule({ rules: [rule] }, { ...rule, value: 3 }).rules).toHaveLength(2);
  });
  it('removes by position and leaves the original alone', () => {
    const spec = { rules: [rule, { ...rule, value: 5 }] };
    expect(removeRule(spec, 0).rules.map((r) => r.value)).toEqual([5]);
    expect(spec.rules).toHaveLength(2);
    expect(removeRule(undefined, 0)).toEqual({ rules: [] });
  });
  it('describes a rule in words', () => {
    expect(describeRule(rule, () => 'Deck screw 3in')).toBe('2 per joint · Deck screw 3in');
    expect(describeRule(rule, () => undefined)).toBe('2 per joint · fastener.screw.3in');
  });
  it.each([
    ['2', 2],
    [' 0.5 ', 0.5],
  ])('reads %j', (t, n) => expect(parseRuleValue(t)).toBe(n));
  it.each(['', 'x', '0', '-1'])('rejects %j', (t) => expect(parseRuleValue(t)).toBeNull());
});
