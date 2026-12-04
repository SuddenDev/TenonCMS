import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  LinkedContentError,
  ConflictError,
  ForbiddenError,
  type LinkedReference,
  type Reference,
  ValidationError,
} from "../errors.ts";
import type { Env } from "./middleware/types.ts";
import type { Core } from "../cms/runtime/types.ts";
import { reportError } from "../lifecycle/run-lifecycle.ts";

/**
 * Creates the error a handler throws for a missing document, global or route.
 * @returns An `HTTPException` with status 404.
 */
export const notFound = () => new HTTPException(404, { message: "Not Found" });

/** The status and JSON body of an error reply. */
export type ErrorReply = {
  status: ContentfulStatusCode;
  body: {
    message: string;
    code?: string;
    errors?: Record<string, string>;
    /** The links of a `LINKED_CONTENT` error, the referencing documents of a conflict. */
    references?: LinkedReference[] | Reference[];
  };
};

/**
 * The reply for a thrown error. Unexpected errors MAY hold internals, so only expected errors send their own message;
 * the rest are logged, handed to `afterError` and answer 500.
 * @returns 400 with `errors` for a `ValidationError`, 409 with `references` for a `ConflictError`, the status of a
 * `ForbiddenError` or an `HTTPException`, else 500.
 */
export async function errorReply(core: Core, err: unknown, request: Request): Promise<ErrorReply> {
  if (err instanceof ValidationError)
    return { status: 400, body: { message: err.message, errors: err.errors } };
  if (err instanceof LinkedContentError || err instanceof ConflictError)
    return {
      status: 409,
      body: { message: err.message, code: err.code, references: err.references },
    };
  if (err instanceof ForbiddenError || err instanceof HTTPException)
    return { status: err.status, body: { message: err.message } };

  console.error(err);
  await reportError(core, { error: err, source: "request", request });
  return { status: 500, body: { message: "Internal Server Error" } };
}

/** Answers a thrown error with {@link errorReply}. */
export const errorHandler =
  (core: Core): ErrorHandler<Env> =>
  async (err, c) => {
    const { status, body } = await errorReply(core, err, c.req.raw);
    return c.json(body, status);
  };
