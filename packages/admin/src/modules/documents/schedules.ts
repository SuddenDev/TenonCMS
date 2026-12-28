import type { Job } from "@core/jobs/types";
import type { ScheduleAction } from "@core/schedule/types";
import { client } from "@/shared/api";

/** A collection document or a global that jobs can belong to. */
export type JobTarget = { kind: "collection" | "global"; name: string; id?: string };

/** The queued jobs of one document or global: its scheduled publishes and unpublishes. */
export const listScheduled = ({ kind, name, id }: JobTarget) =>
  client.jobs.list({ status: "queued", target: `${kind}:${name}`, docId: id ?? "", limit: 500 });

/** The queued jobs of a whole collection, grouped by document id. One request instead of one per row. */
export async function listScheduledByDoc(collection: string) {
  const jobs = await client.jobs.list({
    status: "queued",
    target: `collection:${collection}`,
    limit: 500,
  });
  return groupByDoc(jobs);
}

export function groupByDoc(jobs: Job[]) {
  const byDoc = new Map<string, Job[]>();
  for (const job of jobs) {
    if (!job.docId) continue;
    byDoc.set(job.docId, [...(byDoc.get(job.docId) ?? []), job]);
  }
  return byDoc;
}

/** What a built-in job does: `tenon:publish` or `tenon:unpublish`. Any other task gives `undefined`. */
export function scheduledAction(job: Pick<Job, "task">): ScheduleAction | undefined {
  if (job.task === "tenon:publish") return "publish";
  if (job.task === "tenon:unpublish") return "unpublish";
  return undefined;
}

/**
 * Joins the scheduled jobs that run the same action at the same time, so all languages released together read as one.
 * Ordered by time. Jobs of other tasks are left out. `locales` is empty for an entry without languages.
 */
export function groupSchedules(jobs: Job[]) {
  const groups = new Map<string, { action: ScheduleAction; runAt: string; locales: string[] }>();
  for (const job of [...jobs].sort((a, b) => a.runAt.localeCompare(b.runAt))) {
    const action = scheduledAction(job);
    if (!action) continue;
    const key = `${action} ${job.runAt}`;
    const group = groups.get(key) ?? { action, runAt: job.runAt, locales: [] };
    if (job.locale) group.locales.push(job.locale);
    groups.set(key, group);
  }
  return [...groups.values()];
}
