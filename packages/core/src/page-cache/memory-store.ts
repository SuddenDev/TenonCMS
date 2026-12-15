import type { PageStore, StoredPage } from "./stores.ts";

// ponytail: one fixed limit for all sites. Make it an option of `cache` when a site needs another one.
const MAX_BYTES = 64 * 1024 * 1024;

/**
 * A page store in the memory of the process, for a server that keeps running, such as Node. It holds at most
 * `maxBytes` of HTML and drops the pages that were read longest ago. Each process has its own, and a restart
 * empties it.
 */
export function memoryStore(maxBytes = MAX_BYTES, now: () => number = Date.now): PageStore {
  const entries = new Map<string, { page: StoredPage; expires: number; bytes: number }>();
  let total = 0;

  const drop = (key: string) => {
    total -= entries.get(key)?.bytes ?? 0;
    entries.delete(key);
  };

  return {
    async get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expires <= now()) return void drop(key);
      // A Map keeps the order of insertion, so a read moves the page to the young end.
      entries.delete(key);
      entries.set(key, entry);
      return entry.page;
    },
    async set(key, page, maxAge) {
      drop(key);
      // A JavaScript string takes two bytes per character.
      const bytes = page.body.length * 2;
      if (bytes > maxBytes) return;
      entries.set(key, { page, expires: now() + maxAge * 1000, bytes });
      total += bytes;
      for (const oldest of entries.keys()) {
        if (total <= maxBytes) break;
        drop(oldest);
      }
    },
  };
}
