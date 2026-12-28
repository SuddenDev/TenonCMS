import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import { client, schema } from "@/shared/api";
import { useLocale } from "@/shared/composables/useLocale";
import { askConfirm } from "@/shared/composables/useAction";
import { localeLabel } from "@/shared/locale";
import { ownerKey } from "@/modules/documents/context";
import { parentIdOf } from "@/modules/documents/levels/nested";
import { readParentState } from "@/modules/documents/levels/composables/useParentGate";
import type { Doc } from "@/modules/documents/fields/fields";

type Titles = { from?: string; to?: string };

/**
 * The question before a document of collection `name` gets another parent, in the active language.
 * @returns `true` for a yes. `false`, with a toast that says why, for a parent the document cannot move to: one without a
 * version in the language, a draft for a published document, or one so deep that the document and those inside it do not
 * fit into `nested.maxDepth`. The question names the nested documents that move along.
 * `id` is missing for a new document, which gets its first parent without a question.
 */
export function useMoveQuestion() {
  const { t, locale: uiLocale } = useI18n();
  const { locale } = useLocale();

  async function askMove(
    { name, id }: { name: string; id?: string },
    from: string | null,
    to: string | null,
    titles: Titles,
  ) {
    const refusal = to ? await refusalOf(name, id, to) : undefined;
    if (refusal) {
      toast.error(refusal);
      return false;
    }
    if (!id && !from) return true;

    const nested = id ? await countOf(name, id) : 0;
    const question = [
      moveText(from ? (titles.from ?? "") : undefined, to ? (titles.to ?? "") : undefined),
      nested ? t("nested.moveNested", { count: nested }, nested) : "",
    ];
    return askConfirm(t("nested.move"), question.filter(Boolean).join(" "));
  }

  // Why the document cannot move to `to`, as `requireParent()` in core checks it. After a failed read, the save tells.
  async function refusalOf(name: string, id: string | undefined, to: string) {
    const active = schema.value.collections?.[name]?.localized ? locale.value : undefined;
    try {
      const [parent, own] = await Promise.all([
        readParentState(name, to, active),
        id
          ? client.findById(name as never, id, {
              populate: false,
              ...(active && { locale: active, fallback: false }),
            } as never)
          : undefined,
      ]);
      const title = parent.title || t("common.untitled");
      const language = active && localeLabel(active, uiLocale.value);
      if (!parent.saved) return t("nested.parent.moveUnsaved", { title, language });
      const maxDepth = schema.value.collections?.[name]?.nested?.maxDepth;
      if (maxDepth && !(await fits(name, id, to, maxDepth)))
        return t("nested.parent.tooDeep", { title, max: maxDepth });
      if (parent.live || !(own as { publishedAt?: string } | undefined)?.publishedAt) return;
      return language
        ? t("nested.parent.moveUnpublishedLocale", { title, language })
        : t("nested.parent.moveUnpublished", { title });
    } catch {
      return undefined;
    }
  }

  // Whether `id` and the documents inside it fit below `to`, in the levels the lists show. `id` is missing for a new one.
  async function fits(name: string, id: string | undefined, to: string, maxDepth: number) {
    const { nested, localized } = schema.value.collections![name]!;
    const key = nested!.parent;
    const read = {
      populate: false,
      ...(localized && { locale: locale.value, fallback: true }),
    };

    let left = maxDepth;
    for (let next: string | null | undefined = to; next && left > 0; left--) {
      const doc = (await client.findById(name as never, next, read as never)) as Doc;
      next = parentIdOf(doc[key]);
    }
    if (!id) return left > 0;

    // ponytail: one level reads 100 documents at most. Core refuses what this misses.
    for (let ids = [id]; ids.length; left--) {
      if (left < 1) return false;
      const where = { [key]: { in: ids } };
      const inside = await client.find(name as never, { ...read, where, limit: 100 } as never);
      ids = (inside as Doc[]).map((doc) => doc.id);
    }
    return true;
  }

  // `undefined` is the top level. A parent without a title shows as untitled.
  function moveText(from: string | undefined, to: string | undefined) {
    const untitled = t("common.untitled");
    if (from === undefined) return t("nested.moveFromTop", { to: to || untitled });
    if (to === undefined) return t("nested.moveToTop", { from: from || untitled });
    return t("nested.moveText", { from: from || untitled, to: to || untitled });
  }

  // A failed count asks without naming the nested documents.
  async function countOf(name: string, id: string) {
    const read = schema.value.collections?.[name]?.localized
      ? { locale: locale.value, fallback: true }
      : {};
    try {
      return (await client.countNested(name as never, [id], read as never))[id] ?? 0;
    } catch {
      return 0;
    }
  }

  return askMove;
}

/**
 * {@link useMoveQuestion} for the field input that holds the parent. It calls `confirmMove()` with the old and the new
 * parent before it writes the change.
 * @returns `confirmMove()`: also `true` when the field is not the collection's parent field, or the parent stays.
 */
export function useParentMove(field: () => { name: string; path?: string }) {
  const owner = inject(ownerKey, undefined);
  const askMove = useMoveQuestion();
  // Globals do not nest.
  const name = computed(() =>
    owner?.value && "collection" in owner.value ? owner.value.collection : undefined,
  );
  const isParent = computed(() => {
    const { name: fieldName, path } = field();
    const nested = name.value ? schema.value.collections?.[name.value]?.nested : undefined;
    return !!nested && (path ?? fieldName) === nested.parent;
  });

  async function confirmMove(
    from: string | null | undefined,
    to: string | null | undefined,
    titles: Titles,
  ) {
    if (!isParent.value || (from ?? null) === (to ?? null)) return true;
    const id = owner?.value && "id" in owner.value ? owner.value.id : undefined;
    return askMove({ name: name.value!, id }, from ?? null, to ?? null, titles);
  }

  return { isParent, confirmMove };
}
