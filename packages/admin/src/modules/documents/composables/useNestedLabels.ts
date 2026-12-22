import { useI18n } from "vue-i18n";
import type { Collection } from "../../../../../core/src/schema";
import { text } from "@/shared/i18n";

/**
 * The texts about the nested documents of a collection. They use its `nested.itemLabels` when it sets both forms, so
 * "Add nested Session" and "3 Sessions", else "Add nested" and "3 nested". Labels keep their case, because nouns in some
 * languages start with a capital.
 */
export function useNestedLabels(collection: () => Collection | undefined) {
  const { t } = useI18n();
  const names = () => {
    const labels = collection()?.nested?.itemLabels;
    const singular = text(labels?.singular);
    const plural = text(labels?.plural);
    return singular && plural ? { singular, plural } : undefined;
  };

  return {
    count: (count: number) => {
      const n = names();
      return n
        ? t("nested.countItems", { count, ...n }, count)
        : t("nested.count", { count }, count);
    },
    view: () => {
      const n = names();
      return n ? t("nested.viewItems", { items: n.plural }) : t("nested.view");
    },
    add: () => {
      const n = names();
      return n ? t("nested.addItem", { item: n.singular }) : t("nested.add");
    },
    empty: () => {
      const n = names();
      return n ? t("nested.emptyItems", { items: n.plural }) : t("nested.empty");
    },
  };
}
