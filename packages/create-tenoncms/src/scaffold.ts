import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, cp, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { join, resolve } from "node:path";
import { devUrl, readmeSetup } from "./next-steps.ts";
import {
  type AuthMethod,
  authPart,
  envExample,
  type EnvSource,
  fillMarkers,
  MCP_PART,
  SECRET_PART,
  sitePart,
  type Part,
} from "./stack.ts";

type Option = { label: string; hint?: string };
/** `templates/index.json`: what the prompts offer. */
export type TemplateIndex = {
  /**
   * `envModule` or `runtimeConfig`: where the config reads its environment variables. Default: `process.env`.
   * `headless`: the CMS can serve a site on another origin, so `auth.baseURL` reads `TENON_CMS_URL`.
   * `devUrl`: where the dev server listens, for `.mcp.json`. `devUrlByTarget` replaces it for a target whose dev server
   * listens elsewhere.
   */
  frameworks: Record<
    string,
    Option &
      EnvSource & {
        targets: string[];
        headless?: boolean;
        devUrl: string;
        devUrlByTarget?: Record<string, string>;
      }
  >;
  templates: Record<string, Option & { frameworks: string[] }>;
  /** `envFile`: the file for local secrets. Default: `.env`. */
  targets: Record<
    string,
    Option & {
      databases: string[];
      storages: string[];
      images: string[];
      emails: string[];
      envFile?: string;
    }
  >;
  databases: Record<string, Option>;
  storages: Record<string, Option>;
  /** The image providers. Each target lists its own, the first being the default. */
  images: Record<string, Option>;
  /** The email adapters. Each target lists its own, the first being the default. */
  emails: Record<string, Option>;
};

export type Choices = {
  name: string;
  /** `site.name`. Default: `Tenon`. */
  siteName?: string;
  framework: string;
  template: string;
  target: string;
  database: string;
  storage: string;
  /** The image provider, a layer in `_images/`. Default and `none`: originals only. */
  images?: string;
  /** The email adapter, a layer in `_emails/`. Default and `none`: no email. */
  email?: string;
  /** The sign-in methods. Default: password only. */
  auth?: AuthMethod[];
  /** The agent tools: `mcp: true` in the config and an `.mcp.json`. Default: on. */
  mcp?: boolean;
  /** The layers' `builds` are approved in `pnpm-workspace.yaml` for `pnpm`, and in `allowScripts` of `package.json` for `npm`. */
  pm?: string;
  /** The version `latest` of `tenoncms` becomes, without a range. `undefined` keeps `latest`. */
  tenonVersion?: string;
};

