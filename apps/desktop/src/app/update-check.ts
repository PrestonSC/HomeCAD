/** Where releases are published: the Release workflow attaches the installers to a GitHub release for each version tag. */
export const RELEASES_API = 'https://api.github.com/repos/PrestonSC/HomeCAD/releases/latest';
export const RELEASES_PAGE = 'https://github.com/PrestonSC/HomeCAD/releases/latest';

/** `v1.2.3`, `1.2.3-beta.1` → [1, 2, 3]; `null` for anything that is not a version. */
export function parseVersion(text: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(text.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Positive when `a` is newer than `b`; zero when equal or when either is not a version. */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

export type UpdateResult =
  | { readonly kind: 'current'; readonly version: string }
  | {
      readonly kind: 'available';
      readonly version: string;
      readonly current: string;
      readonly url: string;
      /** The release notes, first lines only. */
      readonly notes: string;
    }
  | { readonly kind: 'error'; readonly message: string };

type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string> },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/**
 * Asks GitHub for the latest release and compares it with the running version. Nothing is sent but the request itself: no
 * identifiers, no project data. A draft or pre-release is not offered (the "latest" endpoint never returns them).
 */
export async function checkForUpdate(
  current: string,
  fetcher: FetchLike = (url, init) => fetch(url, init),
): Promise<UpdateResult> {
  try {
    const r = await fetcher(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (r.status === 404) return { kind: 'current', version: current }; // no release published yet
    if (!r.ok) return { kind: 'error', message: `GitHub answered ${r.status}` };
    const body = (await r.json()) as { tag_name?: unknown; html_url?: unknown; body?: unknown };
    const tag = typeof body.tag_name === 'string' ? body.tag_name : '';
    if (!parseVersion(tag))
      return { kind: 'error', message: 'The latest release has no version number' };
    if (compareVersions(tag, current) <= 0) return { kind: 'current', version: current };
    const url =
      typeof body.html_url === 'string' && body.html_url.startsWith('https://github.com/')
        ? body.html_url
        : RELEASES_PAGE;
    const notes =
      typeof body.body === 'string' ? body.body.trim().split('\n').slice(0, 12).join('\n') : '';
    return { kind: 'available', version: tag.replace(/^v/, ''), current, url, notes };
  } catch (e) {
    return {
      kind: 'error',
      message: `Could not reach GitHub (${e instanceof Error ? e.message : String(e)})`,
    };
  }
}

export const UPDATE_SETTINGS_FILE = 'update-check.json';

/** Whether to check when the app starts. Off until the person turns it on: the check is a request to GitHub. */
export function parseUpdateSettings(text: string | null): { checkOnStart: boolean } {
  try {
    const v = text ? (JSON.parse(text) as { checkOnStart?: unknown }) : {};
    return { checkOnStart: v.checkOnStart === true };
  } catch {
    return { checkOnStart: false };
  }
}
