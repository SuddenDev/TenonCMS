import { onScopeDispose, watch } from "vue";
import { inView, scrollerOf, usePointerDrag } from "@/shared/composables/usePointerDrag";
import { placeAt, type PlacedRow, type RowPlace, withoutBlock } from "./row-places";

/** The indent of one level of a tree, in rem. The sideways movement of a drag uses the same step. */
export const LEVEL_INDENT = 1.25;

const EXPAND_MS = 700;

/**
 * Drags the rows of a table body, see `usePointerDrag()`. Each row MUST have `data-key`, or `data-level-end` when it is
 * no item, and MAY have `data-level`.
 *
 * `allows()`: whether the row MAY go to a place, and whether that place itself counts (`"place"`) or the parent alone
 * (`"parent"`). `rest()` runs when the pointer stays on a parent whose rows the table does not show.
 */
export function useRowDrag(options: {
  body: () => HTMLElement | undefined;
  tree: () => boolean;
  holds: (key: string) => boolean;
  allows: (key: string, place: RowPlace) => "place" | "parent" | undefined;
  drop: (key: string, place: RowPlace) => void;
  rest: (key: string) => void;
}) {
  const elements = () => [...(options.body()?.children ?? [])] as HTMLElement[];
  const placed = (row: HTMLElement): PlacedRow => ({
    key: row.dataset.key,
    level: Number(row.dataset.level ?? 0),
  });
  const rows = () => elements().map(placed);
  const scroller = () => scrollerOf(options.body());

  const { drag, onPointerdown, update } = usePointerDrag<RowPlace>({
    locate,
    scroller,
    drop: options.drop,
  });

  function locate({ key, startX, x, y }: { key: string; startX: number; x: number; y: number }) {
    const all = elements();
    const list = all.map(placed);
    if (!list.some((r) => r.key === key)) return undefined;

    const { at, end: last, level } = withoutBlock(list, key);
    const others = [...all.slice(0, at), ...all.slice(last)];
    const gap = others.filter((row) => {
      const { top, height } = row.getBoundingClientRect();
      return top + height / 2 < y;
    }).length;

    const step = LEVEL_INDENT * rem();
    const sideways = (x - startX) * (rtl() ? -1 : 1);
    const wanted = level + Math.round(sideways / step);
    const found = placeAt(list, key, gap, wanted, { tree: options.tree(), holds: options.holds });
    const allowed = found && options.allows(key, found);
    const place = allowed === "parent" ? { ...found!, known: false } : allowed && found;
    return { place, line: place?.known ? lineAt(others, gap, place.level) : undefined };
  }

  function lineAt(others: HTMLElement[], gap: number, level: number) {
    const row = others[gap - 1] ?? others[gap];
    if (!row) return undefined;
    const box = row.getBoundingClientRect();
    const top = others[gap - 1] ? box.bottom : box.top;
    if (!inView(top, scroller())) return undefined;

    const indent = level * LEVEL_INDENT * rem();
    // The first cell with content: the checkbox cell has no text to line up with.
    const first = row.querySelector("[data-first-cell]") ?? row;
    const cell = first.getBoundingClientRect();
    const padding = Number.parseFloat(getComputedStyle(first).paddingInlineStart) || 0;
    const start = (rtl() ? box.right - cell.right : cell.left - box.left) + padding + indent;
    return { left: rtl() ? box.left : box.left + start, top, width: box.width - start };
  }

  // The parent the pointer rests on, `undefined` when the table shows its rows or the drag is over.
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(
    () => {
      const place = drag.value?.place;
      return place?.parent && !place.known && options.holds(place.parent)
        ? place.parent
        : undefined;
    },
    (key) => {
      clearTimeout(timer);
      if (key) timer = setTimeout(() => options.rest(key), EXPAND_MS);
    },
    { flush: "sync" },
  );
  onScopeDispose(() => clearTimeout(timer));

  return { drag, rows, onPointerdown, update };
}

const rem = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
const rtl = () => document.documentElement.dir === "rtl";
