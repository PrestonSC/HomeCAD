/** A file name made from the project's name: letters, digits, dashes. */
export function safeName(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'project';
}
