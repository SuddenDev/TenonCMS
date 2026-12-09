import * as p from "@clack/prompts";
import { openTarget, type Target, type TargetFlags } from "../target.ts";
import { Cancelled, answer, canAsk, formatCounts, spinning } from "../ui.ts";

export type PruneFlags = TargetFlags & { "dry-run"?: boolean; yes?: boolean };

/**
 * `tenon prune`: lists the stored content of collections and globals that the schema no longer has, asks, then
 * deletes it. `--dry-run` stops after the list. Without a terminal it needs `--yes`.
 * @param target An open target. Default: the one the flags name.
 */
export async function pruneCommand(flags: PruneFlags, target?: Target) {
  target ??= await openTarget(flags);
  const found = await spinning(
    `Reading ${target.label}`,
    () => target.prune({ dryRun: true }),
    (found) => `${Object.keys(found).length ? "Read" : "Nothing to prune at"} ${target.label}`,
  );
  if (!Object.keys(found).length) return;

  const would = flags["dry-run"] ? "Would" : "Will";
  p.note(
    formatCounts({ tables: found, media: { files: 0, bytes: 0 } }),
    `${would} delete: rows of content that the schema no longer has`,
  );
  if (flags["dry-run"]) {
    p.log.info("Dry run: nothing was changed.");
    return;
  }
  if (!flags.yes) {
    if (!canAsk(flags)) throw new Error("Pass --yes to prune without questions.");
    const go = await answer(
      p.confirm({
        message: `Delete this content at ${target.label}? It cannot be undone.`,
        initialValue: false,
      }),
    );
    if (!go) throw new Cancelled("Nothing was changed.");
  }

  await spinning(
    `Pruning ${target.label}`,
    () => target.prune({ dryRun: false }),
    (deleted) => `Pruned ${Object.keys(deleted).join(", ")}`,
  );
}
