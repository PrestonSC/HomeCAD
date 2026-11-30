import { describe, expect, it } from 'vitest';
import { makeDrawing, type DrawItem } from './model';
import { hatchFor, lineWeight } from './styles';
import { renderSvg } from './svg';

const box = (x: number, y: number, w: number, h: number, extra: Partial<DrawItem> = {}): DrawItem =>
  ({
    t: 'poly',
    pts: [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ],
    closed: true,
    stroke: { cls: 'cut' },
    zOrder: 0,
    ...extra,
  }) as DrawItem;

describe('lineWeight', () => {
  it('uses finer lines at small scales', () => {
    expect(lineWeight('cut', 1 / 48)).toBe(0.5);
    expect(lineWeight('cut', 1 / 100)).toBe(0.35);
    expect(lineWeight('hidden', 1 / 24)).toBeLessThan(lineWeight('visible', 1 / 24));
  });
  it('maps catalog categories to hatches', () => {
    expect(hatchFor('lumber')).toBe('wood');
    expect(hatchFor('concrete')).toBe('concrete');
    expect(hatchFor('mystery')).toBe('wood');
  });
});

describe('renderSvg', () => {
  const d = makeDrawing([
    { id: 'cut', items: [box(0, 0, 1000, 500, { hatch: 'concrete', ref: 'a&b' })] },
    {
      id: 'notes',
      items: [
        {
          t: 'text',
          at: { x: 500, y: 600 },
          text: '<Room>',
          size: 120,
          rotation: 0,
          anchor: 'middle',
        },
      ],
    },
  ]);
  it('flips y and scales to the page', () => {
    const svg = renderSvg(d, { scale: 1 / 48, pxPerPaperMm: 1 });
    expect(svg).toContain('viewBox="0 0 1000 600"');
    expect(svg).toContain('width="20.83" height="12.5"');
    expect(svg).toContain('M0 600L1000 600L1000 100L0 100Z');
  });
  it('is stable, escapes text and refs, and defines each hatch once', () => {
    const a = renderSvg(d, { scale: 1 / 48 });
    expect(renderSvg(d, { scale: 1 / 48 })).toBe(a);
    expect(a).toContain('&lt;Room&gt;');
    expect(a).toContain('data-ref="a&amp;b"');
    expect(a.match(/<pattern id="h-concrete"/g)).toHaveLength(1);
  });
  it('can fall back to flat tints', () => {
    const svg = renderSvg(d, { scale: 1 / 48, hatches: false });
    expect(svg).not.toContain('<pattern');
    expect(svg).toContain('fill="#c9c9c9"');
  });
});
