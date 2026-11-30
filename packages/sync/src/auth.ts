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

export async function signOut(cloud: Cloud): Promise<void> {
  await cloud.auth.signOut();
}

/** Who is signed in now, from the stored session (no network). */
export async function currentUser(cloud: Cloud): Promise<{ userId: string; email: string } | null> {
  const { data } = await cloud.auth.getSession();
  const u = data.session?.user;
  return u ? { userId: u.id, email: u.email ?? '' } : null;
}
