import { describe, expect, it } from 'vitest';
import { calibrateUnderlay, imageSize } from './calibrate';

const FT = 304.8;

describe('calibrateUnderlay', () => {
  it('AC: a plat picture is scaled so a known 100 ft line measures 100 ft', () => {
    // the picture is drawn at 1 mm/pixel and two clicks 60 000 mm apart are known to be 100 ft
    const a = { x: 1000, y: 2000 };
    const b = { x: 61000, y: 2000 };
    const r = calibrateUnderlay(a, b, 100 * FT, { scale: 1, position: { x: 0, y: 0 } })!;
    const k = (100 * FT) / 60000;
    expect(r.scale).toBeCloseTo(k, 9);
    // after the change the same two pixels are 100 ft apart, to well under 0.1 ft
    const measured = Math.hypot(b.x - a.x, b.y - a.y) * (r.scale / 1);
    expect(Math.abs(measured - 100 * FT)).toBeLessThan(0.1 * FT);
  });
  it('keeps the first clicked point where it was', () => {
    const a = { x: 500, y: 700 };
    const cur = { scale: 2, position: { x: 100, y: 50 } };
    const r = calibrateUnderlay(a, { x: 1500, y: 700 }, 3000, cur)!;
    // the picture point under `a` is (a - position) / scale (in pixels); it must still land on `a`
    const px = (a.x - cur.position.x) / cur.scale;
    const py = (a.y - cur.position.y) / cur.scale;
    expect(r.position.x + px * r.scale).toBeCloseTo(a.x, 9);
    expect(r.position.y + py * r.scale).toBeCloseTo(a.y, 9);
  });
  it('refuses a zero distance or a bad length', () => {
    const cur = { scale: 1, position: { x: 0, y: 0 } };
    expect(calibrateUnderlay({ x: 1, y: 1 }, { x: 1, y: 1 }, 100, cur)).toBeNull();
    expect(calibrateUnderlay({ x: 0, y: 0 }, { x: 1, y: 0 }, 0, cur)).toBeNull();
    expect(calibrateUnderlay({ x: 0, y: 0 }, { x: 1, y: 0 }, Number.NaN, cur)).toBeNull();
  });
});

describe('imageSize', () => {
  it('reads a PNG header', () => {
    const b = new Uint8Array(33);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    b.set([0, 0, 3, 0x20], 16); // 800
    b.set([0, 0, 2, 0x58], 20); // 600
    expect(imageSize(b)).toEqual({ width: 800, height: 600, mime: 'image/png' });
  });
  it('reads a JPEG start-of-frame after other segments', () => {
    const b = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x01, 0xe0,
      0x02, 0x80, 0x01, 0x01, 0x11, 0x00,
    ]);
    expect(imageSize(b)).toEqual({ width: 640, height: 480, mime: 'image/jpeg' });
  });
  it('says no to anything else', () => {
    expect(imageSize(new Uint8Array(40))).toBeNull();
    expect(imageSize(Uint8Array.from([60, 115, 118, 103, 47, 62]))).toBeNull();
  });
});
