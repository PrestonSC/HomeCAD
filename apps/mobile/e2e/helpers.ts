import { createCloud, publishMaterialList, requestCode, verifyCode } from '@homecad/sync';

export const SUPABASE_URL = process.env.E2E_SUPABASE_URL ?? 'http://127.0.0.1:54321';
export const ANON_KEY = process.env.E2E_SUPABASE_ANON_KEY ?? '';
const MAILPIT = process.env.E2E_MAILPIT_URL ?? 'http://127.0.0.1:54324';

export const uniqueEmail = (tag: string): string =>
  `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;

/** The newest six-digit code mailed to this address (Supabase's local mail catcher). */
export async function codeFor(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const body = (await res.json()) as { messages?: Array<{ ID: string }> };
    const id = body.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
        Text?: string;
      };
      const m = /\b(\d{6})\b/.exec(msg.Text ?? '');
      if (m) return m[1]!;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No sign-in email arrived for ${email}`);
}

/** Removes the mail already caught for an address, so the next code read is a new one. */
export async function clearMail(email: string): Promise<void> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Could not clear mail for ${email}`);
}

/** Signs in a throwaway client the way the app does and publishes a small list for it. */
export async function seedList(email: string, name = 'Deck framing'): Promise<void> {
  const cloud = createCloud({ url: SUPABASE_URL, anonKey: ANON_KEY, persistSession: false });
  const sent = await requestCode(cloud, email);
  if (!sent.ok) throw new Error(sent.message);
  const verified = await verifyCode(cloud, email, await codeFor(email));
  if (!verified.ok) throw new Error(verified.message);
  const line = (
    i: number,
    name: string,
    category: string,
    quantity: number,
    unitPrice: number,
  ) => ({
    lineKey: `line-${i}`,
    name,
    category,
    department: category === 'Lumber' ? 'Lumber' : 'Hardware',
    quantity,
    unitPrice,
    extPrice: quantity * unitPrice,
  });
  const lines = [
    line(1, '2x8x12 pressure treated', 'Lumber', 6, 18),
    line(2, '2x6x8 pressure treated', 'Lumber', 4, 9),
    line(3, 'Joist hanger LUS28', 'Hardware', 12, 2),
  ];
  const r = await publishMaterialList(cloud, {
    list: { lines, total: 158, currency: 'USD', generatedAt: '2026-11-30T00:00:00.000Z' },
    name,
    scopeDescription: 'Whole project',
    localProjectId: `proj-${Date.now()}`,
    projectName: 'Back yard',
  });
  if (!r.ok) throw new Error(r.message);
  await cloud.auth.signOut();
  await clearMail(email);
  // the server will not mail the same address twice within its minimum interval
  await new Promise((r) => setTimeout(r, 1500));
}
