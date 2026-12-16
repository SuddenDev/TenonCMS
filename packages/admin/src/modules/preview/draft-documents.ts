import type { Fields, MediaRead } from "@/shared/api";
import { richtextReferences, storedRichtext } from "../../../../core/src/richtext/runtime/walk";
import type { LinkReference, LinkResolution } from "../../../../core/src/links/config/types";
import { withSuffix } from "../../../../core/src/links/runtime/url";
import type { RichtextDocument } from "../../../../core/src/richtext/config/types";
import { itemFields } from "../../../../core/src/schema/traversal/item-fields";

type Load = (collection: string, id: string) => Promise<unknown>;
type ResolveLink = (reference: LinkReference) => Promise<LinkResolution>;
type RenderRichtext = (document: RichtextDocument, path: string) => Promise<void>;

/**
 * Replaces the ids of image, file and relation fields in a draft with their documents, and adds `href` and `title` to
 * `link` values, so a page can show them as it shows a read. Rich text gets the URLs of its links and images, and goes
 * to `renderRichtext` with its dot path. A media id that does not load becomes `null`. A relation id that does not load stays an id.
 */
export async function resolveDraft(
  fields: Fields,
  data: Record<string, any>,
  load: Load,
  resolveLink: ResolveLink,
  renderRichtext: RenderRichtext,
  path = "",
): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = { ...data };

  for (const [k, f] of Object.entries(fields)) {
    const v = data[k];
    if (!v) continue;
    const at = path ? `${path}.${k}` : k;

    if (f.type === "group")
      out[k] = await resolveDraft(f.fields, v, load, resolveLink, renderRichtext, at);
    else if (f.type === "array" || f.type === "blocks")
      out[k] = await Promise.all(
        v.map((item: Record<string, any>, i: number) => {
          const inner = itemFields(f, item);
          return inner
            ? resolveDraft(inner, item, load, resolveLink, renderRichtext, `${at}.${i}`)
            : item;
        }),
      );
    else if (f.type === "image" || f.type === "file") {
      const one = (id: string) => load("media", id).catch(() => null);
      out[k] = await (Array.isArray(v) ? Promise.all(v.map(one)) : one(v));
    } else if (f.type === "relation") {
      const one = (id: string) => load(f.collection, id).catch(() => id);
      out[k] = await (Array.isArray(v) ? Promise.all(v.map(one)) : one(v));
    } else if (f.type === "link") out[k] = await resolvedLink(v, resolveLink);
    else if (f.type === "richtext") {
      const document = await resolvedRichtext(v, load, resolveLink);
      await renderRichtext(document, at);
      out[k] = document;
    }
  }

  return out;
}

async function resolvedLink(value: Record<string, any>, resolveLink: ResolveLink) {
  const out: Record<string, any> = value.reference
    ? { ...value, ...(await resolveLink(value.reference)) }
    : { ...value };
  if (out.href && out.suffix) out.href = withSuffix(out.href, out.suffix);
  return out;
}

/** A copy of `value` with the URLs of its links and images, as a read resolves them. */
async function resolvedRichtext(value: RichtextDocument, load: Load, resolveLink: ResolveLink) {
  const document = storedRichtext(value) as RichtextDocument;

  await Promise.all(
    richtextReferences(document).map(async ({ node, reference }) => {
      const attrs = node.attrs!;
      if (node.type === "image") {
        const media = (await load("media", reference.id).catch(() => null)) as Partial<MediaRead>;
        attrs.src = media?.src ?? media?.url ?? null;
        attrs.srcset = media?.srcset ?? null;
      } else attrs.href = (await resolvedLink(attrs, resolveLink)).href ?? null;
    }),
  );

  return document;
}
