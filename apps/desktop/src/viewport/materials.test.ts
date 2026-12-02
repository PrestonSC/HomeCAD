import { isGlass } from './scene-batches';
import { describe, expect, it } from 'vitest';
import { TEXTURE_KINDS, TEXTURE_PX, texturePixels, textureKind } from './materials';

describe('textureKind', () => {
  it.each([
    ['lumber.spf.2x4', 'wood'],
    ['decking.cedar.5_4x6', 'wood'],
    ['sheet.osb.5_8', 'osb'],
    ['sheet.plywood.cdx.3_4', 'wood'],
    ['drywall.regular.1_2', 'drywall'],
    ['drywall.compound.all-purpose', null],
    ['masonry.brick.modular', 'brick'],
    ['masonry.paver.holland-4x8', 'paver'],
    ['masonry.cmu.8x8x16', 'concrete'],
    ['concrete.mix.general', 'concrete'],
    ['pool.gunite.shotcrete', 'concrete'],
    ['landscape.mulch.cedar', 'mulch'],
    ['landscape.sod.fescue', 'grass'],
    ['tile.12x12-porcelain', 'paver'],
    ['fastener.nail.common-8d', null],
  ])('%s is %s', (id, kind) => {
    expect(textureKind(id)).toBe(kind);
  });
});

describe('texturePixels', () => {
  for (const kind of TEXTURE_KINDS)
    it(`${kind}: square, opaque, not flat, and the same every time`, () => {
      const a = texturePixels(kind);
      expect(a.width).toBe(TEXTURE_PX);
      expect(a.data.length).toBe(TEXTURE_PX * TEXTURE_PX * 4);
      let min = 255,
        max = 0;
      for (let i = 0; i < a.data.length; i += 4) {
        expect(a.data[i + 3]).toBe(255);
        min = Math.min(min, a.data[i]!);
        max = Math.max(max, a.data[i]!);
      }
      expect(max - min).toBeGreaterThan(8);
      expect(Array.from(texturePixels(kind).data.slice(0, 256))).toEqual(
        Array.from(a.data.slice(0, 256)),
      );
    });
});

describe('glass', () => {
  it('knows glass from the rest', () => {
    expect(isGlass('display.mat.glass')).toBe(true);
    expect(isGlass('glazing.polycarbonate-clear-4x8')).toBe(true);
    expect(isGlass('display.mat.matte')).toBe(false);
    expect(isGlass('lumber.spf.2x4')).toBe(false);
  });
});
