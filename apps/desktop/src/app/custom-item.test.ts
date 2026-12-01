import { describe, expect, it } from 'vitest';
import { buildCustomItem, freeId, type CustomItemForm } from './custom-item';

const imperial = { unitSystem: 'imperial', imperialPrecision: 16 } as const;
const form: CustomItemForm = {
  name: 'My Desk',
  category: 'furniture',
  shape: 'box',
  width: "5'",
  depth: '30',
  height: '30"',
  color: '#a67c52',
  price: '250',
};

describe('custom catalog items', () => {
  it('builds a unit item from typed sizes (bare numbers are inches), with the price and colour', () => {
    const r = buildCustomItem(form, new Set(), imperial);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.item.id).toBe('custom.my-desk');
    expect(r.item.unit?.size).toEqual({ x: 1524, y: 762, z: 762 });
    expect(r.item.variants[0]!.price?.amount).toBe(250);
    expect(r.item.source).toBe('project');
  });
  it('a made item can look like a bed: it carries the model and is counted but not drawn as a block', () => {
    const r = buildCustomItem({ ...form, look: 'bed' }, new Set(), imperial);
    expect(r.ok && r.item.unit?.model).toBe('bed');
    expect(r.ok && r.item.tags).toContain('nodraw');
    const plain = buildCustomItem(form, new Set(), imperial);
    expect(plain.ok && plain.item.unit?.model).toBeUndefined();
    expect(plain.ok && plain.item.tags).not.toContain('nodraw');
  });
  it('reads bare numbers as millimetres in a metric project', () => {
    const r = buildCustomItem(
      { ...form, width: '1500', depth: '700', height: '75 cm' },
      new Set(),
      {
        unitSystem: 'metric',
        imperialPrecision: 16,
      },
    );
    expect(r.ok && r.item.unit?.size).toEqual({ x: 1500, y: 700, z: 750 });
  });
  it('picks a free id', () => {
    expect(freeId('My Desk', new Set(['custom.my-desk']))).toBe('custom.my-desk-2');
    expect(freeId('!!!', new Set())).toBe('custom.item');
  });
  it('says what is wrong', () => {
    expect(buildCustomItem({ ...form, name: ' ' }, new Set(), imperial)).toMatchObject({
      ok: false,
    });
    expect(buildCustomItem({ ...form, width: 'abc' }, new Set(), imperial)).toMatchObject({
      ok: false,
      message: expect.stringContaining('Width'),
    });
    expect(buildCustomItem({ ...form, height: '0' }, new Set(), imperial)).toMatchObject({
      ok: false,
    });
    expect(buildCustomItem({ ...form, color: 'red' }, new Set(), imperial)).toMatchObject({
      ok: false,
    });
    expect(buildCustomItem({ ...form, price: '-3' }, new Set(), imperial)).toMatchObject({
      ok: false,
    });
  });
});
