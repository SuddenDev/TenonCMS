import { readFile, realpath, stat } from "node:fs/promises";
import { basename, resolve, sep } from "node:path";
import { z } from "zod";
import { createClient } from "../../client/index.ts";
import { typeOfFilename } from "../../media/library/names.ts";
import { BridgeError } from "./bridge.ts";

const uploadInput = z.object({
  path: z.string(),
  alt: z.string().optional(),
  folder: z.string().optional(),
  mimeType: z.string().optional(),
});

/**
 * `upload_media`: sends a file of `cwd` through the instance's upload routes and sets its alt text.
 * @returns A function that resolves to the media document.
 */
export function uploader(origin: string, fetchFn: typeof fetch, cwd = process.cwd()) {
  const client = createClient({ baseUrl: origin, fetch: fetchFn });

  return async (input: unknown) => {
    const { path, alt, folder, mimeType } = uploadInput.parse(input);
    const file = await resolveUpload(cwd, path);
    const type = mimeType ?? typeOfFilename(file);
    if (!type) throw new BridgeError(`Unknown file type of ${path}. Pass mimeType.`);

    const blob = new File([await readFile(file)], basename(file), { type });
    const media = await client.media.upload(blob, { folder });
    return alt ? client.media.update(media.id, { alt }) : media;
  };
}

/**
 * The real path of an upload. It MUST lie inside `cwd`, symlinks followed, so an agent cannot read other files of
 * the machine through the bridge. A path outside is refused before the disk is read, so an agent cannot probe
 * which files exist there.
 * @throws {BridgeError} For a missing file, a folder and a path outside `cwd`.
 */
export async function resolveUpload(cwd: string, path: string): Promise<string> {
  const root = await realpath(cwd);
  const outside = (file: string) => !file.startsWith(root + sep);
  const refused = () =>
    new BridgeError(
      `Refused: ${path} is outside the project folder. Call create_upload and send the file with curl.`,
    );

  if (outside(resolve(root, path))) throw refused();
  const file = await realpath(resolve(root, path)).catch(() => {
    throw new BridgeError(`No file at ${path}.`);
  });
  if (outside(file)) throw refused();
  if (!(await stat(file)).isFile()) throw new BridgeError(`${path} is not a file.`);
  return file;
}
