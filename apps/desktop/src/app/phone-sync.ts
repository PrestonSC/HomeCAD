import { ALL_NEW_WORK, type BuiltList } from '@homecad/bom';
import type { CommandBus, DocumentStore, MaterialScope } from '@homecad/core';
import type { AuthResult, PublishInput } from '@homecad/sync';
import type { BomRunner } from './bom-controller';

export type PhoneSyncState =
  | { readonly status: 'off' }
  | { readonly status: 'signed-out' }
  | { readonly status: 'idle'; readonly lastAt: string | null }
  | { readonly status: 'syncing' }
  | { readonly status: 'error'; readonly message: string };

export interface PhoneSyncDeps {
  readonly store: DocumentStore;
  readonly bus: CommandBus;
  readonly runner: BomRunner;
  readonly signedIn: () => Promise<boolean>;
  readonly publish: (
    input: PublishInput,
  ) => Promise<AuthResult<{ remoteListId: string; revision: number }>>;
  readonly now: () => string;
  /** Where the on/off choice and what was last sent are kept (this computer, not the project). */
  readonly storage: { get(key: string): string | null; set(key: string, value: string): void };
  readonly debounceMs?: number;
  readonly retryMs?: number;
}

const ON_KEY = 'homecad.phone-sync';
const SENT_KEY = 'homecad.phone-sync.sent';

/** A short fingerprint of what the phone would see: the lines and their quantities. */
export function listFingerprint(built: BuiltList): string {
  let h = 0x811c9dc5;
  const text = built.list.lines
    .map((l) => `${l.lineKey}|${l.name}|${l.quantity}|${l.extPrice ?? ''}`)
    .join('\n');
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return `${built.list.lines.length}:${h.toString(16)}`;
}

/**
 * Keeps the phone's shopping lists up to date without being asked. Once the computer is signed in (one time, from Send to phone), it
 * watches the open project; a few seconds after the material list actually changes it sends the whole project's list and each saved
 * scope, one list each, grouped under the project's name on the phone. Lists that have not changed are not sent again. Plain TypeScript.
 */
export class PhoneSync {
  private state: PhoneSyncState;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private again = false;
  private detach: (() => void) | undefined;
  private sent: Record<string, string>;
  private lastAt: string | null = null;

  constructor(private readonly deps: PhoneSyncDeps) {
    this.sent = this.readSent();
    this.state = this.enabled() ? { status: 'idle', lastAt: null } : { status: 'off' };
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = (): PhoneSyncState => this.state;

  enabled(): boolean {
    return this.deps.storage.get(ON_KEY) !== 'off';
  }
  setEnabled(on: boolean): void {
    this.deps.storage.set(ON_KEY, on ? 'on' : 'off');
    if (on) {
      this.set({ status: 'idle', lastAt: this.lastAt });
      this.schedule(0);
    } else {
      clearTimeout(this.timer);
      this.set({ status: 'off' });
    }
  }

  /** Starts watching the project. Also call `poke` when the computer signs in. */
  start(): void {
    if (this.detach) return;
    this.detach = this.deps.store.subscribe(() => this.schedule());
    this.schedule();
  }
  stop(): void {
    this.detach?.();
    this.detach = undefined;
    clearTimeout(this.timer);
  }
  /** Syncs soon (after signing in, or a project was opened). */
  poke(): void {
    this.schedule(0);
  }

  private schedule(delay = this.deps.debounceMs ?? 4000): void {
    if (!this.enabled()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  /** Sends what is new now; resolves when done (tests await it). */
  async run(): Promise<void> {
    if (!this.enabled()) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      if (!(await this.deps.signedIn())) return this.set({ status: 'signed-out' });
      this.set({ status: 'syncing' });
      await this.syncProject();
      this.lastAt = this.deps.now();
      this.set({ status: 'idle', lastAt: this.lastAt });
    } catch (e) {
      this.set({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      this.schedule(this.deps.retryMs ?? 60_000);
    } finally {
      this.running = false;
      if (this.again) {
        this.again = false;
        this.schedule();
      }
    }
  }

  private async syncProject(): Promise<void> {
    const doc = this.deps.store.getDoc();
    const scopes: MaterialScope[] = [ALL_NEW_WORK, ...Object.values(doc.materialScopes)];
    for (const scope of scopes) {
      const current = this.deps.store.getDoc();
      if (current.id !== doc.id) return; // another project was opened meanwhile: it syncs on its own
      const built = await this.deps.runner(
        { doc: current, scope, options: { now: this.deps.now() } },
        new AbortController().signal,
      );
      const prior = current.sync.publishedLists[scope.id];
      const key = `${current.id}:${scope.id}`;
      const print = listFingerprint(built);
      if (this.sent[key] === print && prior) continue;
      if (built.list.lines.length === 0 && !prior) continue; // nothing to shop for yet
      const r = await this.deps.publish({
        list: built.list,
        name: scope.id === ALL_NEW_WORK.id ? 'Whole project' : scope.name,
        scopeDescription: scope.name,
        localProjectId: current.id,
        projectName: current.name,
        priorRemoteId: prior?.remoteListId,
      });
      if (!r.ok) throw new Error(r.message);
      const d = this.deps.bus.dispatch({
        type: 'sync.published',
        payload: {
          scopeKey: scope.id,
          remoteListId: r.value.remoteListId,
          revision: r.value.revision,
          publishedAt: this.deps.now(),
        },
      });
      if (!d.ok) throw new Error(d.error.message);
      this.sent[key] = print;
      this.writeSent();
    }
  }

  private readSent(): Record<string, string> {
    try {
      return JSON.parse(this.deps.storage.get(SENT_KEY) ?? '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }
  private writeSent(): void {
    this.deps.storage.set(SENT_KEY, JSON.stringify(this.sent));
  }
  private set(s: PhoneSyncState): void {
    this.state = s;
    for (const l of [...this.listeners]) l();
  }
}
