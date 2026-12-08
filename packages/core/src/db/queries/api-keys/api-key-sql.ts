import { sql, type RawBuilder } from "kysely";
import { API_KEY_CONFIG } from "../../../api-keys/types.ts";

/**
 * The condition that a row of `apikey` is an API key and not a key of another configuration, like an agent token.
 * A row from before the column has no `configId` and counts as an API key.
 * @param column The `configId` column, for a query that names the table.
 */
export const isApiKey = (column: RawBuilder<unknown> = sql.ref("configId")) =>
  sql<boolean>`COALESCE(${column}, ${API_KEY_CONFIG}) = ${API_KEY_CONFIG}`;
