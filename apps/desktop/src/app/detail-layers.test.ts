import { describe, expect, it } from 'vitest';
import type { ProjectDocument } from '@homecad/core';
import { detailLayerOf, detailLayersFor } from './detail-layers';

const names = (id: string) => (id === 'drywall.regular.1_2' ? 'Drywall 1/2″' : undefined);
const doc = {
  assemblies: {
    w1: {
      id: 'w1',
      type: 'wall',
      params: {
        layers: [
          { kind: 'sheathing', item: 'sheet.osb.7_16', side: 'exterior' },
          { kind: 'drywall', item: 'drywall.regular.1_2', side: 'interior' },
        ],
      },
    },
    m1: { id: 'm1', type: 'masonryWall', params: {} },
  },
} as unknown as ProjectDocument;

describe('detail layers', () => {
  it('names a wall layer from the wall’s own layer list', () => {
    expect(detailLayerOf(doc, 'w1', 'layer:1/sheet/0/2', names)).toEqual({
      id: 'layer:1',
      label: 'Drywall (inside) · Drywall 1/2″',
    });
    expect(detailLayerOf(doc, 'w1', 'layer:0/sheet/0/0', names).label).toMatch(
      /^Sheathing \(outside\)/,
    );
  });
  it('puts framing together, openings apart, and tape and mud on their own', () => {
    expect(detailLayerOf(doc, 'w1', 'studs/field/3').id).toBe('framing');
    expect(detailLayerOf(doc, 'w1', 'plates/top/0/0').id).toBe('framing');
    expect(detailLayerOf(doc, 'w1', 'opening:abc/king/l').id).toBe('openings');
    expect(detailLayerOf(doc, 'w1', 'layer:1/tape/3').id).toBe('tape:1');
    expect(detailLayerOf(doc, 'w1', 'layer:1/mud/dimple/3').id).toBe('mud:1');
    // the seams belong to the sheets they are between
    expect(detailLayerOf(doc, 'w1', 'layer:1/seam/3').id).toBe('layer:1');
  });
  it('names a masonry wall’s parts for what they are', () => {
    expect(detailLayerOf(doc, 'm1', 'rebar/vertical/0.1').label).toBe('Rebar');
    expect(detailLayerOf(doc, 'm1', 'course/3/unit/0.2').label).toBe('Blocks and bricks');
    expect(detailLayerOf(doc, 'm1', 'footing/0').label).toBe('Footing');
  });
  it('lists an assembly’s layers with counts, framing first', () => {
    const ids = [
      'w1#layer:1/sheet/0/0',
      'w1#layer:1/sheet/0/1',
      'w1#studs/field/1',
      'w1#studs/field/2',
      'w1#layer:0/sheet/0/0',
      'w1#opening:x/king/l',
      'other#studs/field/1',
    ];
    const l = detailLayersFor(doc, 'w1', ids);
    expect(l.map((x) => x.id)).toEqual(['framing', 'openings', 'layer:0', 'layer:1']);
    expect(l.find((x) => x.id === 'framing')!.count).toBe(2);
    expect(l.find((x) => x.id === 'layer:1')!.count).toBe(2);
  });
});
