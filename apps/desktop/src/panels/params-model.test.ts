import { createDefaultRegistry } from '@homecad/assemblies';
import { describe, expect, it } from 'vitest';
import { leavesOf, pathLength, patchFor, rectOutline, rectSize } from './params-model';

const reg = createDefaultRegistry();
const deck = reg.get('deck')!;
const defaults = deck.defaults({
  settings: { defaults: { joistSpacing: 406.4, frostDepth: 914.4 } } as never,
  catalog: { get: () => undefined },
});

describe('params model', () => {
  const leaves = leavesOf(deck.paramsSchema, defaults);
  const at = (p: string) => leaves.find((l) => l.path.join('.') === p);

  it('finds the editable values of a deck, with defaults filled in', () => {
    expect(at('height')).toMatchObject({ kind: 'length', label: 'Height', value: 914.4 });
    expect(at('joists.spacing')).toMatchObject({
      kind: 'length',
      label: 'Joists spacing',
      value: 406.4,
    });
    expect(at('joists.item')).toMatchObject({ kind: 'item', value: 'pt-lumber.gc.2x8' });
    expect(at('joists.hangers')).toMatchObject({ kind: 'bool', value: true });
    expect(at('beams.plies')).toMatchObject({ kind: 'number', value: 2 });
    expect(at('decking.pattern')).toMatchObject({
      kind: 'select',
      options: ['parallel', 'diagonal45', 'pictureFrame'],
    });
  });

  it('follows a union by its kind and offers the kinds', () => {
    expect(at('attachment.kind')).toMatchObject({
      kind: 'select',
      options: ['ledger', 'freestanding'],
      value: 'ledger',
    });
    expect(at('attachment.edgeIndex')).toMatchObject({ kind: 'number' });
    expect(at('attachment.joistAngle')).toBeUndefined();
    const free = leavesOf(deck.paramsSchema, {
      ...(defaults as object),
      attachment: { kind: 'freestanding', joistAngle: Math.PI / 2 },
    });
    expect(free.find((l) => l.path.join('.') === 'attachment.joistAngle')).toMatchObject({
      kind: 'angle',
    });
  });

  it('leaves out shapes and lists, which have their own editors', () => {
    expect(at('outline')).toBeUndefined();
    const fence = reg.get('fence')!;
    const f = leavesOf(
      fence.paramsSchema,
      fence.defaults({ settings: {} as never, catalog: { get: () => undefined } }),
    );
    expect(f.find((l) => l.path[0] === 'path' || l.path[0] === 'gates')).toBeUndefined();
    expect(f.find((l) => l.path.join('.') === 'style')).toMatchObject({ kind: 'select' });
  });

  it('makes a patch that changes one value and keeps the rest of its group', () => {
    const params = { joists: { item: 'x', spacing: 400, hangers: true }, height: 5 };
    expect(patchFor(params, ['height'], 6)).toEqual({ height: 6 });
    expect(patchFor(params, ['joists', 'spacing'], 300)).toEqual({
      joists: { item: 'x', spacing: 300, hangers: true },
    });
    expect(params.joists.spacing).toBe(400);
  });

  it('reads and writes rectangles and path lengths', () => {
    expect(rectSize(rectOutline(10, 20, 300, 400))).toEqual({ w: 300, h: 400, x0: 10, y0: 20 });
    expect(
      rectSize({
        outer: [
          { x: 0, y: 0 },
          { x: 5, y: 1 },
          { x: 3, y: 4 },
          { x: 0, y: 3 },
        ],
      }),
    ).toBeNull();
    expect(
      pathLength([
        { x: 0, y: 0 },
        { x: 3, y: 4 },
        { x: 3, y: 4, z: 12 },
      ]),
    ).toBe(17);
  });
});

describe('colours and pool settings in the form', () => {
  it('a colour setting is a colour picker, wherever it sits', async () => {
    const { PoolParams } = await import('@homecad/assemblies');
    const leaves = leavesOf(PoolParams as never, PoolParams.parse({}));
    const colors = leaves.filter((l) => l.kind === 'color').map((l) => l.path.join('.'));
    expect(colors).toEqual(
      expect.arrayContaining(['liner.color', 'interior.color', 'shell.color']),
    );
    // the steps and the ladder's end are choices and numbers
    const paths = leaves.map((l) => l.path.join('.'));
    expect(paths).toEqual(
      expect.arrayContaining(['steps.kind', 'steps.treads', 'fittings.ladderEnd']),
    );
  });
});
