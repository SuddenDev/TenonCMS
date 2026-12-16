import { databaseOf } from "../../cms/create-cms.ts";
import type { DatabaseOptions } from "../../db/create-db.ts";
import { withMediaCache } from "./media-cache.ts";
import type { DurableObjectStub } from "./object-client.ts";

/** Where Cloudflare creates the CMS object. Without it, the object is created near the first request it ever gets. */
export type ObjectPlacement = {
  /** Keeps the object and its data inside this jurisdiction. Each jurisdiction holds its own object. */
  jurisdiction?: "eu" | "us" | "fedramp" | "fedramp-high";
  /** The region to create the object in. Cloudflare reads it only when it creates the object, and may ignore it. */
  locationHint?:
    | "wnam"
    | "enam"
    | "sam"
    | "weur"
    | "eeur"
    | "apac"
    | "apac-ne"
    | "apac-se"
    | "oc"
    | "afr"
    | "me";
};

/** The `database` that `durableObject()` returns. */
export type ObjectDatabase = DatabaseOptions & { placement: ObjectPlacement };

/** The part of a Durable Object namespace that {@link cmsObjectStub} uses, e.g. `env.CMS`. */
export type DurableObjectNamespace = {
  jurisdiction(jurisdiction: NonNullable<ObjectPlacement["jurisdiction"]>): DurableObjectNamespace;
  getByName(
    name: string,
    options?: { locationHint?: ObjectPlacement["locationHint"] },
  ): DurableObjectStub;
};

/**
 * The stub of the CMS object. Every request to the CMS MUST go through it, so the Worker reads the object that the
 * config places. Public media files come from the cache of the data center, see {@link withMediaCache}.
 * @param namespace The binding of the object, `env.CMS`.
 * @param cms The instance that `defineCms()` returns. Its `durableObject()` options place the object.
 * @throws For an instance from `withSession()`, `withDrafts()` or `withDatabase()`.
 */
export function cmsObjectStub(namespace: DurableObjectNamespace, cms: object): DurableObjectStub {
  const { placement = {} }: Partial<ObjectDatabase> = databaseOf(cms);
  const { jurisdiction, locationHint } = placement;

  const placed = jurisdiction ? inJurisdiction(namespace, jurisdiction) : namespace;
  const stub = placed.getByName("cms", locationHint && { locationHint });
  return withMediaCache(stub, cms);
}

/**
 * The namespace inside `jurisdiction`. Local workerd has no jurisdictions and throws, so development uses the plain
 * namespace. Any other error MUST throw: the plain namespace holds another object, outside the jurisdiction.
 */
function inJurisdiction(
  namespace: DurableObjectNamespace,
  jurisdiction: NonNullable<ObjectPlacement["jurisdiction"]>,
): DurableObjectNamespace {
  try {
    return namespace.jurisdiction(jurisdiction);
  } catch (error) {
    if (error instanceof Error && error.message.includes("not implemented in workerd"))
      return namespace;
    throw error;
  }
}
