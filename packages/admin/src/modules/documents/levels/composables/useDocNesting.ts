import { computed, inject, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { client, CmsError, schema } from "@/shared/api";
import { can } from "@/shared/access";
import { askConfirm } from "@/shared/composables/useAction";
import { useStacked } from "@/shared/composables/usePanes";
import { DeletionCancelled } from "@/shared/linked-deletion";
import { collectionPath, documentPath } from "@/shared/options";
import { tableBackKey } from "@/modules/documents/context";
import { useListLocale } from "@/modules/documents/composables/useListLocale";
import { useLevelChain } from "@/modules/documents/levels/composables/useLevelChain";
import { useLevelFollow } from "@/modules/documents/levels/composables/useLevelFollow";
import { useNestedCounts } from "@/modules/documents/levels/composables/useNestedCounts";
import { useNestedLabels } from "@/modules/documents/levels/composables/useNestedLabels";
import { useParentGate } from "@/modules/documents/levels/composables/useParentGate";
import {
  canNest,
  levelOf,
  levelQuery,
  levelRoute,
  parentIdOf,
} from "@/modules/documents/levels/nested";
import { writeState } from "@/modules/documents/table/url-state";

type Doc = Record<string, unknown>;

/**
 * The place of a pane's document in a nested collection: its parent and the documents above it, its nested documents
 * and the ways to them, and what it waits for before a save or a publish. The panes follow the document's level.
 * Everything is empty for a collection that is not nested.
 * @param pane `closable`: a reference pane. `previewing`: the pane sits next to the preview.
 * @param open `id`: `"new"` until the first save. `doc`: the loaded document. `defaults`: the default language's
 * data. `held`: above zero while a list writes the document.
 */
export function useDocNesting(
  pane: { name: string; closable?: boolean; previewing?: boolean },
  open: {
    id: Ref<string>;
    doc: Ref<Doc | null>;
    defaults: Ref<Doc | undefined>;
    readOnly: Ref<boolean>;
    held: Ref<number>;
  },
) {
  const { t } = useI18n();
  const router = useRouter();
  const route = useRoute();
  const back = inject(tableBackKey, undefined);
  const collection = computed(() => schema.value.collections?.[pane.name]);
  const isNew = computed(() => open.id.value === "new");

  // A document with nested documents cannot be deleted. They count as in the list: an untranslated one counts with its
  // default language, so the pane and the list's badge agree.
  const listLocale = useListLocale(() => collection.value);
  const nested = useNestedCounts(
    pane.name,
    () => collection.value,
    () => listLocale.localeOptions.value,
  );
  const nestedCount = computed(() => nested.counts.value[open.id.value] ?? 0);
  const refreshCount = () => void nested.refresh([open.id.value]);
  const nestedLabels = useNestedLabels(() => collection.value);
  const levelFollow = useLevelFollow(pane.name);

  // A new document opened in a level of a nested collection starts inside that level's document.
  const startParent = () => {
    const parentKey = collection.value?.nested?.parent;
    const parent = levelOf(route.query);
    return parentKey && parent && !pane.closable ? { [parentKey]: parent } : {};
  };

  // A document without a version in the active language has no parent there. The form starts with the parent the list
  // shows it under, so its first save stays in that level.
  async function withListedParent(d: Doc) {
    const key = collection.value?.nested?.parent;
    if (!key || listLocale.isTranslated(d) || d[key]) return d;
    const listed = await client.findById(pane.name, d.id as string, {
      populate: false,
      ...listLocale.localeOptions.value,
    });
    return { ...d, [key]: parentIdOf(listed[key]) ?? null };
  }

  // The ways to the nested documents show for a saved document that has some, unless the pane next to it lists them.
  const stackedPanes = useStacked();
  const listedNext = computed(
    () => !back?.value && !stackedPanes.value && levelOf(route.query) === open.id.value,
  );
  const hasNestedItems = computed(() => !isNew.value && nestedCount.value > 0 && !listedNext.value);

  // The list of its nested documents takes the place of the document. The table has no levels, so it filters by
  // the parent and keeps only its order.
  function viewNested() {
    const id = open.id.value;
    if (!back?.value) return router.push(levelRoute(pane.name, id));

    const { ref: _, parent: __, ...table } = route.query;
    const sort = typeof table.sort === "string" ? table.sort : undefined;
    const filters = [{ key: collection.value!.nested!.parent, op: "in" as const, value: [id] }];
    return router.push({
      path: collectionPath(pane.name),
      query: writeState(table, { sort, q: "", page: 1, filters }),
    });
  }

  // The new document starts inside this one, and the list shows its level. The table keeps its query for the way back.
  function addNested() {
    const { ref: _, ...table } = route.query;
    const level = levelQuery(open.id.value);
    return router.push({
      path: documentPath(pane.name, "new"),
      query: back?.value ? { ...table, ...level } : level,
    });
  }

  // Nested documents keep their parent: core refuses to unpublish it or to remove its version while they need it. The
  // question names how many, and a yes opens their level. The refusal counts as answered either way.
  async function withNested<T>(kind: "published" | "version", action: () => Promise<T>) {
    try {
      return await action();
    } catch (e) {
      if (!(e instanceof CmsError) || e.status !== 409 || e.body?.code !== "NESTED") throw e;

      const count = e.body.references.length;
      if (await askConfirm(nestedLabels.view(), t(`nested.needed.${kind}`, { count }, count)))
        viewNested();
      throw new DeletionCancelled();
    }
  }

  // The parent of the open document as the list sees it: an untranslated document has its default language's.
  // `undefined` while unknown.
  const openParent = computed(() => {
    const key = collection.value?.nested?.parent;
    if (!key || isNew.value || !open.doc.value) return undefined;
    const source = listLocale.isTranslated(open.doc.value) ? open.doc.value : open.defaults.value;
    return source ? parentIdOf(source[key]) : undefined;
  });
  // A document goes where its parent is first: the notice says what is missing, and saving or publishing waits for it.
  const parentId = computed(() =>
    isNew.value
      ? (startParent()[collection.value?.nested?.parent ?? ""] ?? null)
      : openParent.value,
  );

  // The documents above this one, for the breadcrumb and for a collection with a limit of levels. The breadcrumb leads
  // back to the table, so a reference pane has none.
  const crumbs = computed(() => (pane.closable ? undefined : back?.value));
  const chain = useLevelChain(
    pane.name,
    () => collection.value,
    () =>
      crumbs.value || collection.value?.nested?.maxDepth
        ? (parentId.value ?? undefined)
        : undefined,
    () => listLocale.localeOptions.value,
  );
  const above = computed(() =>
    chain.loading.value || chain.missing.value ? [] : chain.steps.value,
  );
  const parentCrumbs = computed(() =>
    above.value.map(({ id, title }) => ({
      id,
      title: title || t("documents.untitled"),
      to: parentRoute(id),
    })),
  );
  const holdsNested = computed(
    () => !chain.loading.value && canNest(collection.value?.nested, above.value.length + 1),
  );

  // A document above this one replaces it and the panes next to it. In the pane view, the level inside it stays open.
  function parentRoute(id: string) {
    if (pane.previewing) return { path: `/presentation/collections/${pane.name}/${id}` };
    // `ref` holds the panes next to this document.
    const { ref: _, parent: __, ...table } = router.currentRoute.value.query;
    return { path: documentPath(pane.name, id), query: back?.value ? table : levelQuery(id) };
  }
  const openParentDoc = () => parentId.value && router.push(parentRoute(parentId.value));

  const gate = useParentGate(pane.name, () => ({
    parent: parentId.value,
    first: isNew.value || (!!open.doc.value && !listLocale.isTranslated(open.doc.value)),
    live: !!open.doc.value?.publishedAt,
  }));
  const waits = computed(() =>
    open.doc.value && !open.readOnly.value ? gate.blocked.value : undefined,
  );

  // The Nesting entries of the document's menu.
  const menu = computed(() => {
    if (!collection.value?.nested || !open.doc.value) return undefined;
    const addable = !isNew.value && holdsNested.value && can(collection.value, "create");
    return {
      parent: parentId.value ? t("nested.parent.open") : undefined,
      view: hasNestedItems.value ? nestedLabels.view() : undefined,
      add: addable ? nestedLabels.add() : undefined,
    };
  });

  // The panes follow the open document and whether it has nested ones, also when the route changes, as when a new
  // document gets its id on its first save. A new parent while the document stays open is a move, and so is the level
  // a new document lands in.
  let fresh = open.id.value === "new";
  watch(
    [
      openParent,
      () => nested.counts.value[open.id.value],
      () => route.params.id,
      () => route.query.parent,
    ],
    async ([parent, count], [before]) => {
      if (parent === undefined) return;
      // A move from a list has its own toast.
      const moved = !open.held.value && (fresh || (before !== undefined && before !== parent));
      if ((await levelFollow(open.id.value, parent, count, moved)) !== undefined) fresh = false;
    },
  );

  return {
    startParent,
    withListedParent,
    withNested,
    refreshCount,
    nestedCount,
    hasNestedItems,
    viewLabel: nestedLabels.view,
    viewNested,
    addNested,
    crumbs,
    parentCrumbs,
    openParentDoc,
    parentTitle: gate.title,
    waits,
    menu,
  };
}
