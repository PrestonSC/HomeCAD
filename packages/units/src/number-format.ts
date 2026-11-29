/** Fixed decimals, trailing zeros trimmed, thousands separators. Locale-independent. */
export function formatNumber(n: number, decimals = 2, group = true): string {
  const fixed = Math.abs(n).toFixed(decimals);
  const trimmed = fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
  const [int = '0', frac] = trimmed.split('.');
  const grouped = group ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : int;
  const isZero = Number(trimmed) === 0;
  return (n < 0 && !isZero ? '-' : '') + grouped + (frac ? `.${frac}` : '');
}

export function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}
