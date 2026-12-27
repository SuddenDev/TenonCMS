import { inject } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { toast } from "vue-sonner";
import { client, schema } from "@/shared/api";
import { CONTENT } from "@/shared/options";
import { useStacked } from "@/shared/composables/usePanes";
import { titleField } from "@/modules/documents/fields/fields";
import { tableBackKey } from "@/modules/documents/context";
import { levelOf, levelQuery } from "@/modules/documents/levels/nested";

/**
 * Keeps the panes of a nested collection on the document the route opens. `follow(id, parent, count, moved)` opens the
 * level of its nested documents when it has some, else the level of `parent`, and leaves the document open. `count`: the
 * number of its nested documents, `undefined` while unknown, which leaves an open level of them open. `moved`: the
 * document left its level while open, as through a save, and a toast says where it went.
 * @returns Whether the route changed, or `undefined` when the route does not list the document, so nothing applies.
 *
 * On a phone, which shows one pane at a time, it always opens the level the document sits in, so Back leads there.
 *
 * It does nothing for a document the route does not open, such as a reference pane, and where no pane list shows: the
 * table and the preview.
 */
export function useLevelFollow(name: string) {
  const router = useRouter();
  const back = inject(tableBackKey, undefined);
  const stacked = useStacked();
  const { t } = useI18n();

  return async function follow(
    id: string,
    parent: string | null,
    count: number | undefined,
    moved: boolean,
  ): Promise<boolean | undefined> {
    const entry = schema.value.collections?.[name];
    const route = router.currentRoute.value;
    const listed = route.path.startsWith(`${CONTENT}/collections/`) && !back?.value;
    if (!entry?.nested || !listed || route.params.name !== name || route.params.id !== id) {
      return undefined;
    }
    const level = levelOf(route.query);
    const holds = !stacked.value && (count === undefined ? level === id : count > 0);
    const next = holds ? id : (parent ?? undefined);
    // A document that keeps its own level open moves without a new route.
    if (moved && (holds || level !== next)) void announce(parent);
    if (level === next) return false;

    const { parent: _, ...rest } = route.query;
    await router.replace({ path: route.path, query: { ...rest, ...levelQuery(next) } });
    return true;
  };

  async function announce(parent: string | null) {
    const entry = schema.value.collections?.[name];
    if (!entry) return;
    if (!parent) return void toast(t("nested.movedTop"));
    const doc = await client
      .findById(name as never, parent, { populate: false } as never)
      .catch(() => undefined);
    toast(
      t("nested.moved", { title: String(doc?.[titleField(entry)] || "") || t("common.untitled") }),
    );
  }
}
