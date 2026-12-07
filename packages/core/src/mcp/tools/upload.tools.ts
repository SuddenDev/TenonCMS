import { z } from "zod";
import { defineTool, type McpTool } from "./types.ts";

export const createUploadTool = defineTool({
  name: "create_upload",
  description:
    'Starts the upload of a file from any folder and returns { id, partSize, parts }. Send each part with: curl -T <file> "<url>". The URLs need no token. A file larger than partSize has several parts: split it with split -b <partSize> and send the pieces in order. Then call complete_upload.',
  input: z.object({
    filename: z.string().describe("The file's name, like hero.jpg."),
    mimeType: z.string().describe("The file's type, like image/jpeg."),
    size: z.number().int().min(0).describe("The file's size in bytes."),
    folder: z.string().optional().describe("The folder in the media library."),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false },
  run: ({ uploads }, input) => uploads!.create(input),
});

export const completeUploadTool = defineTool({
  name: "complete_upload",
  description:
    "Finishes an upload once every part is sent and returns the media document. Put its id into an image or file field. Pass parts only when the part URLs are not on this site: then each part needs the ETag header of its response.",
  input: z.object({
    id: z.string().describe("The id that create_upload returned."),
    parts: z
      .array(z.object({ n: z.number().int(), etag: z.string() }))
      .default([])
      .describe("The ETag of each part, for part URLs on another host."),
    alt: z.string().optional().describe("The alt text of an image."),
  }),
  annotations: { readOnlyHint: false, destructiveHint: false },
  run: async ({ cms, uploads }, { id, parts, alt }) => {
    const media = await uploads!.complete(id, parts);
    return alt ? cms.media!.update(media.id, { alt }) : media;
  },
});

/** The upload tools. `/mcp` lists them only with a media library, which sets `ToolContext.uploads`. */
export const uploadTools: readonly McpTool[] = [createUploadTool, completeUploadTool];
