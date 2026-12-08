import {
  createDocumentTool,
  deleteDocumentTool,
  findDocumentsTool,
  getDocumentTool,
  publishDocumentTool,
  unpublishDocumentTool,
  updateDocumentTool,
} from "./document.tools.ts";
import {
  getGlobalTool,
  publishGlobalTool,
  setGlobalTool,
  unpublishGlobalTool,
} from "./global.tools.ts";
import { getSchemaTool } from "./schema.tool.ts";
import type { McpTool } from "./types.ts";

/** Every tool of `/mcp` that needs no media library. */
export const contentTools: readonly McpTool[] = [
  getSchemaTool,
  findDocumentsTool,
  getDocumentTool,
  getGlobalTool,
  createDocumentTool,
  updateDocumentTool,
  publishDocumentTool,
  unpublishDocumentTool,
  deleteDocumentTool,
  setGlobalTool,
  publishGlobalTool,
  unpublishGlobalTool,
];
