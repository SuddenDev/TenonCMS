import type { Collection } from "./types.ts";

/**
 * Checks the `nested` option of a collection.
 * @throws {Error} When `nested.parent` is not a top-level relation to the collection itself that holds one id, is not
 * required and sets `onDelete: "restrict"`.
 */
export function checkNested(name: string, { nested, fields }: Collection) {
  if (nested === undefined) return;
  const key = nested.parent;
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
