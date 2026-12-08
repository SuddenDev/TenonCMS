import { Hono } from "hono";
import type { Env } from "../../http/middleware/types.ts";
import type { SchemaFor } from "../config/schema-json.ts";

/** Serves the schema as JSON on `GET /schema`, for the admin and API keys with `read` on `schema`. */
export function readEndpoint(schemaFor: SchemaFor) {
  return new Hono<Env>().get("/schema", async (c) =>
    c.json(
      await schemaFor({
        user: c.var.user ?? null,
        apiKey: c.var.apiKey,
        perspective: c.var.perspective,
      }),
    ),
  );
}
