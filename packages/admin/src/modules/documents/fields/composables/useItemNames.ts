import { useI18n } from "vue-i18n";
import { text } from "@/shared/i18n";
import { blockOf, type Item, itemTitle, type ListField } from "@/modules/documents/fields/items";
import type { MoveTarget } from "@/modules/documents/fields/composables/useItemTree";

/** Names for rows and lists. */
export function useItemNames() {
  const { t } = useI18n();
  const listName = (field: ListField, key: string) =>
    text(field.itemLabels?.plural) ?? text(field.label) ?? key;
  // A block row shows its block label, an array row "Item 2".
  const itemName = (field: ListField, item: Item, i: number) =>
    field.type === "blocks"
      ? (text(blockOf(field, item)?.label) ?? String(item.blockType))
      : t("items.numbered", {
          label: text(field.itemLabels?.singular) ?? t("items.item"),
          n: i + 1,
        });
  // The top list shows its own name. A nested one shows the item that holds it, like "Section › Children".
  const targetName = (target: MoveTarget) => {
    const list = listName(target.field, target.key);
    if (!target.owner) return list;
    const { item, field, index } = target.owner;
    return `${itemTitle(item, field) || itemName(field, item, index)} › ${list}`;
  };
  // A tree row without a title is numbered, like "Link 3".
  const treeItemName = (field: ListField, item: Item, i: number) =>
    field.type === "blocks"
      ? t("items.numbered", { label: itemName(field, item, i), n: i + 1 })
      : itemName(field, item, i);
  return { listName, itemName, treeItemName, targetName };
}
