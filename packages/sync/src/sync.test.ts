import { describe, expect, it } from 'vitest';
import { currentUser, friendly, requestCode, signOut, verifyCode } from './auth';
import type { Cloud } from './client';
import { publishMaterialList, toPublishPayload, type PublishInput } from './publish';
import { fetchPurchaseStatus, lineStatus } from './status';

const input = (over: Partial<PublishInput> = {}): PublishInput => ({
  list: {
    currency: 'USD',
    total: 123.45,
    generatedAt: '2026-11-29T12:00:00Z',
    subtotals: { lumber: 100 },
    lines: [
      {
        lineKey: 'a|b',
        name: '2x4',
        variantLabel: '8 ft',
        category: 'lumber',
        quantity: 10,
        purchaseUnit: 'each',
        unitPrice: 3,
        extPrice: 30,
        usage: [{ assemblyName: 'Deck', count: 10 }],
      },
      { lineKey: 'c|d', name: 'Screws', quantity: 1 },
    ],
  },
  name: 'Deck',
  scopeDescription: 'New work',
  localProjectId: '01J000PROJECT',
  projectName: 'Back deck',
  ...over,
});

/** A stand-in for the client: records what is asked and answers as told. */
function fake(
  answer: { rpc?: unknown; rows?: unknown[]; error?: string; auth?: Record<string, unknown> } = {},
) {
  const calls: Array<{ what: string; args: unknown }> = [];
  const err = answer.error ? { message: answer.error } : null;
  const cloud = {
    rpc: async (name: string, args: unknown) => (
      calls.push({ what: `rpc:${name}`, args }),
      { data: answer.rpc ?? null, error: err }
    ),
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        order: async () => (
          calls.push({ what: `from:${table}`, args: null }),
          { data: answer.rows ?? [], error: err }
        ),
      };
      return q;
    },
    auth: {
      signInWithOtp: async (a: unknown) => (calls.push({ what: 'otp', args: a }), { error: err }),
      verifyOtp: async (a: unknown) => (
        calls.push({ what: 'verify', args: a }),
        { data: { user: err ? null : { id: 'u1', email: 'me@x.org' } }, error: err }
      ),
      signOut: async () => void calls.push({ what: 'signOut', args: null }),
      getSession: async () => ({ data: { session: answer.auth?.['session'] ?? null } }),
    },
  } as unknown as Cloud;
  return { cloud, calls };
}

describe('publish payload', () => {
  it('keeps what the phone needs and drops what is not there', () => {
    const { list, lines } = toPublishPayload(input());
    expect(list).toEqual({
      name: 'Deck',
      scopeDescription: 'New work',
      currency: 'USD',
      total: 123.45,
      subtotals: { lumber: 100 },
      generatedAt: '2026-11-29T12:00:00Z',
    });
    expect((lines as Array<Record<string, unknown>>)[0]).toMatchObject({
      lineKey: 'a|b',
      name: '2x4',
      quantity: 10,
      usage: [{ assemblyName: 'Deck', count: 10 }],
    });
    // undefined fields are gone: JSON has no undefined
    expect(Object.keys((lines as Array<Record<string, unknown>>)[1]!).sort()).toEqual([
      'lineKey',
      'name',
      'quantity',
    ]);
  });
});

describe('publishing', () => {
  it('a first publish makes a new list; a republish names the one it replaces', async () => {
    const first = fake({ rpc: [{ out_list_id: 'L1', out_revision: 1 }] });
    expect(await publishMaterialList(first.cloud, input())).toEqual({
      ok: true,
      value: { remoteListId: 'L1', revision: 1 },
    });
    expect(first.calls[0]).toMatchObject({
      what: 'rpc:publish_material_list',
      args: { p_local_project_id: '01J000PROJECT', p_project_name: 'Back deck' },
    });
    expect((first.calls[0]!.args as Record<string, unknown>)['p_list_id']).toBeNull();
    const again = fake({ rpc: [{ out_list_id: 'L1', out_revision: 2 }] });
    expect(await publishMaterialList(again.cloud, input({ priorRemoteId: 'L1' }))).toMatchObject({
      ok: true,
      value: { revision: 2 },
    });
    expect((again.calls[0]!.args as Record<string, unknown>)['p_list_id']).toBe('L1');
  });
  it('says what went wrong in plain words', async () => {
    const r = await publishMaterialList(fake({ error: 'not authenticated' }).cloud, input());
    expect(r).toEqual({ ok: false, message: 'not authenticated' });
    expect(friendly('FetchError: failed to fetch')).toMatch(/connection/);
    expect(friendly('email rate limit exceeded')).toMatch(/wait a minute/);
    expect(friendly('Token has expired or is invalid')).toMatch(/new one/);
    expect((await publishMaterialList(fake({ rpc: [] }).cloud, input())).ok).toBe(false);
  });
});

