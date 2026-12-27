/** An environment variable a part reads as `$NAME` in its code. */
export type EnvVar = {
  name: string;
  comment?: string;
  /** The value in `.env.example`. Without it, the line is commented out. */
  example?: string;
  default?: string;
  optional?: boolean;
  url?: boolean;
  min?: number;
};

/**
 * Where the config reads its variables: `process.env` by default, imports from `envModule` (Astro), or Nuxt's
 * `useRuntimeConfig()`, with the values in `runtimeConfig` of `nuxt.config.ts` and `NUXT_` before each name.
 */
export type EnvSource = { envModule?: string; runtimeConfig?: boolean };

/** `media` lines go inside one `media: { … }` option, shared by the storage and image layers. */
type Blocks = { imports?: string[]; setup?: string[]; options?: string[]; media?: string[] };

/**
 * `part.json` of a layer: the code it adds per file, its environment variables, `.gitignore` lines, and `builds`: the
 * dependencies whose install scripts MUST run. pnpm skips them unless approved.
 */
export type Part = {
  files?: Record<string, Blocks>;
  env?: EnvVar[];
  ignore?: string[];
  builds?: string[];
};

/** Every project has one. It comes first. */
export const SECRET_PART: Part = {
  files: {
    "tenon.config.ts": {
      options: [
        "// Signs sessions and tokens. It MUST stay secret, so it comes from the environment.",
        "secret: $TENON_SECRET,",
      ],
    },
  },
  env: [
    {
      name: "TENON_SECRET",
      comment: "Signs sessions and tokens. At least 32 characters.",
      example: "change-me-to-at-least-32-random-chars-please",
      min: 32,
    },
  ],
};

/** Turns the agent tools on. Core leaves them off. */
export const MCP_PART: Part = {
  files: {
    "tenon.config.ts": {
      options: [
        "// Lets AI agents read and write content as a signed-in user. Remove it to turn them off.",
        "mcp: true,",
      ],
    },
  },
};

/** The `site` block: the name, and the public origin from `TENON_SITE_URL`, which development leaves unset. */
export function sitePart(name: string): Part {
  return {
    files: {
      "tenon.config.ts": {
        options: [
          "// The public origin, detected in development, and the name the admin shows.",
          "// Visitors see the site title from Settings in the admin.",
          `site: { url: $TENON_SITE_URL, name: ${JSON.stringify(name)} },`,
        ],
      },
    },
    env: [
      {
        name: "TENON_SITE_URL",
        comment: "The public origin of the site. Set it in production; development detects it.",
        optional: true,
        url: true,
      },
    ],
  };
}

export const AUTH_METHODS = ["password", "passkey", "magic-link", "email-otp"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];

const AUTH_PLUGINS: Record<Exclude<AuthMethod, "password">, { plugin: string; from: string }> = {
  passkey: { plugin: "passkey", from: "@better-auth/passkey" },
  "magic-link": { plugin: "magicLink", from: "tenoncms/auth" },
  "email-otp": { plugin: "emailOTP", from: "tenoncms/auth" },
};

const CMS_URL: EnvVar = {
  name: "TENON_CMS_URL",
  comment:
    "The CMS origin, when the site runs on another one. Set it with TENON_SITE_URL, else sign-in uses the site's origin.",
  optional: true,
  url: true,
};

/**
 * The one `auth` block for the sign-in methods. Password alone writes nothing, because it is core's default. The
 * passkey package comes from the `_auth/passkey` layer.
 * @param options.headless The CMS can serve a site on another origin, so `auth.baseURL` reads `TENON_CMS_URL`.
 */
export function authPart(methods: AuthMethod[], { headless = false } = {}): Part {
  const plugins = methods.flatMap((method) => (method === "password" ? [] : AUTH_PLUGINS[method]));
  const password = methods.includes("password");
  if (password && !plugins.length && !headless) return {};

  const from = [...new Set(plugins.map((p) => p.from))];
  const imports = from.map((module) => {
    const names = plugins.filter((p) => p.from === module).map((p) => p.plugin);
    return importLine(names.sort(), module);
  });
  const options = [
    "auth: {",
    ...(headless ? ["  baseURL: $TENON_CMS_URL,"] : []),
    ...(password ? [] : ["  emailAndPassword: { enabled: false },"]),
    ...(plugins.length ? [`  plugins: [${plugins.map((p) => `${p.plugin}()`).join(", ")}],`] : []),
    "},",
  ];
  return {
    files: { "tenon.config.ts": { imports, options } },
    ...(headless && { env: [CMS_URL] }),
  };
}

/**
 * Reads `--auth password,passkey`.
 * @throws For an unknown method or an empty list.
 */
export function requireAuthMethods(list: string): AuthMethod[] {
  const methods = list
    .split(",")
    .map((method) => method.trim())
    .filter(Boolean);
  const unknown = methods.filter((method) => !AUTH_METHODS.includes(method as AuthMethod));
  if (unknown.length)
    throw new Error(`${unknown.join(", ")} is not one of ${AUTH_METHODS.join(", ")}`);
  if (!methods.length) throw new Error(`--auth needs one of ${AUTH_METHODS.join(", ")}`);
  return methods as AuthMethod[];
}

