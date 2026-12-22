import { inject } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { toast } from "vue-sonner";
import { client, schema } from "@/shared/api";
import { CONTENT } from "@/shared/options";
import { tableBackKey, titleField } from "@/modules/documents/fields";
import { levelOf, levelQuery } from "@/modules/documents/nested";

/**
 * Keeps the pane list of a nested collection on the level of the document the route opens. `follow(id, parent, moved)`
 * moves the list to the level of `parent` and leaves the document open. `moved`: the document left its level while
 * open, as through a save, and a toast says where it went.
 * @returns Whether the list moved, or `undefined` when the route does not list the document, so nothing applies.
 *
 * It does nothing for a document the route does not open, such as a reference pane, for a list of every level, and
 * where no pane list shows: the table and the preview.
 */
export function useLevelFollow(name: string) {
  const router = useRouter();
  const back = inject(tableBackKey, undefined);
  const { t } = useI18n();

  return async function follow(
    id: string,
    parent: string | null,
    moved: boolean,
  ): Promise<boolean | undefined> {
    const entry = schema.value.collections?.[name];
    const route = router.currentRoute.value;
    const listed = route.path.startsWith(`${CONTENT}/collections/`) && !back?.value;
    if (!entry?.nested || !listed || route.params.name !== name || route.params.id !== id) {
      return undefined;
    }
    const level = levelOf(route.query);
    if (level.all || (level.parent ?? null) === parent) return false;

    const { parent: _, levels: __, ...rest } = route.query;
    const query = { ...rest, ...levelQuery({ parent: parent ?? undefined, all: false }) };
    await router.replace({ path: route.path, query });
    if (moved) void announce(parent);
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
