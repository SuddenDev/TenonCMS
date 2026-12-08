import {
  createDocumentTool,
  deleteDocumentTool,
  findDocumentsTool,
  getDocumentTool,
  publishDocumentTool,
  scheduleDocumentTool,
  unpublishDocumentTool,
  updateDocumentTool,
} from "./document.tools.ts";
import {
  getGlobalTool,
  publishGlobalTool,
  scheduleGlobalTool,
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
  scheduleDocumentTool,
  deleteDocumentTool,
  setGlobalTool,
  publishGlobalTool,
  unpublishGlobalTool,
  scheduleGlobalTool,
];
