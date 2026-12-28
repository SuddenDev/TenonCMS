import { onScopeDispose, shallowRef } from "vue";

const MOUSE_START = 5;
const PRESS_MS = 300;
const EDGE = 40;

/** The line at the new place, in the viewport. */
export type DragLine = { left: number; top: number; width: number };
type Point = { key: string; startX: number; x: number; y: number };
export type Drag<Place> = Point & { place?: Place; line?: DragLine };

/**
 * Drags rows with the pointer. The rows stay where they are, and `DragMarker.vue` shows the new place. Only an element
 * with `data-drag-handle` and `data-key` moves. A mouse starts at once, a finger after a long press, so a swipe still
 * scrolls. Escape ends the drag.
 *
 * `locate()`: the place under the pointer, empty where the row cannot go, `undefined` when the row is gone, which ends
 * the drag. `scroller()`: the element that scrolls along while the pointer is near its upper or lower edge.
 * @returns `onPointerdown()` for the element that holds the rows. `update()` reads the place under the pointer again,
 * e.g. after rows were added.
 */
export function usePointerDrag<Place>(options: {
  locate: (at: Point) => { place?: Place; line?: DragLine } | undefined;
  scroller: (x: number, y: number) => HTMLElement | undefined;
  drop: (key: string, place: Place) => void;
}) {
  const drag = shallowRef<Drag<Place>>();
  let pressed: { key: string; x: number; y: number } | undefined;
  let listening: AbortController | undefined;
  let press: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;

  function begin(key: string, x: number, y: number, startX = x) {
    clearTimeout(press);
    pressed = undefined;
    getSelection()?.removeAllRanges();
    drag.value = { key, startX, x, y };
    update();
    frame = requestAnimationFrame(scroll);
  }

  function update(x = drag.value?.x ?? 0, y = drag.value?.y ?? 0) {
    if (!drag.value) return;
    const { key, startX } = drag.value;
    const at = { key, startX, x, y };
    const found = options.locate(at);
    if (!found) return end();
    drag.value = { ...at, ...found };
  }

  function scroll() {
    const now = drag.value;
    if (!now) return;
    const area = options.scroller(now.x, now.y);
    if (area) {
      const { top, bottom } = area.getBoundingClientRect();
      const down = now.y > bottom - EDGE ? 8 : 0;
      const by = now.y < top + EDGE ? -8 : down;
      const before = area.scrollTop;
      if (by) area.scrollTop += by;
      if (area.scrollTop !== before) update();
    }
    frame = requestAnimationFrame(scroll);
  }

  function end() {
    clearTimeout(press);
    cancelAnimationFrame(frame);
    pressed = undefined;
    drag.value = undefined;
    listening?.abort();
  }

  function onPointerdown(e: PointerEvent) {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>("[data-drag-handle]");
    if (e.button !== 0 || !e.isPrimary || !row?.dataset.key) return;
    if (target.closest("button, input, [role=checkbox]")) return;

    const at = { key: row.dataset.key, x: e.clientX, y: e.clientY };
    pressed = at;
    listen();
    clearTimeout(press);
    if (e.pointerType !== "mouse") press = setTimeout(() => begin(at.key, at.x, at.y), PRESS_MS);
  }

  // The window hears the pointer outside the rows, too. The listeners live from the press to the end of the drag.
  function listen() {
    listening?.abort();
    listening = new AbortController();
    const { signal } = listening;
    const stop = (e: Event) => drag.value && e.preventDefault();
    window.addEventListener("pointermove", onMove, { signal });
    window.addEventListener("pointerup", onUp, { signal });
    window.addEventListener("pointercancel", end, { signal });
    window.addEventListener("blur", end, { signal });
    window.addEventListener("keydown", onKey, { signal, capture: true });
    // A long press neither scrolls nor opens a menu, and no text gets selected.
    window.addEventListener("touchmove", stop, { signal, passive: false });
    window.addEventListener("contextmenu", stop, { signal });
    window.addEventListener("selectstart", stop, { signal });
    // The browser's own drag of a link would take the pointer away.
    window.addEventListener("dragstart", (e) => e.preventDefault(), { signal });
  }

  function onMove(e: PointerEvent) {
    if (drag.value) return update(e.clientX, e.clientY);
    if (!pressed || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < MOUSE_START) return;
    // A finger that moves before the long press scrolls.
    if (e.pointerType !== "mouse") return end();
    begin(pressed.key, e.clientX, e.clientY, pressed.x);
  }

  function onUp() {
    const done = drag.value;
    end();
    if (!done) return;
    swallowClick();
    if (done.place) options.drop(done.key, done.place);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || !drag.value) return;
    e.preventDefault();
    e.stopPropagation();
    end();
    // The button is still down, and its click MUST NOT open the row.
    window.addEventListener("pointerup", swallowClick, { once: true });
  }
  onScopeDispose(end);

  return { drag, onPointerdown, update };
}

/** The nearest element around `el` that scrolls up and down. */
export function scrollerOf(el: HTMLElement | null | undefined) {
  let at = el?.parentElement;
  while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
  return at ?? undefined;
}

/** Whether a line at `top` is in the visible part of the element that scrolls. */
export function inView(top: number, area: HTMLElement | undefined) {
  const view = area?.getBoundingClientRect();
  return !view || (top >= view.top && top <= view.bottom);
}

// The release of a drag over its own row counts as a click, which would open it.
function swallowClick() {
  const swallow = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, { capture: true }));
}
