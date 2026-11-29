export type Result<T, E> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

export interface ParseError {
  readonly message: string;
  /** Zero-based character offset into the input where parsing failed. */
  readonly position: number;
}

/** For tests and trusted literals only. Throws on error. */
export function unwrap<T>(r: Result<T, ParseError>): T {
  if (!r.ok) throw new Error(`${r.error.message} (at ${r.error.position})`);
  return r.value;
}
