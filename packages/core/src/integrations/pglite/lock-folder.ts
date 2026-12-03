import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Marks a PGlite folder as open in this process with a `tenon.lock` file. PGlite does not lock its folder itself, and
 * two processes on one folder silently lose each other's writes. A lock of this process or of a stopped one is taken
 * over. The lock is removed when the process exits normally.
 * @throws When another running process holds the folder, like the dev server during `tenon restore`.
 */
export function lockFolder(dir: string) {
  const file = join(dir, "tenon.lock");
  mkdirSync(dir, { recursive: true });
  // ponytail: two processes that take over the same stale lock at once can both win. Take over by rename if that matters.
  while (!tryWrite(file)) {
    const owner = Number(readFileSync(file, "utf8"));
    if (owner === process.pid) return;
    if (isRunning(owner))
      throw new Error(
        `The PGlite folder ${dir} is open in another process (pid ${owner}), like the dev server. Stop it first, because two processes on one folder lose each other's writes. If no Tenon process runs, delete ${file}.`,
      );
    rmSync(file, { force: true });
  }
  process.once("exit", () => {
    if (existsSync(file) && Number(readFileSync(file, "utf8")) === process.pid) rmSync(file);
  });
}

function tryWrite(file: string) {
  try {
    writeFileSync(file, String(process.pid), { flag: "wx" });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

function isRunning(pid: number) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
