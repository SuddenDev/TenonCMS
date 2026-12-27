import { describe, expect, it } from "vitest";
import type { Job } from "@core/jobs/types";
import { jobActions, jobAttempts, jobTargetLink } from "./jobs";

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

describe("jobAttempts", () => {
  it("shows the limit until a job is done", () => {
    expect(jobAttempts(job({ status: "queued" }))).toBe("0 / 3");
    expect(jobAttempts(job({ status: "failed", attempts: 3 }))).toBe("3 / 3");
    expect(jobAttempts(job({ status: "done", attempts: 2 }))).toBe("2");
  });
});

describe("jobActions", () => {
  it("offers Run now and Cancel for a queued job", () => {
    expect(jobActions(job({ status: "queued" }))).toEqual(["run", "cancel"]);
  });

  it("offers Run now, Retry and Cancel for a failed job", () => {
    expect(jobActions(job({ status: "failed" }))).toEqual(["run", "retry", "cancel"]);
  });

  it("offers nothing for a running or done job", () => {
    expect(jobActions(job({ status: "running" }))).toEqual([]);
    expect(jobActions(job({ status: "done" }))).toEqual([]);
  });

  it("never offers Cancel for a cron row", () => {
    expect(jobActions(job({ status: "queued", cron: "* * * * *" }))).toEqual(["run"]);
    expect(jobActions(job({ status: "failed", cron: "* * * * *" }))).toEqual(["run", "retry"]);
  });
});

describe("jobTargetLink", () => {
  const schema = {
    collections: { posts: {} },
    globals: { general: {}, seo: { nav: { display: "settings" } } },
  };

  it("links a document", () => {
    expect(jobTargetLink(job(), schema)?.to).toBe("/content/collections/posts/d1");
  });

  it("links a global, in Settings when it sits there", () => {
    const global = (name: string) => job({ target: `global:${name}`, docId: "" });
    expect(jobTargetLink(global("general"), schema)?.to).toBe("/content/globals/general");
    expect(jobTargetLink(global("seo"), schema)?.to).toBe("/content/settings/globals/seo");
  });

  it("gives nothing for a job without a target or with a target that left the schema", () => {
    expect(jobTargetLink(job({ target: null, docId: null }), schema)).toBeUndefined();
    expect(jobTargetLink(job({ target: "collection:gone" }), schema)).toBeUndefined();
    expect(jobTargetLink(job({ target: "global:gone", docId: "" }), schema)).toBeUndefined();
  });
});
