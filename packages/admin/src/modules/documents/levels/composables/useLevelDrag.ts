import { computed, type InjectionKey, nextTick, onScopeDispose } from "vue";
import type { Collection } from "@core/schema";
import { inView, scrollerOf, usePointerDrag } from "@/shared/composables/usePointerDrag";
import type { LevelStep } from "@/modules/documents/levels/composables/useLevelChain";
import { useTreeMove } from "@/modules/documents/levels/composables/useTreeMove";
import type { Doc } from "@/modules/documents/fields/fields";
import { requireInject } from "@/shared/utils";

type Row = { id: string; title: string; doc: Doc };

/** One pane, as a drag sees it. */
export type DragLevel = {
  /** The documents from the top level down to this level. */
  path: () => LevelStep[];
  pane: () => HTMLElement | undefined;
  /** The element that holds the rows, `undefined` while the pane is collapsed. */
  list: () => HTMLElement | undefined;
  rows: () => Row[];
  /** The pane shows no level that takes a document, as while it loads. */
  closed: () => boolean;
  /** A search or filter hides rows of the level. */
  searching: () => boolean;
  /** The pane shows the custom order. */
  ordered: () => boolean;
  /** Every row of the level is loaded. */
  complete: () => boolean;
  canOrder: (doc: Doc) => boolean;
  reorder: (from: number, to: number) => Promise<void>;
};

/**
 * Where a row goes. `to`: the new index in its own pane. Without it, the row moves to `parent`, `undefined` for the top
 * level: next to `after` or `before`, or without them to the end. `end`: the pane that marks such an end.
 */
type LevelPlace = {
  to?: number;
  parent?: LevelStep;
  after?: string;
  before?: string;
  end?: DragLevel;
};

export type LevelDrag = ReturnType<typeof useLevelDrag>;
export const levelDragKey: InjectionKey<LevelDrag> = Symbol("level-drag");
export const injectLevelDrag = () => requireInject(levelDragKey, "the level drag");

/**
 * Moves the rows of the panes of a collection by drag and drop, or with Alt and an arrow key: inside a pane, and in a
 * nested collection to another pane or into a row. The middle of a row means into it, its edges mean the line next to
 * it. `reload()` loads every pane again after a document changed its level.
 *
 * A pane that shows a search gives no row to another level. A pane with a search, another order or more rows to load
 * takes a row only at the end of its level, and so does a collapsed one.
 */
