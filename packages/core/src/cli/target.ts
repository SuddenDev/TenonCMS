import { createWriteStream, existsSync } from "node:fs";
import { readFile, rename, rm } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { LocalApi, UsersApi } from "../index.ts";
import {
  API_KEY_HEADER,
  type ArchiveCheck,
  type ArchiveCounts,
  createClient,
  type ExportOptions,
  type ImportCounts,
  type Manifest,
} from "../client/index.ts";
import { readCredential } from "./credentials.ts";
import { loadNuxtRuntimeConfig } from "./nuxt-runtime-config.ts";

/** Where `tenon backup`, `tenon restore` and `tenon prune` work: a config loaded here, or an instance over HTTP. */
export type Target = {
  /** The URL or the config file, for messages. */
  label: string;
  /** The host or the package name, for the file name of a backup. */
  name: string;
  /** Whether it is reached over HTTP, where a restore ends the CLI's session too. */
  remote: boolean;
  summary(options: ExportOptions): Promise<ArchiveCounts>;
  /** Writes the archive into `file`. A failed download leaves no file behind. */
  exportTo(file: string, options: ExportOptions, onBytes: (n: number) => void): Promise<void>;
  /** Checks a restore. Content the schema there does not have is listed as `unknown`, not as an error. */
  check(archive: Blob, manifest: Manifest): Promise<ArchiveCheck>;
  /** Restores with `mode: "replace"`. `skipUnknown` leaves out the content the schema there does not have. */
  restore(
    archive: Blob,
    options: { skipUnknown: boolean },
    onBytes: (n: number) => void,
  ): Promise<ImportCounts>;
  /** The rows of collections and globals that the schema there no longer has. Deletes them unless `dryRun`. */
  prune(options: { dryRun: boolean }): Promise<Record<string, number>>;
};

export type TargetFlags = { url?: string; "api-key"?: string; config?: string };

/** The `defineCms()` instance of a config loaded here. */
export type LocalCms = LocalApi & {
  users: UsersApi;
  /** The `admin.path`, or `undefined` with `admin: false`. */
  adminPath: string | undefined;
  auth(): Promise<{ options: { baseURL?: unknown } }>;
};

/**
 * `--url` (or `TENON_URL`) talks HTTP with `--api-key` (or `TENON_API_KEY`), else the session of `tenon login`.
 * Without a URL, it loads `--config` (default `tenon.config.ts`) here.
 * @throws When the URL has no key and no session, or the config cannot run here.
 */
export async function openTarget(flags: TargetFlags): Promise<Target> {
  const url = flags.url ?? process.env.TENON_URL;
  return url
    ? openRemote(url, flags["api-key"] ?? process.env.TENON_API_KEY)
    : openLocal(flags.config);
}

/**
 * A client for the instance at `url`, with `apiKey`, else the session of `tenon login`.
 * @throws When there is neither.
 */
export async function remoteClient(url: string, apiKey: string | undefined) {
  const origin = new URL(url).origin;
  const token = apiKey ? undefined : (await readCredential(origin))?.token;
  if (!apiKey && !token)
    throw new Error(`Not signed in to ${origin}. Run tenon login ${origin}, or pass --api-key.`);
  const fetchFn = originFetch(origin, async () => ({ apiKey, token }));
  return { origin, fetchFn, client: createClient({ baseUrl: origin, fetch: fetchFn }) };
}

/**
 * A `fetch` that signs requests to `origin` with what `credential()` returns at that moment: the API key, else the
 * session token. A request to another origin gets nothing: a presigned storage URL refuses a second credential.
 * Writes without a JSON body, like a DELETE, need the `Origin` for the CSRF check.
 */
export function originFetch(
  origin: string,
  credential: () => Promise<{ apiKey?: string; token?: string }>,
  fetchFn: typeof fetch = fetch,
): typeof fetch {
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    if (new URL(String(input instanceof Request ? input.url : input)).origin === origin) {
      const { apiKey, token } = await credential();
      if (apiKey) headers.set(API_KEY_HEADER, apiKey);
      else if (token) headers.set("authorization", `Bearer ${token}`);
      headers.set("origin", origin);
    }
    return fetchFn(input, { ...init, headers });
  };
}

async function openRemote(url: string, apiKey: string | undefined): Promise<Target> {
  const { origin, fetchFn, client } = await remoteClient(url, apiKey);
  return {
    label: origin,
    name: new URL(origin).hostname,
    remote: true,
    summary: (options) => client.exportSummary(options),
    async exportTo(file, options, onBytes) {
      const res = await fetchFn(await client.exportLink(options));
      if (!res.ok || !res.body) throw new Error(`The download failed with status ${res.status}`);
      await writeArchive(file, res.body, onBytes);
    },
    check: (_archive, manifest) =>
      client.checkImport(manifest, { mode: "replace", skipUnknown: true }),
    restore: (archive, { skipUnknown }, onBytes) =>
      client.import(archive, {
        mode: "replace",
        skipUnknown,
        onProgress: (p) => onBytes(p.loaded),
      }),
    prune: (options) => client.prune(options),
  };
}

