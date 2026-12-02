import type { PGliteInterface } from "@electric-sql/pglite";
import type { DatabaseOptions } from "../../db/create-db.ts";
import { pgliteDialect } from "../../db/adapters/pglite.ts";
import { lockFolder } from "./lock-folder.ts";

/**
 * The `database` of a CMS on PGlite: Postgres in WebAssembly, in memory or in a folder. A folder MUST stay open in one
 * process only, so this throws when another running process holds it.
 * @example
 * export default defineCms({ database: pglite(new PGlite("./.data/cms")), ... })
 */
export const pglite = (client: PGliteInterface): DatabaseOptions => {
  const folder = folderOf(client);
  if (folder) lockFolder(folder);
  return { dialect: pgliteDialect(client) };
};

/** The folder of a PGlite on the file system, from `new PGlite(dir)` or `file://dir`. Memory and browser storage have none. */
function folderOf(client: PGliteInterface) {
  const dir = "dataDir" in client ? client.dataDir : undefined;
  if (typeof dir !== "string") return undefined;
  if (dir.startsWith("file://")) return dir.slice("file://".length);
  return /^[a-z-]+:\/\//.test(dir) ? undefined : dir;
}