export function useLevelDrag(options: {
  name: string;
  collection: () => Collection;
  locale: () => string | undefined;
  reload: () => Promise<unknown>;
}) {
  const levels = new Set<DragLevel>();
  const { canMove, moveInto } = useTreeMove(options.name, options.collection, options.reload);
  // The pane of the pressed row. A document MAY show in two panes, as a search result.
  let source: DragLevel | undefined;

  const {
    drag,
    onPointerdown: press,
    update,
  } = usePointerDrag<LevelPlace>({
    locate,
    scroller: (x, y) => scrollerOf(levelAt(x, y)?.list()),
    drop: (key, place) => {
      const row = rowOf(source, key);
      if (!source || !row) return;
      if (place.to === undefined) return void moveTo(source, row, place);
      void source.reorder(source.rows().indexOf(row), place.to);
    },
  });

  const rowOf = (level: DragLevel | undefined, id: string) =>
    level?.rows().find((row) => row.id === id);
  const levelAt = (x: number, y: number) =>
    [...levels].find((level) => {
      const box = level.pane()?.getBoundingClientRect();
      return !!box && x >= box.left && x < box.right && y >= box.top && y <= box.bottom;
    });
  const changesLevel = (level: DragLevel, doc: Doc) =>
    !!options.collection().nested && !level.closed() && !level.searching() && canMove(doc);

  /** Whether a row moves at all: inside its pane or to another level. */
  const movable = (level: DragLevel, doc: Doc) =>
    !!options.collection().orderable && (level.canOrder(doc) || changesLevel(level, doc));

  function locate({ key, x, y }: { key: string; x: number; y: number }) {
    const row = rowOf(source, key);
    if (!source || !levels.has(source) || !row) return undefined;
    const target = levelAt(x, y);
    if (!target || target.closed() || target.path().some((step) => step.id === key)) return {};

    const own = target === source;
    const leaves = changesLevel(source, row.doc);
    const list = target.list();
    const boxes = ([...(list?.children ?? [])] as HTMLElement[]).map((el) => {
      const { top, bottom } = el.getBoundingClientRect();
      return { id: el.dataset.key!, top, bottom };
    });

    const over = boxes.find((box) => y >= box.top && y <= box.bottom);
    if (over?.id === key) return {};
    if (over && leaves && isMiddle(over, y)) {
      const parent = rowOf(target, over.id);
      const stays = !parent || parent.id === source.path().at(-1)?.id;
      return stays ? {} : { place: { parent: { id: parent.id, title: parent.title } } };
    }
    if (own ? !source.canOrder(row.doc) : !leaves) return {};

    const others = boxes.filter((box) => box.id !== key);
    const gap = others.filter((box) => (box.top + box.bottom) / 2 < y).length;
    const above = others[gap - 1];
    const below = others[gap];
    const line = lineAt(list, above?.bottom, below?.top);
    if (own)
      return gap === boxes.findIndex((b) => b.id === key) ? {} : { place: { to: gap }, line };

    const parent = target.path().at(-1);
    const known = target.ordered() && !target.searching() && (below || target.complete());
    if (!known || !others.length) return { place: { parent, end: target } };
    return { place: { parent, after: above?.id, before: below?.id }, line };
  }

  const isMiddle = ({ top, bottom }: { top: number; bottom: number }, y: number) =>
    Math.abs(y - (top + bottom) / 2) < (bottom - top) / 4;

  // Between the rows, or at the outer edge of the first or last one.
  function lineAt(list: HTMLElement | undefined, above?: number, below?: number) {
    if (!list) return undefined;
    const top = ((above ?? below ?? 0) + (below ?? above ?? 0)) / 2;
    if (!inView(top, scrollerOf(list))) return undefined;
    const { left, width } = list.getBoundingClientRect();
    return { left, top, width };
  }

  async function moveTo(level: DragLevel, row: Row, { parent, after, before }: LevelPlace) {
    const placeBefore = before ? { before } : undefined;
    const place = after ? { after } : placeBefore;
    const moved = await moveInto(row, level.path().at(-1), parent, {
      place,
      locale: options.locale(),
    });
    if (moved) await options.reload();
    return moved;
  }

  /**
   * Alt with an arrow key: up and down in the pane, right into the row above, left out of the level, next to the document
   * it sat in. The row keeps the focus, so the next key press moves it again. When no pane shows it, its parent gets it.
   */
  async function step(e: KeyboardEvent, level: DragLevel, index: number) {
    if (!e.altKey || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    const rows = level.rows();
    const row = rows[index]!;

    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const to = index + (e.key === "ArrowUp" ? -1 : 1);
      if (!rows[to] || !level.canOrder(row.doc)) return;
      const focused = e.target as HTMLElement;
      const done = level.reorder(index, to);
      await nextTick();
      focused.focus();
      return done;
    }

    if (!changesLevel(level, row.doc)) return;
    const place = e.key === "ArrowRight" ? { parent: rows[index - 1] } : placeOutside(level);
    if (!place || (e.key === "ArrowRight" && !place.parent)) return;
    if (await moveTo(level, row, place)) {
      await nextTick();
      (elementOf(row.id) ?? elementOf(place.parent?.id))?.focus();
    }
  }

  function placeOutside(level: DragLevel): LevelPlace | undefined {
    const path = level.path();
    const holder = path.at(-1);
    if (!holder) return undefined;
    const outer = [...levels].find((l) => l.path().at(-1)?.id === path.at(-2)?.id);
    const known = outer?.ordered() && !outer.searching();
    return { parent: path.at(-2), after: known ? holder.id : undefined };
  }

  function elementOf(id: string | undefined) {
    const rows = [...levels].flatMap((level) => [...(level.list()?.children ?? [])]);
    return (rows as HTMLElement[]).find((el) => el.dataset.key === id);
  }

  return {
    drag,
    /** The title of the dragged row. */
    title: computed(() => drag.value && rowOf(source, drag.value.key)?.title),
    update,
    movable,
    step,
    /** Adds a pane for the lifetime of the calling scope. */
    register(level: DragLevel) {
      levels.add(level);
      onScopeDispose(() => levels.delete(level));
    },
    onPointerdown(e: PointerEvent, level: DragLevel) {
      source = level;
      press(e);
    },
  };
}
