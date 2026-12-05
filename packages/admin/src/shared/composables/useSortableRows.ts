import {
  type MaybeComputedElementRef,
  unrefElement,
  usePreferredReducedMotion,
} from "@vueuse/core";
import { insertNodeAt, removeNode, useSortable } from "@vueuse/integrations/useSortable";
import { nextTick } from "vue";

/**
 * Lets the element children of `el` move by drag and drop. A drag starts anywhere inside an element with
 * `data-drag-handle`, e.g. the whole row. On a touch screen it starts after a long press, so a swipe still scrolls. The
 * other rows slide aside while one moves. The drop is undone in the DOM, so Vue keeps rendering the list: `onMove` gets
 * the old and the new index and MUST reorder the list. `el` MAY be empty, e.g. while the rows cannot move.
 * @returns `step()`, the keyboard way: Alt with an arrow key inside a row moves it by one.
 */
export function useSortableRows(
  el: MaybeComputedElementRef,
  onMove: (from: number, to: number) => void,
) {
  const motion = usePreferredReducedMotion();

  useSortable(el, [], {
    watchElement: true,
    handle: "[data-drag-handle]",
    delay: 300,
    delayOnTouchOnly: true,
    touchStartThreshold: 5,
    animation: motion.value === "reduce" ? 0 : 150,
    ghostClass: "opacity-40",
    onUpdate: (e) => {
      removeNode(e.item);
      insertNodeAt(e.from, e.item, e.oldIndex!);
      if (e.oldIndex !== e.newIndex) onMove(e.oldIndex!, e.newIndex!);
    },
  });

  // The focused element MUST keep the focus, so the next key press moves the same row again.
  async function step(e: KeyboardEvent, index: number) {
    const by = e.altKey ? { ArrowUp: -1, ArrowDown: 1 }[e.key] : undefined;
    if (!by) return;
    e.preventDefault();
    const to = index + by;
    const count = (unrefElement(el) as HTMLElement | undefined)?.children.length ?? 0;
    if (to < 0 || to >= count) return;

    const focused = e.target as HTMLElement;
    onMove(index, to);
    await nextTick();
    focused.focus();
  }

  return { step };
}
