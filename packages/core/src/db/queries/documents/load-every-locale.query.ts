import { DOCUMENT_LOCALES, type Loc, inIds, localeOn, rawRowColumns } from "../document-sql.ts";
import { toDoc } from "../../map-document.ts";
import type { Db, Row } from "../../types.ts";
import { sql } from "kysely";

/**
 * The published documents of `ids` in every locale of `loc`, without fallback, in no fixed order. A document appears
 * once per locale it is published in, and its `locale` names which.
 */
export async function loadEveryLocale(db: Db, collection: string, ids: string[], loc: Loc) {
  const { rows } = await sql<Row & { locale: string }>`
    SELECT ${rawRowColumns(db, "published", "d.", loc)}, lr.locale AS locale
    FROM cms_documents d
      JOIN cms_document_locales lr ON lr.document_id = d.id AND lr.published_at IS NOT NULL
      LEFT JOIN cms_document_locales ld ON ${localeOn("published", "ld", loc.defaultLocale, DOCUMENT_LOCALES, "d.id")}
    WHERE d.collection = ${collection} AND ${inIds(db, ids, sql`d.id`)}
      AND ${inIds(db, loc.locales, sql`lr.locale`)}`.execute(db);

  return rows.map((row) => toDoc(row, { ...loc, locale: row.locale, fallback: false }));
}
