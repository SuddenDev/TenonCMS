/** A table row in a drag. Without a `key` it is no item, but the row below the items of a level, e.g. for the rest. */
export type PlacedRow = { key?: string; level: number };

/**
 * A place for a row: inside `parent` (`undefined`: the top level), after or before another row there. `known` is
 * `false` when the table does not show the rows of that level, so only the parent is sure.
 */
export type RowPlace = {
  parent?: string;
  after?: string;
  before?: string;
  level: number;
  known: boolean;
};

/** The rows without the one that moves and the rows inside it, and where it was. */
export function withoutBlock(rows: readonly PlacedRow[], key: string) {
  const at = rows.findIndex((r) => r.key === key);
  const level = rows[at]!.level;
  let end = at + 1;
  while (end < rows.length && rows[end]!.level > level) end++;
  return { rest: [...rows.slice(0, at), ...rows.slice(end)], at, end, level };
}

// Reads up from `gap` to the row above in `level` and to the row that holds the level.
function around(rows: readonly PlacedRow[], gap: number, level: number) {
  let above: PlacedRow | undefined;
  for (let i = gap - 1; i >= 0; i--) {
    const row = rows[i]!;
    if (row.level < level) return { above, parent: row.key };
    if (row.level === level) above ??= row;
  }
  return { above, parent: undefined };
}

/**
 * The place of the row `key` between two rows. `gap` counts the rows above it in `withoutBlock()`. Several levels MAY end
 * there: `wanted` picks one, and the nearest possible level wins. In a `tree`, one more level opens inside the row
 * above. `holds(key)`: the row has rows inside that the table does not show.
 * @returns `undefined` where the row sits already.
 */
export function placeAt(
  rows: readonly PlacedRow[],
  key: string,
  gap: number,
  wanted: number,
  { tree, holds }: { tree: boolean; holds: (key: string) => boolean },
): RowPlace | undefined {
  const { rest, at, level: from } = withoutBlock(rows, key);
  const prev = rest[gap - 1];
  const next = rest[gap];
  // A row with a key can hold the dragged row, one level below itself.
  const inside = prev?.key === undefined ? 0 : 1;
  const deepest = prev && tree ? prev.level + inside : 0;
  const level = Math.min(Math.max(wanted, next?.level ?? 0), deepest);

  const { above, parent } = around(rest, gap, level);
  const after = above?.key;
  const before = next?.level === level ? next.key : undefined;
  // Below the row for the rest of a level, and inside a collapsed row, the table does not know the neighbours.
  const cut = !!above && after === undefined;
  const hidden = !above && !before && !!parent && (holds(parent) || next?.level === level);
  const known = !cut && !hidden;

  const old = around(rest, at, from);
  if (level === from && parent === old.parent && (!known || after === old.above?.key))
    return undefined;
  return known ? { parent, after, before, level, known } : { parent, level, known };
}

/**
 * The place one step away with the keys: `up` and `down` among the rows of the level, `in` at the end of the row above,
 * `out` after the row it sits in.
 */
export function placeBy(
  rows: readonly PlacedRow[],
  key: string,
  step: "up" | "down" | "in" | "out",
): RowPlace | undefined {
  const { rest, at, level } = withoutBlock(rows, key);
  const { above, parent } = around(rest, at, level);
  if (step === "in")
    return above?.key ? { parent: above.key, level: level + 1, known: false } : undefined;
  const options = { tree: true, holds: () => false };
  if (step === "up") {
    if (!above?.key) return undefined;
    return placeAt(rows, key, rest.indexOf(above), level, options);
  }
  // Past the row and all the rows inside it.
  const pastFrom = (start: number, depth: number) => {
    let end = start;
    while (end < rest.length && rest[end]!.level > depth) end++;
    return end;
  };
  if (step === "out")
    return level ? placeAt(rows, key, pastFrom(at, level - 1), level - 1, options) : undefined;

  const next = rest[at];
  if (!next?.key || next.level !== level || around(rest, at, level).parent !== parent)
    return undefined;
  return placeAt(rows, key, pastFrom(at + 1, level), level, options);
}
