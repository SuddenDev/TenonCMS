import { createRequire, findPackageJSON } from "node:module";

const { resolve } = createRequire(import.meta.url);

/**
 * The installed database packages that Nitro 3 MUST NOT bundle, for its `traceDeps`. Bundled, PGlite misses the files
 * next to its module, and `@libsql/client/web` loads the native `libsql`. Nitro warns about one that is missing.
 */
export function databasePackages() {
  return ["@electric-sql/pglite", "@libsql/client"].filter((name) => {
    try {
      return resolve(name);
    } catch {
      return false;
    }
  });
}

/**
 * Paths of the installed libsql native binaries, for Nitro's `traceInclude`. libsql loads them with a dynamic
 * require, which Nitro's file tracer cannot follow.
 * @returns The binary of the current platform. Binaries for other platforms are not installed. None without
 * `@libsql/client`, for a host on another database.
 */
export function libsqlBinaries() {
  let client: string;
  try {
    client = resolve("@libsql/client");
  } catch {
    return [];
  }
  const pkg = findPackageJSON("libsql", client)!;
  const require = createRequire(pkg);
  return Object.keys(require(pkg).optionalDependencies).flatMap((name) => {
    try {
      return [require.resolve(name)];
    } catch {
      // Binaries for other platforms are not installed.
      return [];
    }
  });
}