describe('purchase status', () => {
  it('derives todo, partial, done, extra and removed', () => {
    expect(lineStatus({ quantity: 10, purchasedQty: 0, removed: false })).toBe('todo');
    expect(lineStatus({ quantity: 10, purchasedQty: 4, removed: false })).toBe('partial');
    expect(lineStatus({ quantity: 10, purchasedQty: 10, removed: false })).toBe('done');
    expect(lineStatus({ quantity: 8, purchasedQty: 10, removed: false })).toBe('extra');
    expect(lineStatus({ quantity: 8, purchasedQty: 3, removed: true })).toBe('removed');
  });
  it('reads a list back, line by line', async () => {
    const f = fake({
      rows: [
        {
          line_key: 'a|b',
          quantity: 10,
          purchased_qty: 4,
          user_notes: 'HD',
          origin: 'desktop',
          removed_in_revision: null,
        },
        {
          line_key: 'mobile:1',
          quantity: 1,
          purchased_qty: 0,
          user_notes: null,
          origin: 'mobile',
          removed_in_revision: null,
        },
        {
          line_key: 'old',
          quantity: 2,
          purchased_qty: 2,
          user_notes: null,
          origin: 'desktop',
          removed_in_revision: 3,
        },
      ],
    });
    const r = await fetchPurchaseStatus(f.cloud, 'L1');
    expect(r.ok && r.value.map((x) => [x.lineKey, x.status])).toEqual([
      ['a|b', 'partial'],
      ['mobile:1', 'todo'],
      ['old', 'removed'],
    ]);
    expect((await fetchPurchaseStatus(fake({ error: 'boom' }).cloud, 'L1')).ok).toBe(false);
  });
});

describe('signing in', () => {
  it('asks for a code only for an address that looks like one', async () => {
    const f = fake();
    expect(await requestCode(f.cloud, 'nonsense')).toMatchObject({ ok: false });
    expect(f.calls).toHaveLength(0);
    expect(await requestCode(f.cloud, ' me@x.org ')).toEqual({ ok: true, value: undefined });
    expect(f.calls[0]).toMatchObject({
      what: 'otp',
      args: { email: 'me@x.org', options: { shouldCreateUser: true } },
    });
  });
  it('checks the code is six digits (spaces allowed) and signs in', async () => {
    const f = fake();
    expect(await verifyCode(f.cloud, 'me@x.org', '12345')).toMatchObject({ ok: false });
    expect(await verifyCode(f.cloud, 'me@x.org', '123 456')).toEqual({
      ok: true,
      value: { userId: 'u1', email: 'me@x.org' },
    });
    expect(f.calls[0]).toMatchObject({
      what: 'verify',
      args: { email: 'me@x.org', token: '123456', type: 'email' },
    });
    expect(
      await verifyCode(
        fake({ error: 'Token has expired or is invalid' }).cloud,
        'me@x.org',
        '123456',
      ),
    ).toMatchObject({ ok: false, message: expect.stringContaining('new one') });
  });
  it('knows who is signed in without asking the network, and signs out', async () => {
    expect(await currentUser(fake().cloud)).toBeNull();
    expect(
      await currentUser(fake({ auth: { session: { user: { id: 'u9', email: 'a@b.c' } } } }).cloud),
    ).toEqual({ userId: 'u9', email: 'a@b.c' });
    const f = fake();
    await signOut(f.cloud);
    expect(f.calls[0]!.what).toBe('signOut');
  });
});
