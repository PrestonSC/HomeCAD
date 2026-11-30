import type { Command } from '@homecad/core';
import { describe, expect, it } from 'vitest';
import { inOption } from './options';

const create: Command = {
  type: 'assembly.create',
  payload: { assembly: { id: 'a', type: 'deck' } },
};
const part: Command = { type: 'part.create', payload: { part: { id: 'p' } } };
const other: Command = { type: 'assembly.updateParams', payload: { id: 'a', patch: {} } };

describe('inOption', () => {
  it('puts new assemblies and parts in the option', () => {
    const [a, p] = inOption([create, part], 'opt1') as Command[];
    expect((a!.payload as { assembly: { optionId: string } }).assembly.optionId).toBe('opt1');
    expect((p!.payload as { part: { optionId: string } }).part.optionId).toBe('opt1');
  });
  it('leaves other commands alone, and everything alone when not working in an option', () => {
    expect(inOption([other], 'opt1')[0]).toBe(other);
    expect(inOption([create], null)[0]).toBe(create);
  });
});
