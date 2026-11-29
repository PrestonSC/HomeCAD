import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from './sha256';

const enc = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

describe('sha256Hex (known answers, FIPS 180-4 / NIST)', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    [
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    ],
    [
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
      'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1',
    ],
    [
      'The quick brown fox jumps over the lazy dog',
      'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
    ],
  ])('%j', (input, expected) => {
    expect(sha256Hex(enc(input))).toBe(expected);
  });
  it('one million "a"', () => {
    expect(sha256Hex(new Uint8Array(1_000_000).fill(97))).toBe(
      'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
    );
  });
  it('handles every padding boundary (lengths 0..130)', () => {
    const seen = new Set<string>();
    for (let n = 0; n <= 130; n++) {
      const h = sha256Hex(new Uint8Array(n).fill(7));
      expect(h).toMatch(/^[0-9a-f]{64}$/);
      seen.add(h);
    }
    expect(seen.size).toBe(131);
  });
  it('is deterministic and sensitive to a single bit', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 300 }), fc.nat(), (data, i) => {
        expect(sha256Hex(data)).toBe(sha256Hex(data.slice()));
        const flipped = data.slice();
        flipped[i % flipped.length] = flipped[i % flipped.length]! ^ 1;
        expect(sha256Hex(flipped)).not.toBe(sha256Hex(data));
      }),
    );
  });
});
