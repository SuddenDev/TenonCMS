import * as p from "@clack/prompts";
import { CmsError } from "../../client/index.ts";
import { loadConfig, remoteClient, type TargetFlags } from "../target.ts";
import { spinning } from "../ui.ts";

export type MediaFlags = TargetFlags & { force?: boolean };

type RegenerateResult = { rendered: number; removed: number; needsThumbnail?: number };

/** The part of the client that {@link regenerateRemote} uses. */
type MediaClient = {
  find(collection: "media", options: { populate: false }): Promise<{ id: string }[]>;
  findById(collection: "media", id: string, options: { populate: false }): Promise<unknown>;
  media: { regenerate(id: string, options: { force: boolean }): Promise<RegenerateResult> };
};

/**
 * `tenon media regenerate [--force]`: brings stored image variants in line with `media.images` after a config change.
 * `--force` renders every variant again. Without `--url` it runs `cms.media.regenerate()` on the config loaded here,
 * with `--url` {@link regenerateRemote} on the deployed instance.
 */
export async function mediaCommand(action: string | undefined, flags: MediaFlags) {
  if (action !== "regenerate") throw new Error("Usage: tenon media regenerate [--force]");
  const url = flags.url ?? process.env.TENON_URL;
  const force = flags.force === true;
  const run = url
    ? await remoteRun(url, flags["api-key"] ?? process.env.TENON_API_KEY)
    : await localRun(flags.config);

  const report = await spinning(
    force ? "Rendering every image again" : "Regenerating images",
    async (update) => regenerateReport(await run(force, update)),
    (report) => report.done,
  );
  if (report.previews) p.log.info(report.previews);
}

type Run = (force: boolean, update: (message: string) => void) => Promise<RegenerateResult>;

async function localRun(config: string | undefined): Promise<Run> {
  const cms = await loadConfig(config);
  if (!cms.media) throw new Error("The media library is off (`media: false`).");
  const media = cms.media;
  return async (force) => (await media.regenerate(undefined, { force }))!;
}

async function remoteRun(url: string, apiKey: string | undefined): Promise<Run> {
  const { client } = await remoteClient(url, apiKey);
  return (force, update) =>
    regenerateRemote(client, force, (done, total) =>
      update(`Regenerating images: ${done} of ${total}`),
    );
}

/**
 * Regenerates the files of a deployed instance with one request per file, so no request runs long on a host with a
 * time limit. A file that was deleted since the listing is skipped. Variants of files that no longer exist stay:
 * only a run over the whole library finds them, as `cms.media.regenerate()` without an id does.
 * @param onProgress Called after each file with the number of files done and their total.
 * @returns The summed counts of every file.
 * @throws When the instance has no media library, or its image provider stores no variants.
 */
export async function regenerateRemote(
  client: MediaClient,
  force: boolean,
  onProgress: (done: number, total: number) => void = () => {},
): Promise<RegenerateResult> {
  const files = await client.find("media", { populate: false }).catch((error) => {
    if (isNotFound(error)) throw new Error("The media library is off there (`media: false`).");
    throw error;
  });

  const total = { rendered: 0, removed: 0, needsThumbnail: 0 };
  for (const [i, { id }] of files.entries()) {
    const result = await client.media.regenerate(id, { force }).catch(async (error) => {
      if (!isNotFound(error)) throw error;
      // A missing route answers 404 like a missing file. Reading the file tells them apart.
      const deleted = await client
        .findById("media", id, { populate: false })
        .then(() => false, isNotFound);
      if (deleted) return undefined;
      throw new Error(
        "The image provider there stores no variants. There is nothing to regenerate.",
      );
    });
    total.rendered += result?.rendered ?? 0;
    total.removed += result?.removed ?? 0;
    total.needsThumbnail += result?.needsThumbnail ?? 0;
    onProgress(i + 1, files.length);
  }
  return total;
}

const isNotFound = (error: unknown) => error instanceof CmsError && error.status === 404;

/** What `tenon media regenerate` prints. `previews` is set when images without a provider have no admin preview yet. */
export function regenerateReport({ rendered, removed, needsThumbnail = 0 }: RegenerateResult) {
  const done =
    rendered && removed
      ? `Rendered ${rendered} variants, removed ${removed}`
      : rendered
        ? `Rendered ${rendered} variants`
        : removed
          ? `Removed ${removed} variants`
          : "Nothing to do";
  const previews = needsThumbnail
    ? `${needsThumbnail} images have no preview in the admin. The browser makes them: open Media in the admin and choose "Create missing previews".`
    : undefined;
  return previews ? { done, previews } : { done };
}
