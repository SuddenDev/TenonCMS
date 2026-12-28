import { untypedClient } from "@/shared/api";
import type { Doc } from "@/modules/documents/fields/fields";
import { parentIdOf } from "@/modules/documents/levels/nested";

/**
 * Reads the documents from `start` up to the top level of nested collection `name`, `start` first, one read per
 * step. `key` is the parent field, `read` the language of the reads.
 * The walk ends after `max` documents, and at a document it read before, which a stored cycle leads to.
 * A failed read throws after the documents below it were yielded.
 */
export async function* parentChain(
  name: string,
  key: string,
  start: string,
  read: { locale?: string; fallback?: boolean },
  max: number,
): AsyncGenerator<Doc> {
  const seen = new Set<string>();
  for (let id: string | null | undefined = start; id && !seen.has(id) && seen.size < max;) {
    seen.add(id);
    const doc = await untypedClient.findById(name, id, { populate: false, ...read });
    yield doc;
    id = parentIdOf(doc[key]);
  }
}
