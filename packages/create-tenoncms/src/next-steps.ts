import type { AuthMethod } from "./stack.ts";
import type { Choices, TemplateIndex } from "./scaffold.ts";

const BUCKET_CORS =
  "Its CORS MUST allow PUT from the site and expose ETag: https://github.com/SuddenDev/TenonCMS/blob/main/docs/guide/media.md#s3-and-r2";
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
      "Vercel Image Optimization needs `images` in the Vercel config: https://github.com/SuddenDev/TenonCMS/blob/main/docs/guide/media.md#vercel",
    );
  if (email === "smtp")
    notes.push(`Set the SMTP server and sender in ${envFile}: ${env}SMTP_* and ${env}EMAIL_FROM.`);
  else if (email === "cloudflare")
    notes.push(
      `Set ${target === "cloudflare" ? "" : `${env}CLOUDFLARE_ACCOUNT_ID, ${env}CLOUDFLARE_EMAIL_API_TOKEN and `}${env}EMAIL_FROM in ${envFile}. The sender's domain MUST be onboarded to Cloudflare Email Service: https://github.com/SuddenDev/TenonCMS/blob/main/docs/guide/email.md#cloudflare-email-service`,
    );
  else if (auth.includes("magic-link") || auth.includes("email-otp"))
    notes.push(
      "Magic links and email codes need `email` in tenon.config.ts: https://github.com/SuddenDev/TenonCMS/blob/main/docs/guide/email.md. Until then, `npx tenon users recover <email>` prints a sign-in link.",
    );
  return notes;
}

export function firstUserNote(auth: AuthMethod[]) {
  return auth.includes("password")
    ? "Open /admin to create the first admin user."
    : "Open /admin to create the first admin user. It needs no password. `npx tenon users create` works too.";
}

/** The top of a project's README, in place of its `<!-- @tenon-setup -->`: the title, the stack and how to start. */
export function readmeSetup(choices: Choices, index: TemplateIndex, siteName: string) {
  const pm = choices.pm ?? "npm";
  const notes = setupNotes(choices, index);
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
  ].join("\n");
}
