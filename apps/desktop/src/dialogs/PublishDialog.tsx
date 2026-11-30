import type { BuiltList } from '@homecad/bom';
import { publishMaterialList, signInWithPassword, signOut } from '@homecad/sync';
import qrcode from 'qrcode-generator';
import { useState, type FormEvent } from 'react';
import { useApp, useAppState } from '../app/app-context';
import { cloudConfigured, getCloud, MOBILE_URL, useCloudUser } from '../app/cloud';
import { Dialog } from './Dialog';

/** Sends the current material list to the phone app: sign in once, name the list, publish. Publishing again updates it. */
export function PublishDialog({
  built,
  scopeKey,
  scopeName,
  onClose,
}: {
  readonly built: BuiltList;
  readonly scopeKey: string;
  readonly scopeName: string;
  readonly onClose: () => void;
}) {
  const app = useApp();
  const { doc } = useAppState();
  const user = useCloudUser();
  const prior = doc.sync.publishedLists[scopeKey];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState(scopeName);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const signIn = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const r = await signInWithPassword(getCloud(), email, password);
    setBusy(false);
    if (!r.ok) setMessage(r.message);
  };

  const publish = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const r = await publishMaterialList(getCloud(), {
      list: built.list,
      name: name.trim() || scopeName,
      scopeDescription: scopeName,
      localProjectId: doc.id,
      projectName: doc.name,
      priorRemoteId: prior?.remoteListId,
    });
    setBusy(false);
    if (!r.ok) return setMessage(r.message);
    const d = app.bus.dispatch({
      type: 'sync.published',
      payload: {
        scopeKey,
        remoteListId: r.value.remoteListId,
        revision: r.value.revision,
        publishedAt: new Date().toISOString(),
      },
    });
    if (!d.ok) return setMessage(d.error.message);
    setDone(r.value.revision);
  };

  return (
    <Dialog title="Send to phone" onClose={onClose} testId="dialog-publish">
      {!cloudConfigured() ? (
        <p role="alert" data-testid="publish-unconfigured">
          This copy of HomeCAD was built without a Supabase address. Build it with VITE_SUPABASE_URL
          and VITE_SUPABASE_ANON_KEY set.
        </p>
      ) : user === undefined ? (
        <p className="muted">Checking sign-in…</p>
      ) : user === null ? (
        <form className="dialog-form" onSubmit={(e) => void signIn(e)}>
          <p className="muted">
            Sign in with the email you use on the phone app. The password is set in the phone app,
            under “Computer sign-in password”.
          </p>
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="cloud-email"
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="cloud-password"
            />
          </label>
          <div className="dialog-actions">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={busy} data-testid="cloud-sign-in">
              Sign in
            </button>
          </div>
        </form>
      ) : done !== null ? (
        <div className="dialog-form" data-testid="publish-done">
          <p>
            Published “{name.trim() || scopeName}” (version {done}).
            {MOBILE_URL
              ? ` Open ${MOBILE_URL} on your phone.`
              : ' Open the phone app to shop from it.'}
          </p>
          {MOBILE_URL && <Qr text={MOBILE_URL} />}
          <div className="dialog-actions">
            <button type="button" onClick={onClose} data-testid="publish-close">
              Close
            </button>
          </div>
        </div>
      ) : (
        <form className="dialog-form" onSubmit={(e) => void publish(e)}>
          <p className="muted">
            Signed in as {user.email}.{' '}
            <button type="button" className="link" onClick={() => void signOut(getCloud())}>
              Sign out
            </button>
          </p>
          <label className="field">
            <span>List name on the phone</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="publish-name"
            />
          </label>
          <p className="muted">
            {built.list.lines.length} items.{' '}
            {prior
              ? `Already on the phone as version ${prior.revision}: this updates it and keeps what you ticked off.`
              : 'This is the first time this list is sent.'}
          </p>
          <div className="dialog-actions">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={busy} data-testid="publish-go">
              {prior ? 'Update phone list' : 'Send to phone'}
            </button>
          </div>
        </form>
      )}
      {message && (
        <p role="alert" className="error" data-testid="publish-error">
          {message}
        </p>
      )}
    </Dialog>
  );
}

/** A QR code for the phone app's address, drawn as plain SVG squares. */
function Qr({ text }: { readonly text: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cells: string[] = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) if (qr.isDark(y, x)) cells.push(`M${x} ${y}h1v1h-1z`);
  return (
    <svg
      viewBox={`-2 -2 ${n + 4} ${n + 4}`}
      width={160}
      height={160}
      role="img"
      aria-label={`QR code for ${text}`}
      data-testid="publish-qr"
      shapeRendering="crispEdges"
    >
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="#fff" />
      <path d={cells.join('')} fill="#000" />
    </svg>
  );
}
