import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import type { Collection } from "../../../../../core/src/schema";
import { can } from "@/shared/access";
import { client, CmsError } from "@/shared/api";
import { usePerspective } from "@/shared/composables/usePerspective";
import { localeLabel } from "@/shared/locale";
import { holdDoc } from "@/modules/documents/composables/useOpenDocs";
import { parentsChanged } from "@/modules/documents/composables/useParentGate";
import { useMoveQuestion } from "@/modules/documents/composables/useParentMove";

type Doc = Record<string, any>;
type Named = { id: string; title: string };
type Place = { before: string } | { after: string };

// Long enough to read the text and reach the button. The toast also waits while the pointer is on it.
const PUBLISH_TOAST_MS = 20_000;

/**
 * Gives a document of a nested collection another parent from a list, like the parent field of its form does. `reload`
 * loads the list again after a publish from the toast.
 *
 * `canMove()`: whether the user MAY change the parent of `doc`. Not in the Published view, where a move that is still a
 * draft would not show.
 *
 * `moveInto()` asks first and saves the parent in the language of the list: as a draft in a collection with drafts, so
 * nothing gets published. Then it puts the document next to `place`. Without one, it stays at the end of the level, where
 * core puts a moved document. It refuses a document without a version in the language, which the save would create, one
 * that someone else edits, and one whose open form has edits that do not save.
 * @returns Whether the parent changed. A later error, as of the order, shows and still counts as moved.
 */
export function useTreeMove(name: string, collection: () => Collection, reload: () => unknown) {
  const { t, locale: uiLocale } = useI18n();
  const askMove = useMoveQuestion();
  const drafts = () => collection().drafts !== false;

  function canMove(doc: Doc) {
    const { nested, fields } = collection();
    const field = nested && fields[nested.parent];
    if (!field || ("readOnly" in field && field.readOnly) || !can(field, "update")) return false;
    if (drafts() && usePerspective().perspective === "published") return false;
    return can(collection(), "update", doc);
  }

  async function moveInto(
    doc: Named,
    from: Named | undefined,
    to: Named | undefined,
    { place, locale }: { place?: Place; locale?: string },
  ): Promise<boolean> {
    let moved = false;
    const form = await holdDoc(name, doc.id);
    try {
      if (!form.saved) return refuse(t("nested.moveUnsavedEdits", { title: doc.title }));

      const own = (await client.findById(name, doc.id, {
        populate: false,
        ...(locale && { locale, fallback: false }),
      } as never)) as Doc;
      if (locale && !own.locales.includes(locale)) {
        const language = localeLabel(locale, uiLocale.value);
        return refuse(t("nested.moveUntranslated", { title: doc.title, language }));
      }

      const titles = { from: from?.title, to: to?.title };
      if (!(await askMove({ name, id: doc.id }, from?.id ?? null, to?.id ?? null, titles)))
        return false;

      // The lock is per user, so freeing it would take it from a form of the same user in another tab. It runs out.
      const lock = await client.lock(name, doc.id);
      if (!lock.mine)
        return refuse(t("documents.lockedBy", { name: lock.user.name || t("documents.someone") }));

      const save = drafts() ? client.updateDraft : client.update;
      const data = { [collection().nested!.parent]: to?.id ?? null };
      const { updatedAt } = await save(name, doc.id, data, { locale, updatedAt: own.updatedAt });
      moved = true;
      const text = to ? t("nested.moved", { title: to.title }) : t("nested.movedTop");
      if (drafts() && own.publishedAt)
        offerPublish(text, doc, !!own.hasDraft || !!own.sharedDraft, { locale, updatedAt });
      else toast(text);

      if (place)
        await client.reorder(name, doc.id, place, locale ? { locale, fallback: true } : undefined);
    } catch (e) {
      toast.error(messageOf(e));
    } finally {
      await form.release(moved);
    }
    return moved;
  }

  function refuse(reason: string) {
    toast.error(reason);
    return false;
  }

  type Version = { locale?: string; updatedAt?: string };

  // `more`: the draft held other changes before the move, and a publish takes them along.
  function offerPublish(text: string, doc: Named, more: boolean, version: Version) {
    toast.warning(text, {
      description: more
        ? `${t("nested.movedDraft")} ${t("nested.movedDraftMore")}`
        : t("nested.movedDraft"),
      duration: PUBLISH_TOAST_MS,
      closeButton: true,
      action: { label: t("schedule.publishNow"), onClick: () => void publish(doc, version) },
    });
  }

  // Publishes the version the toast spoke of. A later save answers 409, so no change goes live that it did not name.
  async function publish(doc: Named, version: Version) {
    let published = false;
    const form = await holdDoc(name, doc.id);
    try {
      if (!form.saved) return void refuse(t("nested.publishUnsavedEdits", { title: doc.title }));
      await client.publish(name, doc.id, version);
      published = true;
      toast.success(t("nested.published", { title: doc.title }));
    } catch (e) {
      const changed = e instanceof CmsError && e.body?.code === "CHANGED";
      toast.error(changed ? t("nested.publishChanged", { title: doc.title }) : messageOf(e));
    } finally {
      await form.release(published);
    }
    if (!published) return;
    parentsChanged();
    await reload();
  }

  return { canMove, moveInto };
}

// Core names the reason at the parent field, and the message alone only says that the data is invalid.
function messageOf(e: unknown) {
  const reasons = e instanceof CmsError ? Object.values(e.body?.errors ?? {}) : [];
  return String(reasons[0] ?? (e as Error).message);
}
