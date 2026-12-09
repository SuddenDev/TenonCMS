import { openAsBlob } from "node:fs";
import { styleText } from "node:util";
import * as p from "@clack/prompts";
import { readArchiveManifest } from "../../client/index.ts";
import { backupCommand } from "./backup.command.ts";
import { openTarget, type Target, type TargetFlags } from "../target.ts";
import { Cancelled, answer, canAsk, formatBytes, formatCounts, spinning } from "../ui.ts";

export type RestoreFlags = TargetFlags & {
  "dry-run"?: boolean;
  yes?: boolean;
  backup?: boolean;
  "skip-unknown"?: boolean;
};

/**
 * `tenon restore <file>`: checks the archive against the target, shows what it deletes, writes and skips, offers a
 * backup, asks once more, then replaces all data. `--dry-run` stops after the check. `--yes` skips the questions, and
 * backs up first only with `--backup`. Content of collections and globals that the target's schema does not have is
 * left out only with `--skip-unknown` or a yes to its own question, never by `--yes`: on the wrong config, that
 * content would be lost.
 * @param target An open target. Default: the one the flags name.
 */
export async function restoreCommand(
  file: string | undefined,
  flags: RestoreFlags,
  target?: Target,
) {
  if (!file) throw new Error("Usage: tenon restore <file>");
  const archive = await openAsBlob(file);
  const manifest = await readManifest(archive, file);
  target ??= await openTarget(flags);

  const check = await spinning(
    `Checking ${file} against ${target.label}`,
    () => target.check(archive, manifest),
    () => `Checked ${file}`,
  );
  if (check.errors.length) {
    for (const error of check.errors) p.log.error(error);
    throw new Error("This archive cannot be restored here. Nothing was changed.");
  }
  // An instance of an older version answers without the list, and names that content as an error instead.
  const unknown = check.unknown ?? [];
  const would = flags["dry-run"] ? "Would" : "Will";
  p.note(formatCounts(check.deletes), `${would} delete at ${target.label}`);
  if (check.writes) p.note(formatCounts(check.writes), `${would} write from ${file}`);
  if (unknown.length)
    p.note(unknown.join("\n"), `${would} skip: the schema at ${target.label} has none of these`);
  if (flags["dry-run"]) {
    p.log.info("Dry run: nothing was changed.");
    return;
  }

  const skipUnknown = flags["skip-unknown"] === true || (await confirmSkip(unknown, flags));
  const who = manifest.scope === "full" ? ", users, API keys and sessions included" : "";
  p.log.warn(
    styleText(
      ["red", "bold"],
      `This replaces ALL data at ${target.label}${who}. It cannot be undone.`,
    ),
  );
  if (!flags.yes) {
    if (!canAsk(flags)) throw new Error("Pass --yes to restore without questions.");
    const first =
      flags.backup ??
      (await answer(p.confirm({ message: "Back up the current data first?", initialValue: true })));
    if (first) await backupCommand({}, target);
    const go = await answer(
      p.confirm({
        message: `Replace all data at ${target.label} with ${file}?`,
        initialValue: false,
      }),
    );
    if (!go) throw new Cancelled("Nothing was changed.");
  } else if (flags.backup) await backupCommand({ yes: true }, target);

  await spinning(
    `Restoring ${file}`,
    (update) =>
      target.restore(archive, { skipUnknown }, (n) =>
        update(`Restoring ${file}: ${formatBytes(n)} sent`),
      ),
    () => `Restored ${file} to ${target.label}`,
  );
  if (unknown.length) p.log.info(`Skipped ${unknown.join(", ")}.`);
  if (manifest.scope === "full" && target.remote)
    p.log.info(`Everyone was signed out. Run tenon login ${target.label} again.`);
}

/**
 * Asks whether to restore without the content that the target's schema does not have.
 * @returns `false` when there is no such content.
 * @throws When it MAY NOT ask, or the answer is no.
 */
async function confirmSkip(unknown: string[], flags: RestoreFlags) {
  if (!unknown.length) return false;
  if (!canAsk(flags)) throw new Error("Pass --skip-unknown to restore without that content.");
  const skip = await answer(
    p.confirm({ message: "Restore without that content?", initialValue: false }),
  );
  if (!skip) throw new Cancelled("Nothing was changed.");
  return true;
}

async function readManifest(archive: Blob, file: string) {
  const manifest = await readArchiveManifest(archive);
  if (!manifest) throw new Error(`${file} is not a tenon archive.`);
  return manifest;
}
