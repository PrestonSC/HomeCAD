import type { Cloud } from './client';

export type AuthResult<T = undefined> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

const fail = (e: { message: string } | Error): { ok: false; message: string } => ({
  ok: false,
  message: friendly(e.message),
});

/** Plain words for the errors people actually meet. */
export function friendly(message: string): string {
  if (/rate limit|too many/i.test(message))
    return 'Too many tries: wait a minute and ask for a new code';
  if (/expired|invalid/i.test(message) && /token|otp|code/i.test(message))
    return 'That code is wrong or has expired: ask for a new one';
  if (/fetch|network|failed to/i.test(message))
    return 'Could not reach the server: check the connection';
  return message;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Emails a sign-in message (creating the account the first time). The message has a link back to `redirectTo`
 * and, when the project's email template includes it, a six-digit code.
 */
export async function requestCode(
  cloud: Cloud,
  email: string,
  redirectTo?: string,
): Promise<AuthResult> {
  const e = email.trim();
  if (!EMAIL.test(e)) return { ok: false, message: 'Enter a valid email address' };
  const { error } = await cloud.auth.signInWithOtp({
    email: e,
    options: { shouldCreateUser: true, ...(redirectTo ? { emailRedirectTo: redirectTo } : {}) },
  });
  return error ? fail(error) : { ok: true, value: undefined };
}

/** Signs in with the code from the email. */
export async function verifyCode(
  cloud: Cloud,
  email: string,
  code: string,
): Promise<AuthResult<{ userId: string; email: string }>> {
  const token = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(token)) return { ok: false, message: 'The code is six digits' };
  const { data, error } = await cloud.auth.verifyOtp({ email: email.trim(), token, type: 'email' });
  if (error) return fail(error);
  if (!data.user) return { ok: false, message: 'Sign-in did not return a user' };
  return { ok: true, value: { userId: data.user.id, email: data.user.email ?? email.trim() } };
}

/** Sign in with a password (the desktop app; set the password once from the phone app, see `setPassword`). */
export async function signInWithPassword(
  cloud: Cloud,
  email: string,
  password: string,
): Promise<AuthResult<{ userId: string; email: string }>> {
  const { data, error } = await cloud.auth.signInWithPassword({ email: email.trim(), password });
  if (error)
    return /invalid login/i.test(error.message)
      ? { ok: false, message: 'Wrong email or password. Set the password in the phone app first.' }
      : fail(error);
  return { ok: true, value: { userId: data.user.id, email: data.user.email ?? email.trim() } };
}

/** Sets (or changes) the password of the signed-in account. */
export async function setPassword(cloud: Cloud, password: string): Promise<AuthResult> {
  if (password.length < 8) return { ok: false, message: 'Use at least 8 characters' };
  const { error } = await cloud.auth.updateUser({ password });
  return error ? fail(error) : { ok: true, value: undefined };
}

export async function signOut(cloud: Cloud): Promise<void> {
  await cloud.auth.signOut();
}

/** Who is signed in now, from the stored session (no network). */
export async function currentUser(cloud: Cloud): Promise<{ userId: string; email: string } | null> {
  const { data } = await cloud.auth.getSession();
  const u = data.session?.user;
  return u ? { userId: u.id, email: u.email ?? '' } : null;
}

/** What the sign-in link's address carries when it brings you back: a session to adopt, or the reason the link did not work. */
export type LinkResult =
  | { readonly kind: 'session'; readonly accessToken: string; readonly refreshToken: string }
  | { readonly kind: 'error'; readonly message: string };

/** Reads the address fragment Supabase puts on the sign-in link (`#access_token=…&refresh_token=…`, or `#error_description=…`). `null` when it is neither. */
export function readLinkHash(hash: string): LinkResult | null {
  const q = new URLSearchParams(hash.replace(/^#\/?/, ''));
  const access = q.get('access_token');
  const refresh = q.get('refresh_token');
  if (access && refresh) return { kind: 'session', accessToken: access, refreshToken: refresh };
  const err = q.get('error_description') ?? q.get('error');
  if (err)
    return {
      kind: 'error',
      message: /expired|invalid/i.test(err)
        ? 'That sign-in link has expired or was already used: ask for a new one'
        : friendly(err.replace(/\+/g, ' ')),
    };
  return null;
}

/** Signs in with the link's session. */
export async function signInWithLink(
  cloud: Cloud,
  link: Extract<LinkResult, { kind: 'session' }>,
): Promise<AuthResult<{ userId: string; email: string }>> {
  const { data, error } = await cloud.auth.setSession({
    access_token: link.accessToken,
    refresh_token: link.refreshToken,
  });
  if (error) return fail(error);
  const u = data.session?.user;
  return u
    ? { ok: true, value: { userId: u.id, email: u.email ?? '' } }
    : { ok: false, message: 'Sign-in did not return a user' };
}
