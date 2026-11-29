import type { FasteningSpec } from '@homecad/core';

export type FasteningRule = FasteningSpec['rules'][number];
export const PATTERNS: ReadonlyArray<{
  id: FasteningRule['pattern'];
  label: string;
  unit: string;
}> = [
  { id: 'perInch', label: 'per inch of length', unit: 'per in' },
  { id: 'perJoint', label: 'per joint', unit: 'per joint' },
  { id: 'perSqFt', label: 'per square foot', unit: 'per sq ft' },
  { id: 'count', label: 'a fixed number', unit: 'in all' },
];

export const addRule = (spec: FasteningSpec | undefined, rule: FasteningRule): FasteningSpec => ({
  rules: [...(spec?.rules ?? []), rule],
});

export const removeRule = (spec: FasteningSpec | undefined, index: number): FasteningSpec => ({
  rules: (spec?.rules ?? []).filter((_, i) => i !== index),
});

/** "2 per joint · Deck screw 3in" for the list of rules. */
export function describeRule(
  rule: FasteningRule,
  nameOf: (id: string) => string | undefined,
): string {
  const p = PATTERNS.find((x) => x.id === rule.pattern);
  return `${rule.value} ${p?.unit ?? rule.pattern} · ${nameOf(rule.catalogItemId) ?? rule.catalogItemId}`;
}

/** A positive number from text, or `null`. */
export function parseRuleValue(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() !== '' && Number.isFinite(n) && n > 0 ? n : null;
}