const MARKER = /^(\s*)\/\/ @tenon-(imports|options|env|runtime-config)$/;

/**
 * Replaces each `// @tenon-imports`, `// @tenon-options`, `// @tenon-env` (Astro's env schema) and
 * `// @tenon-runtime-config` (Nuxt's `runtimeConfig`) line of `text` with the parts' code for `file`, indented like the
 * marker. `$NAME` reads the variable from `source`.
 * @throws When the code reads a variable no part declares.
 */
export function fillMarkers(
  text: string,
  file: string,
  parts: Part[],
  { envModule, runtimeConfig }: EnvSource = {},
) {
  const env = envVars(parts);
  const used = new Set<string>();
  const code = (line: string) =>
    line.replace(/\$([A-Z][A-Z0-9_]*)/g, (_, name: string) => {
      const variable = env.get(name);
      if (!variable) throw new Error(`${file} reads $${name}, but no part declares it`);
      used.add(name);
      if (runtimeConfig) return readRuntimeConfig(variable);
      return envModule ? name : readProcessEnv(variable);
    });

  const blocks = parts.flatMap((part) => part.files?.[file] ?? []);
  const setup = blocks.flatMap((block) => block.setup ?? []).map(code);
  const options = withMedia(blocks).map(code);
  const imports = [...new Set(blocks.flatMap((block) => block.imports ?? []))];
  if (envModule && used.size) imports.unshift(importLine([...used].sort(), envModule));
  if (runtimeConfig && used.size) {
    imports.unshift(importLine(["useRuntimeConfig"], "nuxt/server"));
    setup.unshift("const config = useRuntimeConfig();");
  }

  const fill = {
    imports: setup.length ? [...imports, "", ...setup] : imports,
    options,
    env: [...env.values()].map(astroEnvField),
    "runtime-config": [...env.values()].map(
      (v) => `${camelCase(v.name)}: ${JSON.stringify(v.default ?? "")},`,
    ),
  };
  return text
    .split("\n")
    .flatMap((line) => {
      const match = MARKER.exec(line);
      if (!match) return [line];
      const [, indent, marker] = match as unknown as [string, string, keyof typeof fill];
      return fill[marker].map((added) => (added ? indent + added : added));
    })
    .join("\n");
}

/** `.env.example`: the variables of each part with their comments, one block per part, names after `prefix`. */
export function envExample(parts: Part[], prefix = "") {
  const seen = new Set<string>();
  const blocks = parts
    .map((part) => (part.env ?? []).filter((v) => !seen.has(v.name) && seen.add(v.name)))
    .filter((vars) => vars.length)
    .map((vars) =>
      vars
        .flatMap((variable) => [
          ...(variable.comment ? [`# ${variable.comment}`] : []),
          variable.example === undefined
            ? `# ${prefix}${variable.name}=${variable.default ?? ""}`
            : `${prefix}${variable.name}=${variable.example}`,
        ])
        .join("\n"),
    );
  return `${blocks.join("\n\n")}\n`;
}

// The options of `blocks`, with every `media` line in one `media` block where the first one is.
function withMedia(blocks: Blocks[]) {
  const media = blocks.flatMap((block) => block.media ?? []);
  const first = blocks.findIndex((block) => block.media?.length);
  return blocks.flatMap((block, i) => [
    ...(block.options ?? []),
    ...(i === first ? ["media: {", ...media.map((line) => `  ${line}`), "},"] : []),
  ]);
}

function importLine(names: string[], from: string) {
  const line = `import { ${names.join(", ")} } from "${from}";`;
  return line.length <= 100 ? line : `import {\n  ${names.join(",\n  ")},\n} from "${from}";`;
}

function envVars(parts: Part[]) {
  return new Map(parts.flatMap((part) => part.env ?? []).map((v) => [v.name, v]));
}

function readProcessEnv({ name, default: fallback, optional }: EnvVar) {
  if (fallback !== undefined) return `process.env.${name} ?? ${JSON.stringify(fallback)}`;
  return optional ? `process.env.${name}` : `process.env.${name}!`;
}

// The default lives in `runtimeConfig`, so a value is always a string. An empty optional one means unset.
function readRuntimeConfig({ name, optional }: EnvVar) {
  return `config.${camelCase(name)}${optional ? " || undefined" : ""}`;
}

/** `DATABASE_URL` → `databaseUrl`, the key that Nuxt reads from `NUXT_DATABASE_URL`. */
function camelCase(name: string) {
  return name.toLowerCase().replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

function astroEnvField({ name, default: fallback, optional, url, min }: EnvVar) {
  const options = [
    'context: "server"',
    'access: "secret"',
    min && `min: ${min}`,
    url && "url: true",
    fallback !== undefined && `default: ${JSON.stringify(fallback)}`,
    optional && "optional: true",
  ].filter(Boolean);
  return `${name}: envField.string({ ${options.join(", ")} }),`;
}
