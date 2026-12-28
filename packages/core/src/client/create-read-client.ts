import type { Schema } from "../schema/index.ts";
import { connect, type Request } from "./create-request.ts";
import { readQuery, type ReadQuery, whereQuery } from "./read-query.ts";
import type { Client, ClientOptions, RegisteredCms } from "./types/index.ts";

type FindQuery = ReadQuery & {
  where?: object;
  sort?: string | readonly string[];
  limit?: number;
  offset?: number;
};

/** The reads of published content in {@link Client}. */
export type ReadClient<C extends { schema: Schema } = RegisteredCms> = Pick<
  Client<C>,
  "find" | "findOne" | "findById" | "count" | "countNested" | "getGlobal" | "localization"
>;

/**
 * {@link createClient} with only the reads of content. It keeps the code of writes, uploads and auth out of the
 * browser, so a page that only reads loads less.
 */
export function createReadClient<C extends { schema: Schema } = RegisteredCms>(
  options: ClientOptions = {},
): ReadClient<C> {
  return readMethods(connect(options).request) as unknown as ReadClient<C>;
}

/** The read methods over one client's `request()`. They are untyped; the client's type covers them for the host. */
export function readMethods(request: Request) {
  const collection = (name: string) => `/collections/${encodeURIComponent(name)}`;
  // Kept per client, so a language switch asks once.
  let localization: Promise<unknown> | undefined;

  const reads = {
    find: (name: string, { where, sort, limit, offset, ...read }: FindQuery = {}) =>
      request("GET", collection(name), undefined, {
        ...whereQuery(where),
        sort: typeof sort === "string" ? sort : sort?.join(","),
        ...(limit && { limit }),
        offset,
        ...readQuery(read),
      }),

    findOne: async (name: string, options: FindQuery) =>
      (await reads.find(name, { ...options, limit: 1 }))[0],

    count: async (name: string, { where, locale, fallback }: FindQuery = {}) =>
      (
        await request("GET", `${collection(name)}/count`, undefined, {
          ...whereQuery(where),
          locale,
          fallback,
        })
      ).count,

    countNested: async (
      name: string,
      ids: readonly string[],
      { locale, fallback }: Pick<ReadQuery, "locale" | "fallback"> = {},
    ) => {
      if (!ids.length) return {};
      const query = { id: [...ids], locale, fallback };
      return (await request("GET", `${collection(name)}/nested-counts`, undefined, query)).counts;
    },

    findById: (name: string, id: string, options: ReadQuery = {}) =>
      request(
        "GET",
        `${collection(name)}/${encodeURIComponent(id)}`,
        undefined,
        readQuery(options),
      ),

    getGlobal: (name: string, options: ReadQuery = {}) =>
      request("GET", `/globals/${encodeURIComponent(name)}`, undefined, readQuery(options)),

    localization: () =>
      (localization ??= request("GET", "/localization").catch((error) => {
        localization = undefined;
        throw error;
      })),
  };

  return reads;
}
