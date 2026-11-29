/** Crockford base32, no I L O U. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 26 chars: 10 of timestamp + 16 of randomness (ULID). Matches `$defs/id` in schemas/project.schema.json. */
export const ID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;
export type Id = string;

export const isId = (s: unknown): s is Id => typeof s === 'string' && ID_PATTERN.test(s);

export interface IdSources {
  /** Milliseconds since the Unix epoch. Inject `Date.now` from the app layer. */
  readonly now: () => number;
  /** Uniform in [0, 1). Inject `Math.random` (or a seeded generator in tests). */
  readonly random: () => number;
}

export type IdGenerator = () => Id;

/**
 * Monotonic ULID generator. Domain packages must not read the clock or RNG themselves
 * (ADR-0004: determinism), so both are injected. Ids created in the same millisecond still sort in
 * creation order because the random part is incremented instead of redrawn.
 */
export function createIdGenerator(sources: IdSources): IdGenerator {
  let lastTime = -1;
  let lastRandom: number[] = [];

  const draw = (): number[] =>
    Array.from({ length: 16 }, () => Math.min(31, Math.floor(sources.random() * 32)));

  return () => {
    const time = Math.max(0, Math.floor(sources.now()));
    if (time > lastTime) {
      lastTime = time;
      lastRandom = draw();
    } else {
      // Same (or earlier) millisecond: keep the timestamp and increment the random part.
      let i = 15;
      while (i >= 0 && lastRandom[i] === 31) {
        lastRandom[i] = 0;
        i--;
      }
      if (i < 0) {
        // 80-bit overflow is practically impossible; borrow the next millisecond.
        lastTime++;
        lastRandom = draw();
      } else {
        lastRandom[i] = lastRandom[i]! + 1;
      }
    }
    return encodeTime(lastTime) + lastRandom.map((n) => ALPHABET[n]).join('');
  };
}

function encodeTime(ms: number): string {
  let out = '';
  let t = ms;
  for (let i = 0; i < 10; i++) {
    out = ALPHABET[t % 32]! + out;
    t = Math.floor(t / 32);
  }
  return out;
}

/** Decodes the millisecond timestamp embedded in an id. */
export function idTimestamp(id: Id): number {
  let t = 0;
  for (let i = 0; i < 10; i++) t = t * 32 + ALPHABET.indexOf(id[i]!);
  return t;
}
