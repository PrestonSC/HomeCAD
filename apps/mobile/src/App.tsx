import { currentUser } from '@homecad/sync';
import { useEffect, useState } from 'react';
import { configured, getCloud } from './cloud';
import { Banner } from './Banner';
import { ListDetail } from './ListDetail';
import { Lists } from './Lists';
import { queue } from './queue';
import { parseRoute, type Route } from './route';
import { SignIn } from './SignIn';

export function App() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const [user, setUser] = useState<{ userId: string; email: string } | null | undefined>(undefined);

  useEffect(() => {
    const on = (): void => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    if (!configured()) return;
    const cloud = getCloud();
    void currentUser(cloud).then((u) => {
      setUser(u);
      if (u) void queue.flush();
    });
    const { data } = cloud.auth.onAuthStateChange((_event, session) =>
      setUser(session?.user ? { userId: session.user.id, email: session.user.email ?? '' } : null),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  if (!configured())
    return (
      <main className="screen" data-testid="not-configured">
        <h1>HomeCAD Lists</h1>
        <p role="alert">
          This copy was built without a Supabase address. Set VITE_SUPABASE_URL and
          VITE_SUPABASE_ANON_KEY and build again.
        </p>
      </main>
    );
  if (user === undefined)
    return (
      <main className="screen">
        <p className="muted">Loading…</p>
      </main>
    );
  if (user === null) return <SignIn />;
  return (
    <>
      <Banner />
      {route.name === 'list' ? <ListDetail id={route.id} /> : <Lists email={user.email} />}
    </>
  );
}
