import { createCloud, currentUser, type Cloud } from '@homecad/sync';
import { useEffect, useState } from 'react';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** True when this build knows which Supabase project to talk to. */
export const cloudConfigured = (): boolean => Boolean(url && anonKey);
export const MOBILE_URL: string | undefined = import.meta.env.VITE_MOBILE_URL;

let cloud: Cloud | null = null;
/** The one client; its session is kept in the webview's local storage and refreshes itself. */
export function getCloud(): Cloud {
  if (!url || !anonKey) throw new Error('This build has no Supabase address');
  cloud ??= createCloud({ url, anonKey });
  return cloud;
}

/** Who is signed in: `undefined` while checking, `null` when nobody. */
export function useCloudUser(): { userId: string; email: string } | null | undefined {
  const [user, setUser] = useState<{ userId: string; email: string } | null | undefined>(
    cloudConfigured() ? undefined : null,
  );
  useEffect(() => {
    if (!cloudConfigured()) return;
    const c = getCloud();
    void currentUser(c).then(setUser);
    const { data } = c.auth.onAuthStateChange((_e, session) =>
      setUser(session?.user ? { userId: session.user.id, email: session.user.email ?? '' } : null),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  return user;
}
