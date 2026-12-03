import { describe, expect, it } from 'vitest';
import { project } from '../test-fixtures';
import { furnishingDefinition } from './generate';
import { parseModel, MODELS } from './models';

const modelled = () => {
  const p = project([furnishingDefinition as never]);
  return {
    p,
    items: p.catalog
      .items()
      .filter((i) => i.unit?.model && i.tags?.includes('nodraw') && !i.tags?.includes('autodraw')),
  };
};

describe('furnishing models', () => {
  const { p, items } = modelled();
  it('every modelled catalog item names a model that exists, and is counted but not drawn as a block', () => {
    expect(items.length).toBeGreaterThan(120);
    for (const it of items) {
      expect(parseModel(it.unit!.model!).name in MODELS, it.id).toBe(true);
      expect(it.tags, it.id).toContain('nodraw');
    }
  });

  it('draws each one from many pieces, inside (roughly) its own size, and counts the product once', () => {
    const bad: string[] = [];
    for (const it of items) {
      const id = p.addAssembly('furnishing', { item: it.id });
      const r = p.resolve();
      const mine = r.parts.filter((x) => x.assemblyId === id);
      p.run({ type: 'assembly.delete', payload: { id } } as never);
      const item = mine.filter((x) => x.catalogItemId === it.id);
      if (item.length !== 1) bad.push(`${it.id}: counted ${item.length} times`);
      const pieces = mine.filter((x) => x.catalogItemId.startsWith('display.mat.'));
      const min = /plate|register|light|smoke|thermostat|soundbar|countertop|strip|rug/.test(
        it.unit!.model!,
      )
        ? 2
        : 3;
      if (pieces.length < min) bad.push(`${it.id}: only ${pieces.length} pieces`);
      const s = it.unit!.size;
      for (const x of pieces) {
        const finite = [
          x.bbox.min.x,
          x.bbox.min.y,
          x.bbox.min.z,
          x.bbox.max.x,
          x.bbox.max.y,
          x.bbox.max.z,
        ].every(Number.isFinite);
        if (!finite)
          bad.push(`${it.id}: ${x.id.split('#')[1]} has a bounding box that is not a number`);
        const over =
          Math.max(-s.x / 2 - x.bbox.min.x, x.bbox.max.x - s.x / 2) / s.x > 0.25 ||
          Math.max(-s.y / 2 - x.bbox.min.y, x.bbox.max.y - s.y / 2) / s.y > 0.4 ||
          x.bbox.min.z < -5 ||
          x.bbox.max.z > s.z * 1.3 + 100;
        const exempt =
          /umbrella|piano|treadmill|mantel|grill|mirror|sink|tub|garage|barn|skylight|meter-set|fan|disconnect|washer-box|pocket|dutch|storm|window\.|pole|meter|transformer|box\.old-work|handheld|sprayer|towel-stand/.test(
            it.id,
          ) || /^(plate|ksink|tub|thermostat)/.test(it.unit!.model!);
        if (over && !exempt) bad.push(`${it.id}: ${x.id.split('#')[1]} sticks out`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('a resized piece is drawn at the new size, and a colour change reaches the pieces', () => {
    const id = p.addAssembly('furnishing', {
      item: 'furniture.bed-queen',
      width: 2000,
      color: '#336699',
    });
    const r = p.resolve();
    const mine = r.parts.filter(
      (x) => x.assemblyId === id && x.catalogItemId.startsWith('display.mat.'),
    );
    const xs = mine.flatMap((x) => [x.bbox.min.x, x.bbox.max.x]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1990);
    expect(mine.some((x) => x.color.toLowerCase() === '#336699')).toBe(true);
  });
});
