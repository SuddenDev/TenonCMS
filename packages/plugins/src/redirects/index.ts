import { clientRef } from "tenoncms/admin";
import { defineCollection, definePlugin, type LocalApi, ValidationError } from "tenoncms";

export type RedirectsOptions = {
  /** Collections whose documents get a redirect from their old path when it changes. Default `['pages']`. */
  collections?: string[];
  /** Name of the path field in those collections. Default `'path'`. */
  field?: string;
  /** Locales offered in the `locale` field of a redirect, shown as a dropdown. Default: a free text field. */
  locales?: string[];
};

/** A redirect as {@link resolveRedirect} returns it. */
export type Redirect = { to: string; status: 301 | 302 };

/**
 * Redirects from old paths to new ones, edited in the admin and created on their own when a page moves.
 *
 * Adds the `redirects` collection (`from`, `to`, `permanent`), a hook that keeps redirects in step with
 * path changes, `GET /_tenon/redirects/lookup?path=` for everyone and `POST /_tenon/redirects/import`
 * for admins. Resolve them in your own middleware with {@link resolveRedirect}.
 * @example
 * defineCms({ plugins: [RedirectsPlugin()] })
 */
export function RedirectsPlugin({
  collections = ["pages"],
  field = "path",
  locales,
}: RedirectsOptions = {}) {
  return definePlugin({
    name: "redirects",
    admin: {
      pages: {
        "redirects-tools": {
          title: {
            en: "Redirect Tools",
            de: "Weiterleitungs-Tools",
            "fr-CA": "Outils de redirection",
          },
          nav: { icon: "arrow-right-left", order: 11 },
          mount: clientRef("tenoncms/plugins/redirects/admin#mountTools"),
        },
      },
    },
    collections: {
      redirects: defineCollection({
        label: { en: "Redirects", de: "Weiterleitungen", "fr-CA": "Redirections" },
        titleField: "from",
        fields: {
          from: {
            type: "text",
            required: true,
            pattern: "/\\S*",
            description: {
              en: "Old path, e.g. /old-page",
              de: "Alter Pfad, z. B. /old-page",
              "fr-CA": "Ancien chemin, par exemple /old-page",
            },
          },
          to: {
            type: "text",
            required: true,
            pattern: "(/|https?://)\\S*",
            description: {
              en: "New path, e.g. /new-page, or an http(s) URL",
              de: "Neuer Pfad, z. B. /new-page, oder eine http(s)-URL",
              "fr-CA": "Nouveau chemin, par exemple /new-page, ou une URL http(s)",
            },
          },
          permanent: {
            type: "boolean",
            default: true,
            description: {
              en: "301 instead of 302",
              de: "301 statt 302",
              "fr-CA": "301 au lieu de 302",
            },
          },
          locale: {
            ...(locales
              ? ({ type: "select", options: locales } as const)
              : ({ type: "text" } as const)),
            description: {
              en: "Locale the redirect applies to. Empty: every locale",
              de: "Sprache, für die die Weiterleitung gilt. Leer: alle Sprachen",
              "fr-CA": "Langue à laquelle la redirection s'applique. Vide : toutes les langues",
            },
          },
        },
        hooks: {
          // `from` is unique per locale: the same old path MAY redirect differently in each locale.
          beforeChange: [
            async ({ data, id, cms }) => {
              const locale = data.locale || null;
              const taken = await cms.findOne("redirects", { where: { from: data.from, locale } });
              if (taken && taken.id !== id) throw new ValidationError({ from: "Already used" });
              return { ...data, locale };
            },
          ],
        },
      }),
    },
    hooks: {
      afterChange: [
        async ({ collection, doc, previousDoc, cms, locale }) => {
          if (!collection || !collections.includes(collection)) return;
          const from = previousDoc?.[field];
          const to = doc[field];
          if (typeof from !== "string" || typeof to !== "string" || from === to) return;
          // Only localized documents carry `locales`. The hook's locale is the default one for the rest.
          const scope = Array.isArray(doc.locales) && locale ? locale : null;
          // Redirects that pointed at the old path follow it, so a chain stays one hop.
          for (const r of await cms.find("redirects", { where: { to: from, locale: scope } })) {
            if (r.from === to) await cms.delete("redirects", r.id);
            else await cms.update("redirects", r.id, { to });
          }
          const existing = await cms.findOne("redirects", { where: { from, locale: scope } });
          if (existing) await cms.update("redirects", existing.id, { to });
          else await cms.create("redirects", { from, to, permanent: true, locale: scope });
        },
      ],
    },
    routes: (api) =>
      // Creates one redirect per row. Rows are validated like documents; the first invalid one stops the import
      // and the rows before it stay.
      api.post("/import", async (c) => {
        const rows: unknown = await c.req.json().catch(() => undefined);
        if (!Array.isArray(rows)) return c.json({ message: "Expected an array of redirects" }, 400);
        for (const row of rows) await c.var.cms.create("redirects", row);
        return c.json({ count: rows.length }, 201);
      }),
    publicRoutes: (api) =>
      api.get("/lookup", async (c) => {
        const path = c.req.query("path");
        if (!path) return c.json({ message: "Missing path" }, 400);
        const redirect = await resolveRedirect(c.var.cms, path, c.req.query("locale"));
        return redirect ? c.json(redirect) : c.notFound();
      }),
  });
}

/**
 * Where `path` redirects to, or `undefined`. For the host's middleware:
 * @example
 * const redirect = await resolveRedirect(cms, url.pathname)
 * if (redirect) return Response.redirect(new URL(redirect.to, url), redirect.status)
 */
export async function resolveRedirect(
  cms: Pick<LocalApi, "findOne">,
  path: string,
  locale?: string,
): Promise<Redirect | undefined> {
  const doc =
    (locale && (await cms.findOne("redirects", { where: { from: path, locale } }))) ||
    (await cms.findOne("redirects", { where: { from: path, locale: null } }));
  return doc && { to: String(doc.to), status: doc.permanent === false ? 302 : 301 };
}
