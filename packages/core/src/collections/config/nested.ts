import type { Collection } from "./types.ts";

/**
 * Checks the `nested` option of a collection.
 * @throws {Error} When `nested.parent` is not a top-level relation to the collection itself that holds one id, is not
 * required and sets `onDelete: "restrict"`, or when `nested.maxDepth` is not a whole number of 2 or more.
 */
export function checkNested(name: string, { nested, fields }: Collection) {
  if (nested === undefined) return;
  const { parent: key, maxDepth } = nested;
  if (maxDepth !== undefined && (!Number.isInteger(maxDepth) || maxDepth < 2))
    throw new Error(
      `tenoncms: "${name}" MUST set nested.maxDepth to a whole number of 2 or more, because the top level counts as 1`,
    );
  if (!Object.hasOwn(fields, key))
    throw new Error(`tenoncms: "${name}" names unknown parent field "${key}"`);

  const field = fields[key];
  const at = `parent field "${name}.${key}"`;
  if (field.type !== "relation")
    throw new Error(`tenoncms: ${at} is a ${field.type} field, not a relation`);
  if (field.collection !== name) throw new Error(`tenoncms: ${at} MUST point to "${name}"`);
  if (field.many) throw new Error(`tenoncms: ${at} MUST hold one id, not many`);
  if (field.required) throw new Error(`tenoncms: ${at} MUST NOT be required`);
  if (field.onDelete !== "restrict")
    throw new Error(
      `tenoncms: ${at} MUST set onDelete: "restrict", so a document with nested documents cannot be deleted`,
    );
}
