import type { SyncChoice } from "@core/content/writes/sync-structure";
import {
  client,
  type Data,
  type Fields,
  type Lock,
  type Version,
  type VersionWithData,
} from "@/shared/api";
import { withLinkedDeletion } from "@/shared/linked-deletion";

type Doc = Record<string, unknown>;
type Language = { locale?: string };
type Save = Language & { updatedAt?: string };

/**
 * The client calls of one document or one global under the same names, so both are edited through one path. The
 * caller passes the language, and for a write the `updatedAt` it builds on.
 */
export type EntryApi = {
  find: (options: Language & { fallback?: boolean }) => Promise<Doc>;
  save: (data: Data<Fields>, options: Save) => Promise<Doc>;
  saveDraft: (data: Data<Fields>, options: Save) => Promise<Doc>;
  publish: (options: Save) => Promise<Doc>;
  unpublish: (options: Save) => Promise<Doc>;
  /** Drops the draft of one language, or of every language with `all`. `null`: the entry is deleted with it. */
  discard: (options: Language & { all?: boolean }) => Promise<Doc | null>;
  copyLocale: (from: string, to: string) => Promise<unknown>;
  removeLocale: (locale: string) => Promise<unknown>;
  setSyncStructure: (sync: SyncChoice, options: Language & { dryRun: boolean }) => Promise<unknown>;
  versions: (options: Language) => Promise<Version[]>;
  version: (id: string) => Promise<VersionWithData>;
  restoreVersion: (id: string) => Promise<unknown>;
  lock: (takeover: boolean) => Promise<Lock>;
  unlock: () => Promise<unknown>;
};

/** The calls of a stored document. `id` is read on every call, so a new document works after its first save. */
export const documentApi = (name: string, id: () => string): EntryApi => ({
  find: (options) => client.findById(name, id(), { populate: false, ...options }),
  save: (data, options) => client.update(name, id(), data, options),
  saveDraft: (data, options) => client.updateDraft(name, id(), data, options),
  publish: (options) => client.publish(name, id(), options),
  unpublish: (options) => client.unpublish(name, id(), options),
  // A document that was never published is deleted, so the user decides about its links first.
  discard: (options) =>
    withLinkedDeletion((linked) => client.discard(name, id(), { ...options, ...linked })),
  copyLocale: (from, to) => client.copyLocale(name, id(), { from, to }),
  removeLocale: (locale) => client.removeLocale(name, id(), locale),
  setSyncStructure: (sync, options) => client.setSyncStructure(name, id(), sync, options as never),
  versions: (options) => client.versions(name, id(), options),
  version: (version) => client.version(name, id(), version),
  restoreVersion: (version) => client.restoreVersion(name, id(), version),
  lock: (takeover) => client.lock(name, id(), { takeover }),
  unlock: () => client.unlock(name, id()),
});

/** The calls of a global. */
export const globalApi = (name: string): EntryApi => ({
  find: (options) => client.getGlobal(name, { populate: false, ...options }),
  save: (data, options) => client.setGlobal(name, data, options),
  saveDraft: (data, options) => client.setGlobalDraft(name, data, options),
  publish: (options) => client.publishGlobal(name, options),
  unpublish: (options) => client.unpublishGlobal(name, options),
  discard: (options) => client.discardGlobal(name, options),
  copyLocale: (from, to) => client.copyGlobalLocale(name, { from, to }),
  removeLocale: (locale) => client.removeGlobalLocale(name, locale),
  setSyncStructure: (sync, options) => client.setGlobalSyncStructure(name, sync, options as never),
  versions: (options) => client.globalVersions(name, options),
  version: (version) => client.globalVersion(name, version),
  restoreVersion: (version) => client.restoreGlobalVersion(name, version),
  lock: (takeover) => client.lockGlobal(name, { takeover }),
  unlock: () => client.unlockGlobal(name),
});
