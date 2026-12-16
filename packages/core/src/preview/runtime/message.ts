import { isObject } from "../../schema/condition.ts";
import type { PreviewMessage } from "../config/types.ts";

/** Validates the shared preview protocol at both window boundaries. */
export function isPreviewMessage(value: unknown): value is PreviewMessage {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  const identity = typeof m.collection === "string" && typeof m.id === "string";
  const locale = m.locale === undefined || typeof m.locale === "string";
  switch (m.type) {
    case "ready":
      return true;
    case "mode":
      return typeof m.edit === "boolean" && (m.exclude === undefined || isExcluded(m.exclude));
    case "url":
      return typeof m.href === "string";
    case "documents":
      return (
        Array.isArray(m.documents) &&
        m.documents.every((d) => d && typeof d.collection === "string" && typeof d.id === "string")
      );
    case "highlight":
      return (m.collection === null && m.id === null) || identity;
    case "edit":
      return identity && typeof m.path === "string";
    case "saved":
      return identity && locale;
    case "draft":
      return (
        identity &&
        locale &&
        isObject(m.data) &&
        (m.richtext === undefined || isDraftRichtext(m.richtext))
      );
    default:
      return false;
  }
}

const isDraftRichtext = (value: unknown) =>
  isObject(value) &&
  (value.output === "html" || value.output === "json") &&
  isObject(value.html) &&
  Object.values(value.html).every((html) => typeof html === "string");

// Two lists of names.
function isExcluded(value: unknown) {
  const names = (list: unknown) => Array.isArray(list) && list.every((n) => typeof n === "string");
  const e = value as Record<string, unknown> | null;
  return !!e && typeof e === "object" && names(e.collections) && names(e.globals);
}
