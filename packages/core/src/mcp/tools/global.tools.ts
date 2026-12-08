import { z } from "zod";
import { globalMetaKeys } from "../../content/population/validate-select.ts";
import {
  apiOf,
  dataInput as data,
  readInput,
  readsOf,
  SCHEDULED_DRAFT,
  scheduleInput,
  writeInput as write,
} from "./inputs.ts";
import { requireGlobal } from "./targets.ts";
import { defineTool } from "./types.ts";

const global = z.string().describe("The global's name, from get_schema.");

export const getGlobalTool = defineTool({
  name: "get_global",
  description: "Returns a global, like the site settings or a menu.",
  input: z.object({ global, ...readInput }),
  annotations: { readOnlyHint: true },
  run: async (context, { global, draft, ...read }) => {
    const entry = requireGlobal(context, global);
    const options = readsOf(context, entry.fields, globalMetaKeys(entry.localized), read);
    return apiOf(context, draft).getGlobal(global, options);
  },
});

export const setGlobalTool = defineTool({
  name: "set_global",
  description:
    "Replaces each top-level field of a global you send and keeps the others. A group, a list or a block array is replaced as a whole, so read the global first.",
  input: z.object({ global, data, ...write }),
  annotations: { readOnlyHint: false },
  run: async (context, { global, data, draft, locale }) => {
    requireGlobal(context, global);
    return context.cms.setGlobal(global, data, { draft, locale });
  },
});

export const publishGlobalTool = defineTool({
  name: "publish_global",
  description: "Publishes the draft of a global.",
  input: z.object({ global, locale: write.locale }),
  annotations: { readOnlyHint: false },
  run: async (context, { global, locale }) => {
    requireGlobal(context, global);
    return context.cms.publishGlobal(global, { locale });
  },
});

export const scheduleGlobalTool = defineTool({
  name: "schedule_global",
  description: `Publishes or unpublishes a global at a later time. The global needs schedule: true in get_schema. A new schedule replaces the queued one of the same action. ${SCHEDULED_DRAFT}`,
  input: z.object({ global, ...scheduleInput }),
  annotations: { readOnlyHint: false },
  run: async (context, { global, action, at, locale }) => {
    requireGlobal(context, global);
    const job = await context.cms.scheduleGlobal(global, { action, at, locale });
    return { jobId: job.id, action, at };
  },
});

export const unpublishGlobalTool = defineTool({
  name: "unpublish_global",
  description: "Takes a global offline. Its content stays as a draft.",
  input: z.object({ global, locale: write.locale }),
  annotations: { readOnlyHint: false },
  run: async (context, { global, locale }) => {
    requireGlobal(context, global);
    return context.cms.unpublishGlobal(global, { locale });
  },
});
