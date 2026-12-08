import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { LocalApi } from "../../cms/api/local-api.ts";
import { defineTool, type McpTool } from "./types.ts";

export const createUploadTool = defineTool({
  name: "create_upload",
  description:
    'Starts the upload of a file from any folder and returns { id, partSize, parts }. Send each part with: curl -i -T <file> "<url>". The URLs need no token. Keep the ETag of each part: a URL on this site answers JSON with etag, any other URL sends the ETag header. A file larger than partSize has several parts: split it with split -b <partSize> and send the pieces in order. Then call complete_upload with the ETags. If curl cannot resolve or reach the host (curl error 6 or 7), your shell has no network: call upload_from_url instead.',
  input: z.object({
    filename: z.string().describe("The file's name, like hero.jpg."),
    mimeType: z.string().describe("The file's type, like image/jpeg."),
    size: z.number().int().min(0).describe("The file's size in bytes."),
    folder: z.string().optional().describe("The folder in the media library."),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false },
  run: ({ uploads }, input) => uploads!.create(input),
});

// ponytail: the agent sends the ETags back. Core sees them in `putPart()` and could keep them, which needs a table of
// parts in both migrations. Add it when agents keep failing here.
export const completeUploadTool = defineTool({
  name: "complete_upload",
  description:
    "Finishes an upload once every part is sent and returns the media document. Put its id into an image or file field. Pass every part in parts with the ETag its upload answered.",
  input: z.object({
    id: z.string().describe("The id that create_upload returned."),
    parts: z
      .array(z.object({ n: z.number().int(), etag: z.string() }))
      .default([])
      .describe(
        "Every part with its ETag: etag of the JSON answer for a URL on this site, else the ETag header.",
      ),
    alt: z.string().optional().describe("The alt text of an image."),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false },
  run: async ({ cms, uploads }, { id, parts, alt }) => {
    const media = await uploads!.complete(id, parts);
    return withAlt(cms, media, alt);
  },
});

// The object ChatGPT passes for a field in `openai/fileParams`. It checks that the schema names these four
// properties and requires the first two.
const chatFile = z.object({
  download_url: z.string(),
  file_id: z.string(),
  mime_type: z.string().optional(),
  file_name: z.string().optional(),
});

export const uploadFromUrlTool = defineTool({
  name: "upload_from_url",
  description:
    "Stores a file that this site fetches itself and returns the media document. Put its id into an image or file field. Pass file for a file the user attached in the chat, or url for a file on the web. Use it first for a file of the chat, and whenever your shell cannot reach this site.",
  input: z.object({
    url: z.string().optional().describe("A public https URL of the file."),
    file: chatFile.optional().describe("A file of the chat, where the client passes one."),
    filename: z.string().optional().describe("The name to store, like hero.jpg."),
    mimeType: z.string().optional().describe("The file's type, when the URL does not tell."),
    alt: z.string().optional().describe("The alt text of an image."),
    folder: z.string().optional().describe("The folder in the media library."),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  meta: { "openai/fileParams": ["file"] },
  run: async ({ cms, uploads }, { url, file, filename, mimeType, alt, folder }) => {
    if (!url === !file)
      throw new HTTPException(400, { message: "Pass exactly one of url or file." });

    const media = await uploads!.fromUrl({
      url: url ?? file!.download_url,
      filename: filename ?? file?.file_name,
      mimeType: mimeType ?? file?.mime_type,
      folder,
    });
    return withAlt(cms, media, alt);
  },
});

/** The upload tools. `/mcp` lists them only with a media library, which sets `ToolContext.uploads`. */
export const uploadTools: readonly McpTool[] = [
  createUploadTool,
  completeUploadTool,
  uploadFromUrlTool,
];

// The stored file, with `alt` written when the agent passes one.
function withAlt(cms: LocalApi, media: { id: string }, alt: string | undefined) {
  return alt ? cms.media!.update(media.id, { alt }) : media;
}
