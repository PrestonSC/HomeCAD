import {
  PlatformError,
  type FileRef,
  type OpenedFile,
  type PlatformAdapter,
  type RecentFile,
} from '../platform/types';
import { addRecent, removeRecent } from '../platform/recents';

/** An in-memory `PlatformAdapter` for tests: scripted dialogs, recorded calls. */
export function fakePlatform(options: { canSaveInPlace?: boolean } = {}) {
  const files = new Map<string, Uint8Array>();
  const appFiles = new Map<string, Uint8Array>();
  const calls: string[] = [];
  const exported = new Map<string, Uint8Array>();
  const state = {
    nextOpen: null as OpenedFile | null,
    nextSaveAs: 'cancel' as 'cancel' | FileRef,
    confirmAnswer: true,
    failSave: null as Error | null,
    recents: [] as RecentFile[],
    titles: [] as string[],
  };
  let id = 0;
  const platform: PlatformAdapter = {
    kind: 'browser',
    canSaveInPlace: options.canSaveInPlace ?? true,
    async openProject() {
      calls.push('openProject');
      return state.nextOpen;
    },
    async openRecent(ref) {
      calls.push(`openRecent:${ref.id}`);
      const bytes = files.get(ref.id);
      if (!bytes) throw new PlatformError('NOT_FOUND', `${ref.name}: the file no longer exists`);
      return { ref, bytes };
    },
    async saveProject(bytes, target) {
      calls.push(`saveProject:${target.id}`);
      if (state.failSave) throw state.failSave;
      files.set(target.id, bytes);
      return target;
    },
    async saveProjectAs(bytes, suggested) {
      calls.push(`saveProjectAs:${suggested}`);
      if (state.failSave) throw state.failSave;
      if (state.nextSaveAs === 'cancel') return null;
      files.set(state.nextSaveAs.id, bytes);
      return state.nextSaveAs;
    },
    async exportFile(bytes, name) {
      calls.push(`exportFile:${name}`);
      exported.set(name, bytes);
      return true;
    },
    async readAppFile(name) {
      return appFiles.get(name) ?? null;
    },
    async writeAppFile(name, bytes) {
      appFiles.set(name, bytes);
    },
    async removeAppFile(name) {
      appFiles.delete(name);
    },
    async listAppFiles(prefix = '') {
      return [...appFiles.keys()].filter((n) => n.startsWith(prefix)).sort();
    },
    async getRecents() {
      return state.recents;
    },
    async addRecent(entry) {
      state.recents = addRecent(state.recents, entry);
    },
    async removeRecent(rid) {
      state.recents = removeRecent(state.recents, rid);
    },
    async clearRecents() {
      state.recents = [];
    },
    async openExternal() {},

    async setWindowTitle(title) {
      state.titles.push(title);
    },
    async confirm(message) {
      calls.push(`confirm:${message}`);
      return state.confirmAnswer;
    },
  };
  return {
    platform,
    files,
    appFiles,
    exported,
    calls,
    state,
    ref: (name: string): FileRef => ({ id: `id${++id}`, name }),
  };
}
