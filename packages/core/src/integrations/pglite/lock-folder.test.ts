import { PGlite } from "@electric-sql/pglite";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { pglite } from "./index.ts";
import { lockFolder } from "./lock-folder.ts";

const folder = () => mkdtempSync(join(tmpdir(), "tenon-lock-"));
const holder = (dir: string) => Number(readFileSync(join(dir, "tenon.lock"), "utf8"));

it("takes a free folder, and the same folder again in the same process", () => {
  const dir = folder();
  lockFolder(dir);
  lockFolder(dir);
  expect(holder(dir)).toBe(process.pid);
});

it("refuses a folder that another running process holds", async () => {
  const dir = folder();
  writeFileSync(join(dir, "tenon.lock"), String(process.ppid));
  expect(() => lockFolder(dir)).toThrow(`open in another process (pid ${process.ppid})`);

  const client = new PGlite(`file://${dir}`);
  expect(() => pglite(client)).toThrow(`pid ${process.ppid}`);
  await client.close();
});

it("takes over the lock of a stopped process", () => {
  const dir = folder();
  const { pid } = spawnSync(process.execPath, ["-e", ""]);
  writeFileSync(join(dir, "tenon.lock"), String(pid));
  lockFolder(dir);
  expect(holder(dir)).toBe(process.pid);
});

it("removes the lock when the process exits", () => {
  const dir = folder();
  const script = `import { existsSync } from "node:fs";
    import { lockFolder } from ${JSON.stringify(join(import.meta.dirname, "lock-folder.ts"))};
    lockFolder(${JSON.stringify(dir)});
    console.log(existsSync(${JSON.stringify(join(dir, "tenon.lock"))}));`;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
  });
  expect(child.stdout.trim()).toBe("true");
  expect(() => holder(dir)).toThrow("ENOENT");
});
