import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { client, schema } from "@/shared/api";
import { useLocale } from "@/shared";
import { askConfirm } from "@/shared/composables/useAction";
import { localeLabel } from "@/shared/locale";
import { ownerKey } from "@/modules/documents/fields";
import { readParentState } from "@/modules/documents/composables/useParentGate";

/**
 * The confirmation before a document of a nested collection moves to another parent. A field input calls it with the
 * old and the new parent before it writes the change.
 * @returns `confirmMove()`: `true` when the field is not the collection's parent field, the parent stays, or a new
 * document without a parent gets its first one. `false`, with a toast that says why, for a parent the document cannot
 * move to: one without a version in the language, or a draft for a published document. Else it asks, and names the
 * nested documents that move along.
 */
export function useParentMove(field: () => { name: string; path?: string }) {
  const owner = inject(ownerKey, undefined);
  const { t, locale: uiLocale } = useI18n();
  const { locale } = useLocale();
  // Globals do not nest.
  const name = computed(() =>
    owner?.value && "collection" in owner.value ? owner.value.collection : undefined,
  );
  const collection = computed(() =>
    name.value ? schema.value.collections?.[name.value] : undefined,
  );
  const isParent = computed(() => {
    const { name, path } = field();
    return !!collection.value?.nested && (path ?? name) === collection.value.nested.parent;
  });

  async function confirmMove(
    from: string | null | undefined,
    to: string | null | undefined,
    titles: { from?: string; to?: string },
  ) {
    if (!isParent.value || (from ?? null) === (to ?? null)) return true;
    const id = owner?.value && "id" in owner.value ? owner.value.id : undefined;
    const refusal = to ? await refusalOf(id, to) : undefined;
    if (refusal) {
      toast.error(refusal);
      return false;
    }
    if (!id && !from) return true;

    const nested = id ? await countOf(id) : 0;
    const question = [
      moveText(from ? (titles.from ?? "") : undefined, to ? (titles.to ?? "") : undefined),
      nested ? t("nested.moveNested", { count: nested }, nested) : "",
    ];
    return askConfirm(t("nested.move"), question.filter(Boolean).join(" "));
  }

  // Why the document cannot move to `to`, as `requireParent()` in core checks it. After a failed read, the save tells.
  async function refusalOf(id: string | undefined, to: string) {
    const active = collection.value?.localized ? locale.value : undefined;
    try {
      const [parent, own] = await Promise.all([
        readParentState(name.value!, to, active),
        id
          ? client.findById(name.value as never, id, {
              populate: false,
              ...(active && { locale: active, fallback: false }),
            } as never)
          : undefined,
      ]);
      const title = parent.title || t("common.untitled");
      const language = active && localeLabel(active, uiLocale.value);
      if (!parent.saved) return t("nested.parent.moveUnsaved", { title, language });
      if (parent.live || !(own as { publishedAt?: string } | undefined)?.publishedAt) return;
      return language
        ? t("nested.parent.moveUnpublishedLocale", { title, language })
        : t("nested.parent.moveUnpublished", { title });
    } catch {
      return undefined;
    }
  }

  // `undefined` is the top level. A parent without a title shows as untitled.
  function moveText(from: string | undefined, to: string | undefined) {
    const untitled = t("common.untitled");
    if (from === undefined) return t("nested.moveFromTop", { to: to || untitled });
    if (to === undefined) return t("nested.moveToTop", { from: from || untitled });
    return t("nested.moveText", { from: from || untitled, to: to || untitled });
  }

  // A failed count asks without naming the nested documents.
  async function countOf(id: string) {
    const read = collection.value?.localized ? { locale: locale.value, fallback: true } : {};
    try {
      return (await client.countNested(name.value as never, [id], read as never))[id] ?? 0;
    } catch {
      return 0;
    }
  }

  return { isParent, confirmMove };
}