type PackageJson = Record<string, unknown> & {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

const SECRET = /^((?:NUXT_)?TENON_SECRET)=.*$/m;

/**
 * The templates folder: `source` itself when it is a local folder, else a giget download of it into a temporary
 * folder.
 * @throws The last error after 3 broken tarballs, or the first error of any other kind.
 */
export async function fetchTemplates(source: string) {
  if (existsSync(source)) return resolve(source);
  const { downloadTemplate } = await import("giget");
  for (let attempt = 1; ; attempt++) {
    try {
      const { dir } = await downloadTemplate(source, {
        dir: await mkdtemp(join(tmpdir(), "create-tenoncms-")),
        force: true,
      });
      return dir;
    } catch (error) {
      // giget writes its cache file in place. A scaffold that extracts it while another one downloads reads a broken
      // tarball. The next try finds the other download finished.
      if (attempt === 3 || (error as Error).name !== "ZlibError") throw error;
      await sleep(500 * attempt);
    }
  }
}

export async function readIndex(root: string): Promise<TemplateIndex> {
  return JSON.parse(await readFile(join(root, "index.json"), "utf8"));
}

/**
 * Copies the layers into `dir`: the template, the shared target, the framework's target, then the database, the
 * storage, the image provider and the email adapter, then `_auth/<method>/` for each sign-in method that has one. A target MAY have its own version of a database, storage, image provider or email adapter in `_databases/`, `_storages/`, `_images/` or `_emails/`. Later files
 * overwrite earlier ones; `package.json` files are merged instead. Then fills the markers of the copied files with each
 * layer's `part.json`, names the package (and on Cloudflare the Worker and its bucket), pins `tenoncms`, fills the README's `<!-- @tenon-setup -->`, writes
 * `.mcp.json` with the dev URL of the framework and target unless `mcp` is `false`, and writes the env file with a new `TENON_SECRET`.
 */
export async function scaffold(root: string, dir: string, choices: Choices) {
  const index = await readIndex(root);
  const target = join(root, "_targets", choices.target);
  const part = (kind: string, id: string) =>
    [join(target, kind, id), join(root, kind, id)].find((layer) => existsSync(layer));
  const template = join(root, choices.framework, choices.template);
  if (!existsSync(template))
    throw new Error(`No template ${choices.framework}/${choices.template}`);
  const auth = choices.auth ?? ["password"];
  const mcp = choices.mcp ?? true;
  const layers = [
    template,
    target,
    join(root, choices.framework, "_targets", choices.target),
    part("_databases", choices.database),
    part("_storages", choices.storage),
    choices.images && part("_images", choices.images),
    choices.email && part("_emails", choices.email),
    ...auth.map((method) => join(root, "_auth", method)),
  ].filter((layer): layer is string => !!layer && existsSync(layer));

  let pkg: PackageJson = {};
  const siteName = choices.siteName?.trim() || "Tenon";
  const parts: Part[] = [SECRET_PART];
  for (const layer of layers) {
    const read = async (file: string) => JSON.parse(await readFile(join(layer, file), "utf8"));
    if (existsSync(join(layer, "package.json")))
      pkg = mergePackageJson(pkg, await read("package.json"));
    if (existsSync(join(layer, "part.json"))) parts.push(await read("part.json"));
    const skip = ["package.json", "part.json", "_databases", "_storages", "_images", "_emails"].map(
      (name) => join(layer, name),
    );
    await cp(layer, dir, { recursive: true, force: true, filter: (src) => !skip.includes(src) });
  }
  const source = index.frameworks[choices.framework] ?? {};
  parts.push(authPart(auth, { headless: source.headless }), sitePart(siteName));
  if (mcp) parts.push(MCP_PART);

  for (const file of new Set(parts.flatMap((p) => Object.keys(p.files ?? {})))) {
    const path = join(dir, file);
    if (!existsSync(path)) throw new Error(`A part writes to ${file}, but the template has none`);
    await writeFile(path, fillMarkers(await readFile(path, "utf8"), file, parts, source));
  }
  const ignore = parts.flatMap((p) => p.ignore ?? []);
  if (ignore.length) await appendFile(join(dir, ".gitignore"), `${ignore.join("\n")}\n`);
  const builds = [...new Set(parts.flatMap((p) => p.builds ?? []))].sort();
  if (choices.pm === "pnpm" && builds.length)
    await writeFile(
      join(dir, "pnpm-workspace.yaml"),
      `allowBuilds:\n${builds.map((name) => `  ${name}: true\n`).join("")}`,
    );
  const envFile = index.targets[choices.target]?.envFile ?? ".env";
  await writeFile(
    join(dir, `${envFile}.example`),
    envExample(parts, source.runtimeConfig ? "NUXT_" : ""),
  );

  pkg.name = choices.name;
  if (choices.pm === "npm" && builds.length)
    pkg.allowScripts = Object.fromEntries(builds.map((name) => [name, true]));
  if (pkg.dependencies?.tenoncms === "latest" && choices.tenonVersion)
    pkg.dependencies.tenoncms = `^${choices.tenonVersion}`;
  await writeFile(join(dir, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);
  // Two sites on one Cloudflare account MUST NOT share a Worker or a bucket.
  const wrangler = join(dir, "wrangler.jsonc");
  if (existsSync(wrangler))
    await writeFile(
      wrangler,
      (await readFile(wrangler, "utf8")).replaceAll("tenon-site", toWorkerName(choices.name)),
    );
  const readme = join(dir, "README.md");
  if (existsSync(readme))
    await writeFile(
      readme,
      (await readFile(readme, "utf8")).replace(
        "<!-- @tenon-setup -->",
        readmeSetup(choices, index, siteName),
      ),
    );
  if (mcp) await writeMcpConfig(dir, devUrl(choices, index));
  await writeEnvFiles(dir);
}

/** `b` over `a`. `scripts` and both dependency lists merge key by key; dependencies stay sorted. */
export function mergePackageJson(a: PackageJson, b: PackageJson): PackageJson {
  const merged: PackageJson = { ...a, ...b };
  if (a.scripts || b.scripts) merged.scripts = { ...a.scripts, ...b.scripts };
  for (const key of ["dependencies", "devDependencies"] as const)
    if (a[key] || b[key])
      merged[key] = Object.fromEntries(
        Object.entries({ ...a[key], ...b[key] }).sort(([x], [y]) => x.localeCompare(y)),
      );
  return merged;
}

/** A valid npm package name from a folder name. */
export function toPackageName(name: string) {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-~._]+/g, "-")
      .replace(/^[-._]+|-+$/g, "") || "tenon-site"
  );
}

/**
 * A Worker name from a package name: lowercase letters, digits and dashes. At most 57 characters, so that the bucket
 * `<name>-media` stays within R2's 63.
 */
export function toWorkerName(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 57)
      .replace(/^-+|-+$/g, "") || "tenon-site"
  );
}

/** Lets a coding agent write content through `tenon mcp` instead of a seed script. */
async function writeMcpConfig(dir: string, devUrl: string | undefined) {
  if (!devUrl) return;
  await writeFile(
    join(dir, ".mcp.json"),
    `${JSON.stringify(
      { mcpServers: { tenon: { command: "npx", args: ["tenon", "mcp", "--url", devUrl] } } },
      null,
      2,
    )}\n`,
  );
}

async function writeEnvFiles(dir: string) {
  for (const file of await readdir(dir)) {
    const match = /^(\..+)\.example$/.exec(file);
    if (!match || existsSync(join(dir, match[1]!))) continue;
    const text = await readFile(join(dir, file), "utf8");
    const secret = randomBytes(32).toString("hex");
    await writeFile(join(dir, match[1]!), text.replace(SECRET, `$1=${secret}`), { mode: 0o600 });
  }
}
