import type { AuthMethod } from "./stack.ts";
import type { Choices, TemplateIndex } from "./scaffold.ts";

const BUCKET_CORS =
  "Its CORS MUST allow PUT from the site and expose ETag: https://tenoncms.com/docs/guide/databases-and-storage/media-storage#allow-uploads-from-the-admin";
/** The variable with the URL of each hosted image provider. */
const IMAGE_URLS: Record<string, string> = {
  imgix: "IMGIX_URL",
  cloudinary: "CLOUDINARY_BASE_URL",
  imagekit: "IMAGEKIT_URL",
  bunny: "BUNNY_URL",
  imgproxy: "IMGPROXY_URL",
  thumbor: "THUMBOR_URL",
};

/** The commands that start the project once its dependencies are installed. */
export function devCommands(pm: string, target: string) {
  return [...(target === "cloudflare" ? [`${pm} run types`] : []), `${pm} run dev`];
}

/** What the stack needs before it runs or deploys: variables to set and config to add. The CLI and the README show them. */
export function setupNotes(choices: Choices, index: TemplateIndex) {
  const { target, database, storage, images = "", email, auth = ["password"] } = choices;
  const env = index.frameworks[choices.framework]?.runtimeConfig ? "NUXT_" : "";
  const envFile = index.targets[target]?.envFile ?? ".env";
  const notes: string[] = [];

  if (database === "postgres")
    notes.push(`Set ${env}DATABASE_URL in ${envFile} to your Postgres database.`);
  if (storage === "s3")
    notes.push(
      `Set the bucket in ${envFile}: ${env}S3_BUCKET and the ${env}AWS_* keys. ${BUCKET_CORS}`,
    );
  if (storage === "r2" && target !== "cloudflare")
    notes.push(
      `Set the bucket in ${envFile}: ${env}CLOUDFLARE_ACCOUNT_ID, ${env}R2_BUCKET and the ${env}R2_* keys. ${BUCKET_CORS}`,
    );
  if (target === "vercel")
    notes.push(
      `On Vercel, set the variables of ${envFile} in the project settings.${database === "libsql" ? ` ${env}DATABASE_URL MUST be a Turso URL there.` : ""}`,
    );
  if (IMAGE_URLS[images]) notes.push(`Set ${env}${IMAGE_URLS[images]} in ${envFile}.`);
  if (images === "vercel")
    notes.push(
      "Vercel Image Optimization needs `images` in the Vercel config: https://tenoncms.com/docs/guide/deployment/vercel",
    );
  if (email === "smtp")
    notes.push(`Set the SMTP server and sender in ${envFile}: ${env}SMTP_* and ${env}EMAIL_FROM.`);
  else if (email === "cloudflare")
    notes.push(
      `Set ${target === "cloudflare" ? "" : `${env}CLOUDFLARE_ACCOUNT_ID, ${env}CLOUDFLARE_EMAIL_API_TOKEN and `}${env}EMAIL_FROM in ${envFile}. The sender's domain MUST be onboarded to Cloudflare Email Service: https://tenoncms.com/docs/core/operations/email/cloudflare`,
    );
  else if (auth.includes("magic-link") || auth.includes("email-otp"))
    notes.push(
      "Magic links and email codes need `email` in tenon.config.ts: https://tenoncms.com/docs/core/operations/email. Until then, `npx tenon users recover <email>` prints a sign-in link.",
    );
  return notes;
}

export function firstUserNote(auth: AuthMethod[]) {
  return auth.includes("password")
    ? "Open /admin to create the first admin user."
    : "Open /admin to create the first admin user. It needs no password. `npx tenon users create` works too.";
}

/** Where the dev server of the framework and target listens. */
export function devUrl(choices: Choices, index: TemplateIndex) {
  const framework = index.frameworks[choices.framework];
  return framework?.devUrlByTarget?.[choices.target] ?? framework?.devUrl;
}

/**
 * How a coding agent gets its session for the server in `.mcp.json`.
 * @returns `undefined` without the agent tools or without a dev URL, because no `.mcp.json` exists then.
 */
export function agentNote(choices: Choices, index: TemplateIndex) {
  const url = devUrl(choices, index);
  if (choices.mcp === false || !url) return;
  return `To let a coding agent write content, sign it in: \`npx tenon login ${url}\`. The \`.mcp.json\` connects it.`;
}

/** The top of a project's README, in place of its `<!-- @tenon-setup -->`: the title, the stack and how to start. */
export function readmeSetup(choices: Choices, index: TemplateIndex, siteName: string) {
  const pm = choices.pm ?? "npm";
  const notes = setupNotes(choices, index);
  const agent = agentNote(choices, index);
  const label = (options: Record<string, { label: string }>, id: string) =>
    options[id]?.label ?? id;

  return [
    `# ${siteName}`,
    "",
    `${label(index.frameworks, choices.framework)} with [tenoncms](https://tenoncms.com/docs), from the \`${choices.template}\` starter of \`create-tenoncms\`.`,
    "",
    `- Runs on: ${label(index.targets, choices.target)}`,
    `- Database: ${label(index.databases, choices.database)}`,
    `- Media: ${label(index.storages, choices.storage)}`,
    ...(notes.length ? ["", "## Before you start", "", ...notes.map((note) => `- ${note}`)] : []),
    "",
    "## Run it",
    "",
    `1. Install the dependencies: \`${pm} install\``,
    `2. Start the dev server: ${devCommands(pm, choices.target)
      .map((command) => `\`${command}\``)
      .join(", then ")}`,
    `3. ${firstUserNote(choices.auth ?? ["password"])}`,
    ...(agent ? [`4. ${agent}`] : []),
  ].join("\n");
}
