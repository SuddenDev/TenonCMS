import { type Ref, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { client } from "@/shared/api";
import { askConfirm } from "@/shared/composables/useAction";
import { i18n } from "@/shared/i18n";
import { moveItem } from "@/modules/documents/items";

type Placement = { before: string } | { after: string };

/** The order a list shows when it is not the custom order, and the language it reads in. */
export type ShownOrder = { sort: string; locale?: string; fallback?: boolean };

/**
 * `read`: the language of the list, sent with a move in the custom order, so the server finds the level a nested
 * document sits in as the list shows it. `replace`: the title and question before a move replaces the custom order.
 */
export type ReorderOptions = {
  read?: () => { locale?: string; fallback?: boolean } | undefined;
  replace?: () => { title: string; text: string } | undefined;
};

/**
 * Where a document lands that moves from `from` to `to` in `ids`: after the one it passes going down, before the one
 * it passes going up.
 */
export function placementOf(ids: readonly string[], from: number, to: number): Placement {
  return to > from ? { after: ids[to]! } : { before: ids[to]! };
}

/**
 * Whether an orderable collection has a custom order yet, that is, whether a move placed a document. A list shows the
 * custom order by default once there is one.
 * @returns `undefined` while the server answers, `false` for a collection that is not orderable.
 */
export function useHasCustomOrder(name: string, orderable: () => boolean) {
  const has = ref<boolean>();
  watch(
    orderable,
    async (on) => {
      has.value = on
        ? (await client.count(name, { where: { custom: { ne: null } } }).catch(() => 0)) > 0
        : false;
    },
    { immediate: true },
  );
  return has;
}

/**
 * Moves a document of a loaded list in its custom order: in `docs` at once, then on the server. `shown` is the order on
 * screen when it is not the custom order: the server makes it the custom order first. That asks for a yes when it
 * replaces a custom order, so `hasOrder` MUST be known. A refused move shows the error and calls `reload()`, so the list
 * shows the stored order again.
 * @returns `reorder(from, to, shown)`: `true` when the server took the move. A move onto itself or past the ends does
 * nothing.
 */
export function useReorder(
  name: string,
  docs: Ref<Record<string, any>[]>,
  reload: () => unknown,
  hasOrder: Ref<boolean | undefined>,
  options: ReorderOptions = {},
) {
  const { t } = i18n.global;
  const replaceText = () =>
    options.replace?.() ?? {
      title: t("documents.replaceOrder"),
      text: t("documents.replaceOrderText"),
    };

  return async function reorder(from: number, to: number, shown?: ShownOrder) {
    const ids = docs.value.map((d) => String(d.id));
    if (from === to || !ids[from] || !ids[to]) return false;
    const replaces = shown && hasOrder.value;
    if (replaces) {
      const { title, text } = replaceText();
      if (!(await askConfirm(title, text))) return false;
    }

    docs.value = moveItem(docs.value, from, to);
    try {
      await client.reorder(name, ids[from], placementOf(ids, from, to), shown ?? options.read?.());
      hasOrder.value = true;
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      await reload();
      return false;
    }
  };
}
