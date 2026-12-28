import { describe, expect, it } from "vitest";
import type { Job } from "@core/jobs/types";
import { groupByDoc, groupSchedules, scheduledAction } from "./schedules";

const job = (over: Partial<Job> = {}): Job => ({
  id: "j1",
  task: "tenon:publish",
  payload: null,
  status: "queued",
  runAt: "2027-01-01T00:00:00.000Z",
  attempts: 0,
  maxAttempts: 3,
  result: null,
  error: null,
  cron: null,
  target: "collection:posts",
  docId: "d1",
  locale: null,
  user: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("groupSchedules", () => {
  it("joins the locales of one action at one time, ordered by time", () => {
    const later = "2027-02-01T00:00:00.000Z";
    expect(
      groupSchedules([
        job({ task: "tenon:unpublish", runAt: later, locale: "en" }),
        job({ locale: "en" }),
        job({ locale: "de" }),
        job({ task: "tenon:unpublish", locale: "de" }),
        job({ task: "app:other" }),
      ]),
    ).toEqual([
      { action: "publish", runAt: "2027-01-01T00:00:00.000Z", locales: ["en", "de"] },
      { action: "unpublish", runAt: "2027-01-01T00:00:00.000Z", locales: ["de"] },
      { action: "unpublish", runAt: later, locales: ["en"] },
    ]);
  });

  it("has no locales for an entry without languages", () => {
    expect(groupSchedules([job()])).toEqual([
      { action: "publish", runAt: "2027-01-01T00:00:00.000Z", locales: [] },
    ]);
  });
});

describe("groupByDoc", () => {
  it("collects the jobs of each document", () => {
    const grouped = groupByDoc([
      job({ id: "a", docId: "d1" }),
      job({ id: "b", docId: "d2" }),
      job({ id: "c", docId: "d1", locale: "de" }),
    ]);
    expect(grouped.get("d1")?.map((j) => j.id)).toEqual(["a", "c"]);
    expect(grouped.get("d2")?.map((j) => j.id)).toEqual(["b"]);
  });
});

describe("scheduledAction", () => {
  it("names the action of a built-in task", () => {
    expect(scheduledAction({ task: "tenon:publish" })).toBe("publish");
    expect(scheduledAction({ task: "tenon:unpublish" })).toBe("unpublish");
    expect(scheduledAction({ task: "send-digest" })).toBeUndefined();
  });
});
