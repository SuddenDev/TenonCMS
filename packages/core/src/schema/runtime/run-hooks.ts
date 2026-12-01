import { type Slot } from "../hooks/index.ts";

/** The hooks of a slot in order. A record keeps its key order. */
export const hookList = <F>(slot?: Slot<F>) =>
  Array.isArray(slot) ? slot : Object.values(slot ?? {});

/**
 * Runs the hooks of a slot in order. A hook MAY return a replacement for the value under `key`.
 * `undefined` and a result of the wrong shape keep the value: `docs` takes an array, `args` and `data` take an object,
 * and `doc` takes an object with the same `id`.
 * A one-line hook such as `() => cms.jobs.queue(…)` then does not replace the document with `{ id }` of a job.
 * @returns The value after the last hook.
 */
export async function runHooks<V>(
  slot: Slot<any> | undefined,
  key: string,
  value: V,
  args: object,
): Promise<V> {
  for (const fn of hookList(slot)) {
    const result = await fn({ ...args, [key]: value });
    if (isReplacement(key, value, result)) value = result;
  }
  return value;
}

function isReplacement(key: string, value: unknown, result: unknown): boolean {
  if (result === undefined) return false;
  if (key === "docs") return Array.isArray(result);
  if (key !== "args" && key !== "data" && key !== "doc") return true;
  if (!isRecord(result)) return false;
  return key !== "doc" || !isRecord(value) || result.id === value.id;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
