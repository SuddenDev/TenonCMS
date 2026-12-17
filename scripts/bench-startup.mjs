// The cost of one cold start, from the built `tenoncms`: the time of `defineCms()` and the SQL statements of a start on
// an up-to-date database. Run it with `pnpm bench:startup` after `pnpm build:packages`. Compare numbers of one machine.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SAMPLES = 15;
const path = process.argv[2];

if (path) await start(path);
else measure();

/** Starts a site once, in this process, and prints what it cost. */
async function start(path) {
  const { defineCms } = await import("../packages/core/dist/index.mjs");
  const { sqlite } = await import("../packages/core/dist/integrations/sqlite/index.mjs");
  const statements = [];
  const { prepare } = DatabaseSync.prototype;
  DatabaseSync.prototype.prepare = function (query) {
    statements.push(query);
    return prepare.call(this, query);
  };

  const before = performance.now();
  const cms = defineCms({
    secret: "x".repeat(32),
    database: sqlite(path),
    collections: {
      pages: { fields: { title: { type: "text" }, body: { type: "richtext" } } },
      posts: { fields: { title: { type: "text" }, body: { type: "richtext" } } },
      authors: { fields: { name: { type: "text" } } },
    },
  });
  const defined = performance.now();
  await cms.find("posts");
  const read = performance.now();

  const isWrite = (query) => /^\s*(insert|update|delete|create|alter|drop)/i.test(query);
  const result = {
    "defineCms() in ms": defined - before,
    "first read in ms": read - defined,
    statements: statements.length,
    writes: statements.filter(isWrite).length,
  };
  console.log(`\n${JSON.stringify(result)}`);
}

/** One process per sample, because only the first `defineCms()` of a process is cold. Prints the medians. */
function measure() {
  const folder = mkdtempSync(join(tmpdir(), "tenon-bench-"));
  const sample = () =>
    JSON.parse(
      execFileSync(process.execPath, [fileURLToPath(import.meta.url), join(folder, "cms.db")], {
        encoding: "utf8",
      })
        .trim()
        .split("\n")
        .at(-1),
    );

  try {
    // The first start migrates the empty database.
    sample();
    const samples = Array.from({ length: SAMPLES }, sample);
    const median = (key) => samples.map((s) => s[key]).sort((a, b) => a - b)[SAMPLES >> 1];
    console.table(
      Object.fromEntries(Object.keys(samples[0]).map((key) => [key, +median(key).toFixed(1)])),
    );
  } finally {
    rmSync(folder, { recursive: true });
  }
}