async function openLocal(config = "tenon.config.ts"): Promise<Target> {
  const cms = await loadConfig(config);
  return {
    label: `the database of ${config}`,
    name: await packageName(),
    remote: false,
    summary: (options) => cms.exportSummary(options),
    exportTo: async (file, options, onBytes) =>
      writeArchive(file, await cms.export(options), onBytes),
    check: (archive) => cms.import(archive, { mode: "replace", dryRun: true, skipUnknown: true }),
    restore: (archive, { skipUnknown }) => cms.import(archive, { mode: "replace", skipUnknown }),
    prune: (options) => cms.prune(options),
  };
}

async function packageName() {
  const pkg = await readFile("package.json", "utf8").then(JSON.parse, () => ({}));
  return (pkg.name as string | undefined)?.split("/").at(-1) ?? basename(process.cwd());
}

/**
 * Loads the host's config through Vite, like its dev server, so TypeScript, its imports and `.client` modules work, as
 * in a server build. `astro:env/*` reads `process.env`, which gets `.env` first. Next to a `nuxt.config.*`,
 * `useRuntimeConfig()`, global or from `nuxt/server`, returns Nuxt's runtime config. A config that imports other
 * platform modules (`cloudflare:workers`) only runs on its platform.
 */
export async function loadConfig(config = "tenon.config.ts"): Promise<LocalCms> {
  const path = resolve(config);
  const { loadEnv, runnerImport } = await import("vite");
  const { clientModules } = await import("../integrations/vite/index.ts");
  const { bytesImports } = await import("../integrations/bytes-imports.ts");
  for (const [key, value] of Object.entries(loadEnv("production", process.cwd(), "")))
    process.env[key] ??= value;
  const runtimeConfig = await loadNuxtRuntimeConfig(process.cwd());
  if (runtimeConfig) Object.assign(globalThis, { useRuntimeConfig: () => runtimeConfig });
  const inline = { configFile: false as const, logLevel: "error" as const };
  try {
    const defaults = await astroEnvDefaults((id) => runnerImport(id, inline));
    const { module } = await runnerImport<{ default?: LocalCms }>(path, {
      ...inline,
      plugins: [clientModules({ server: true }), bytesImports(), astroEnv(defaults), nuxtServer()],
    });
    if (!module.default?.export) throw new Error(`${path} has no default export of defineCms()`);
    return module.default;
  } catch (error) {
    if (/cloudflare:/.test(String(error)))
      throw new Error(
        `${path} only runs on Cloudflare. Pass --url to reach the deployed instance.`,
        {
          cause: error,
        },
      );
    throw error;
  }
}

// `nuxt/server` with the global `useRuntimeConfig()` of `loadConfig()`. Outside a Nuxt server, its own is empty.
function nuxtServer() {
  const id = "\0tenon:nuxt-server";
  return {
    name: "tenon:nuxt-server",
    enforce: "pre" as const,
    // Vite asks no plugin about an installed package that it leaves external. `inline` is the environment of
    // `runnerImport()`.
    config: () => ({ environments: { inline: { resolve: { noExternal: ["nuxt"] } } } }),
    resolveId: (source: string) => (source === "nuxt/server" ? id : undefined),
    load: (loaded: string) =>
      loaded === id ? "export const useRuntimeConfig = globalThis.useRuntimeConfig;" : undefined,
  };
}

type AstroEnvSchema = Record<string, { default?: unknown }>;

// The defaults of `env.schema` in an `astro.config.*` next to the config, which `astro:env` would apply.
async function astroEnvDefaults(load: (id: string) => Promise<{ module: unknown }>) {
  const file = ["ts", "mjs", "js"].map((ext) => resolve(`astro.config.${ext}`)).find(existsSync);
  if (!file) return {};
  // Without the defaults, unset variables stay undefined, as without Astro.
  const module = await load(file).then(
    (r) => r.module,
    () => undefined,
  );
  const schema = (module as { default?: { env?: { schema?: AstroEnvSchema } } }).default?.env
    ?.schema;
  return Object.fromEntries(
    Object.entries(schema ?? {}).flatMap(([k, field]) =>
      field.default === undefined ? [] : [[k, field.default]],
    ),
  );
}

// `astro:env/server` and `astro:env/client` as `process.env` over the schema's defaults.
function astroEnv(defaults: Record<string, unknown>) {
  const prefix = "\0tenon:astro-env:";
  return {
    name: "tenon:astro-env",
    resolveId: (id: string) => (id.startsWith("astro:env/") ? prefix + id : undefined),
    load(id: string) {
      if (!id.startsWith(prefix)) return;
      const names = new Set([...Object.keys(defaults), ...Object.keys(process.env)]);
      return [...names]
        .filter((k) => /^[A-Za-z_$][\w$]*$/.test(k))
        .map(
          (k) =>
            `export const ${k} = process.env[${JSON.stringify(k)}] ?? ${JSON.stringify(defaults[k])};`,
        )
        .join("\n");
    },
  };
}

async function writeArchive(
  file: string,
  body: ReadableStream<Uint8Array>,
  onBytes: (n: number) => void,
) {
  const part = `${file}.part`;
  let bytes = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      onBytes((bytes += chunk.length));
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as never), count, createWriteStream(part));
    await rename(part, file);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}
