import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeZip } from "client-zip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArchiveCheck } from "../../client/index.ts";
import type { Target } from "../target.ts";
import { pruneCommand } from "./prune.command.ts";
import { restoreCommand } from "./restore.command.ts";

const counts = { tables: { cms_documents: 1 }, media: { files: 0, bytes: 0 } };
const UNKNOWN = ["collection:pages", "global:footer"];

// A target that records what the command asks of it. Tests run without a terminal, so no command MAY ask.
function fakeTarget(check: Partial<ArchiveCheck> = {}, found: Record<string, number> = {}) {
  return {
    label: "the test target",
    name: "test",
    remote: false,
    summary: vi.fn(async () => counts),
    exportTo: vi.fn(async () => {}),
    check: vi.fn(async () => ({
      errors: [],
      unknown: [],
      deletes: counts,
      writes: counts,
      ...check,
    })),
    restore: vi.fn(async () => ({ cms_documents: 1 }) as never),
    prune: vi.fn(async (_options: { dryRun: boolean }) => found),
  } satisfies Target;
}

// A file that reads as a tenon archive.
async function archiveFile() {
  const manifest = { format: "tenon", version: 2, scope: "content" };
  const zip = makeZip([{ name: "manifest.json", input: JSON.stringify(manifest) }]);
  const file = join(tmpdir(), `tenon-restore-${crypto.randomUUID()}.zip`);
  writeFileSync(file, new Uint8Array(await new Response(zip).arrayBuffer()));
  return file;
}

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockReturnValue(true);
});

describe("tenon restore", () => {
  it("restores everything when the schema has all of the archive", async () => {
    const target = fakeTarget();
    await restoreCommand(await archiveFile(), { yes: true }, target);
    expect(target.restore).toHaveBeenCalledWith(
      expect.anything(),
      { skipUnknown: false },
      expect.anything(),
    );
  });

  it("does not skip content on --yes alone, and changes nothing", async () => {
    const target = fakeTarget({ unknown: UNKNOWN });
    await expect(restoreCommand(await archiveFile(), { yes: true }, target)).rejects.toThrow(
      "--skip-unknown",
    );
    expect(target.restore).not.toHaveBeenCalled();
  });

  it("does not skip content without a terminal, and changes nothing", async () => {
    const target = fakeTarget({ unknown: UNKNOWN });
    await expect(restoreCommand(await archiveFile(), {}, target)).rejects.toThrow("--skip-unknown");
    expect(target.restore).not.toHaveBeenCalled();
  });

  it("skips content with --skip-unknown", async () => {
    const target = fakeTarget({ unknown: UNKNOWN });
    await restoreCommand(await archiveFile(), { yes: true, "skip-unknown": true }, target);
    expect(target.restore).toHaveBeenCalledWith(
      expect.anything(),
      { skipUnknown: true },
      expect.anything(),
    );
  });

  it("stops after the check in a dry run and on an error", async () => {
    const dry = fakeTarget({ unknown: UNKNOWN });
    await restoreCommand(await archiveFile(), { "dry-run": true, "skip-unknown": true }, dry);
    expect(dry.restore).not.toHaveBeenCalled();

    const refused = fakeTarget({ errors: ["Not a tenon archive"] });
    await expect(restoreCommand(await archiveFile(), { yes: true }, refused)).rejects.toThrow(
      "cannot be restored",
    );
    expect(refused.restore).not.toHaveBeenCalled();
  });

  it("refuses a file that is not an archive", async () => {
    const file = join(tmpdir(), `tenon-restore-${crypto.randomUUID()}.txt`);
    writeFileSync(file, "nope");
    await expect(restoreCommand(file, { yes: true }, fakeTarget())).rejects.toThrow(
      "not a tenon archive",
    );
  });
});

describe("tenon prune", () => {
  const found = { "collection:pages": 3 };
  const deleted = (target: ReturnType<typeof fakeTarget>) =>
    target.prune.mock.calls.some(([options]) => !options.dryRun);

  it("deletes with --yes", async () => {
    const target = fakeTarget({}, found);
    await pruneCommand({ yes: true }, target);
    expect(deleted(target)).toBe(true);
  });

  it("deletes nothing without a terminal and without --yes", async () => {
    const target = fakeTarget({}, found);
    await expect(pruneCommand({}, target)).rejects.toThrow("--yes");
    expect(deleted(target)).toBe(false);
  });

  it("deletes nothing in a dry run, and when there is nothing to prune", async () => {
    const dry = fakeTarget({}, found);
    await pruneCommand({ "dry-run": true, yes: true }, dry);
    expect(deleted(dry)).toBe(false);

    const clean = fakeTarget();
    await pruneCommand({ yes: true }, clean);
    expect(deleted(clean)).toBe(false);
  });
});
