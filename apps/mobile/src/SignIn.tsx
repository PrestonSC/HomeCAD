import { requestCode, verifyCode } from '@homecad/sync';
import { useState, type FormEvent } from 'react';
import { getCloud } from './cloud';

/** Email, then the six-digit code that arrives by email. */
export function SignIn() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const r = await requestCode(getCloud(), email);
    setBusy(false);
    if (r.ok) setSent(true);
    else setMessage(r.message);
  };
  const verify = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const r = await verifyCode(getCloud(), email, code);
    setBusy(false);
    if (!r.ok) setMessage(r.message);
  };

  return (
    <main className="screen" data-testid="sign-in">
      <h1>HomeCAD Lists</h1>
      {!sent ? (
        <form onSubmit={(e) => void send(e)}>
          <label>
            Email
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="email"
            />
          </label>
          <button type="submit" disabled={busy} data-testid="send-code">
            Email me a code
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void verify(e)}>
          <p>We sent a six-digit code to {email}.</p>
          <label>
            Code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              data-testid="code"
            />
          </label>
          <button type="submit" disabled={busy} data-testid="verify">
            Sign in
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              setSent(false);
              setCode('');
              setMessage(null);
            }}
          >
            Use a different email
          </button>
        </form>
      )}
      {message && (
        <p role="alert" className="error" data-testid="sign-in-error">
          {message}
        </p>
      )}
    </main>
  );
}
