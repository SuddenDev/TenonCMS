import type { Job } from "@core/jobs/types";
import { CONTENT, globalPath } from "@/shared/options";

const enc = encodeURIComponent;

/** The runs of a job: "2" once it is done, else with the limit, as in "1 / 3". */
export const jobAttempts = (job: Pick<Job, "status" | "attempts" | "maxAttempts">) =>
  job.status === "done" ? String(job.attempts) : `${job.attempts} / ${job.maxAttempts}`;

export type JobAction = "run" | "retry" | "cancel";

/**
 * The actions a row offers. A running or done job offers none. A cron row never offers Cancel, because the next tick
 * queues its slot again.
 */
export function jobActions(job: Pick<Job, "status" | "cron">): JobAction[] {
  if (job.status === "queued") return job.cron ? ["run"] : ["run", "cancel"];
  if (job.status === "failed") return job.cron ? ["run", "retry"] : ["run", "retry", "cancel"];
  return [];
}

type Entries = {
  collections?: Record<string, unknown>;
  globals?: Record<string, { nav?: { display?: string } }>;
};

/**
 * The admin route of a job's document or global.
 * @returns `undefined` for a job without a target, or one whose collection or global is not in the schema.
 */
export function jobTargetLink(job: Pick<Job, "target" | "docId">, schema: Entries) {
  const colon = job.target?.indexOf(":") ?? -1;
  if (!job.target || colon < 0) return undefined;

  const kind = job.target.slice(0, colon);
  const name = job.target.slice(colon + 1);
  if (kind === "collection" && schema.collections?.[name] && job.docId)
    return { kind, name, to: `${CONTENT}/collections/${enc(name)}/${enc(job.docId)}` };
  if (kind === "global" && schema.globals?.[name])
    return { kind, name, to: globalPath(name, schema.globals[name]) };
  return undefined;
}
