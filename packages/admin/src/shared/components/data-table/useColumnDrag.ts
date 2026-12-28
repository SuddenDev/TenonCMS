import { ref } from "vue";

/**
 * Moves the columns of a table: a header by drag and drop, or with Alt and the left or right arrow key. `reorder()`
 * gets the keys in their new order. Bind each handler to the header of the column whose key it takes.
 */
export function useColumnDrag(options: {
  keys: () => string[];
  enabled: () => boolean;
  reorder: (keys: string[]) => void;
}) {
  const dragged = ref<string>();
  const over = ref<string>();

  // The column takes the place of `target`, so it lands after a column to its right and before one to its left.
  function move(key: string, target: number) {
    const keys = [...options.keys()];
    const from = keys.indexOf(key);
    if (from === target || target < 0 || target >= keys.length) return;
    keys.splice(from, 1);
    keys.splice(target, 0, key);
    options.reorder(keys);
  }

  function onDragstart(e: DragEvent, key: string) {
    if (!options.enabled()) return;
    dragged.value = key;
    e.dataTransfer?.setData("text/plain", key);
  }
  function onDragover(e: DragEvent, key: string) {
    if (!dragged.value) return;
    e.preventDefault();
    over.value = key;
  }
  function onDragleave(key: string) {
    if (over.value === key) over.value = undefined;
  }
  function onDragend() {
    dragged.value = over.value = undefined;
  }
  function onDrop(target: string) {
    const key = dragged.value;
    onDragend();
    if (key) move(key, options.keys().indexOf(target));
  }
  function onKeydown(e: KeyboardEvent, key: string) {
    if (!options.enabled() || !e.altKey) return;
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    move(key, options.keys().indexOf(key) + by);
  }

  /** The side of the column `key` where the dragged column lands, `undefined` when the drag is not over it. */
  function dropSide(key: string) {
    if (!dragged.value || over.value !== key) return undefined;
    const keys = options.keys();
    return keys.indexOf(dragged.value) < keys.indexOf(key) ? "after" : "before";
  }

  return { dragged, dropSide, onDragstart, onDragover, onDragleave, onDragend, onDrop, onKeydown };
}
