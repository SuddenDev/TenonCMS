import { describe, expect, expectTypeOf, it } from "vitest";
import { defineCms, definePlugin } from "../index.ts";
import { stringsPreset } from "../presets/index.ts";
import { ValidationError } from "../errors.ts";
import { base, origin, setup, testDatabase, testDb, withAdmin } from "./setup.ts";

const translations = {
  general: {
    label: "General",
    strings: { search: { en: "Search", de: "Suche" }, close: "Close" },
  },
  comments: {
    label: { en: "Comments", de: "Kommentare" },
    strings: { send: { label: "Send button", default: { en: "Send", de: "Senden" } } },
  },
} as const;

const make = (extra: { fallback?: boolean; database?: ReturnType<typeof testDatabase> } = {}) =>
  defineCms({
    localization: {
      locales: ["en", "de", "fr"],
      defaultLocale: "en",
      fallback: extra.fallback,
      translations,
    },
    database: extra.database ?? testDatabase(),
    secret: base.secret,
    auth: base.auth,
    media: false,
  });

const de = { locale: "de" } as const;
const fr = { locale: "fr" } as const;

describe("reading interface texts", () => {
  it.each([true, false])("picks the first text that exists, with fallback %s", async (fallback) => {
    const cms = make({ fallback });
    await cms.setGlobal("translations", {
      general: { search: "Find" },
      comments: { send: "Submit" },
    });
    await cms.setGlobal("translations", { general: { search: "Finden" } }, de);

    for (const options of [{}, { fallback: true }, { fallback: false }]) {
      const inGerman = await cms.getGlobal("translations", { ...de, ...options });
      // 1. the saved text of the language
      expect(inGerman.general.search).toBe("Finden");
      // 2. the code default of the language
      expect(inGerman.comments.send).toBe("Senden");
      const inFrench = await cms.getGlobal("translations", { ...fr, ...options });
      // 3. the saved text of the default language
      expect(inFrench.general.search).toBe("Find");
      // 4. the code default of the default language
      expect(inFrench.general.close).toBe("Close");
    }
  });

  it("returns every text of a global that was never saved", async () => {
    const cms = make();
    expect(await cms.getGlobal("translations", fr)).toMatchObject({
      general: { search: "Search", close: "Close" },
      comments: { send: "Send" },
    });
    expect(await cms.getGlobal("translations", de)).toMatchObject({
      general: { search: "Suche", close: "Close" },
      comments: { send: "Senden" },
    });
  });

  it("returns only the selected texts", async () => {
    const cms = make();
    const t = await cms.getGlobal("translations", { ...fr, select: { comments: { send: true } } });
    expect(t).toEqual({ comments: { send: "Send" } });
  });

  it("reads the drafts of the default language in a draft read", async () => {
    const cms = make();
    await cms.setGlobal("translations", { general: { search: "Find" } });
    await cms.setGlobal("translations", { general: { search: "Look up" } }, { draft: true });

    expect((await cms.withDrafts().getGlobal("translations", fr)).general.search).toBe("Look up");
    expect((await cms.getGlobal("translations", fr)).general.search).toBe("Find");
  });

  it("fills the draft a draft save returns from the drafts of the default language", async () => {
    const cms = make();
    await cms.setGlobal("translations", { general: { search: "Look up" } }, { draft: true });
    const saved = await cms.setGlobal(
      "translations",
      { comments: { send: "Envoyer" } },
      {
        ...fr,
        draft: true,
      },
    );
    expect(saved).toMatchObject({ general: { search: "Look up" }, comments: { send: "Envoyer" } });
  });

  it("stores no code default and no empty text, so a changed code default arrives", async () => {
    const { database } = testDb();
    await make({ database }).setGlobal("translations", { comments: { send: "Senden" } }, de);
    await make({ database }).setGlobal("translations", { general: { close: "" } }, de);

    const changed = defineCms({
      localization: {
        locales: ["en", "de", "fr"],
        defaultLocale: "en",
        translations: {
          ...translations,
          general: { strings: { search: "Search", close: "Close it" } },
          comments: { strings: { send: { en: "Send", de: "Absenden" } } },
        },
      },
      database,
      secret: base.secret,
      media: false,
    });
    expect(await changed.getGlobal("translations", de)).toMatchObject({
      general: { close: "Close it" },
      comments: { send: "Absenden" },
    });
    expect((await changed.getGlobal("translations", fr)).general.close).toBe("Close it");
  });

  it("shows an edited text of the default language where a language has none", async () => {
    const cms = make();
    await cms.setGlobal("translations", { general: { close: "Close window" } });
    expect((await cms.getGlobal("translations", de)).general.close).toBe("Close window");
    expect((await cms.getGlobal("translations", de)).general.search).toBe("Suche");
  });

  it("reads over HTTP without a session", async () => {
    const { client } = setup(make());
    expect((await client.getGlobal("translations", de)).comments.send).toBe("Senden");
  });

  it("types each text as a string, by group and key", async () => {
    const cms = make();
    const t = await cms.getGlobal("translations", de);
    expectTypeOf(t.comments.send).toEqualTypeOf<string>();
    expectTypeOf(t.general.close).toEqualTypeOf<string>();
    // @ts-expect-error an unknown group
    expect(t.footer).toBeUndefined();
    // @ts-expect-error an unknown key
    expect(t.comments.reply).toBeUndefined();
    // @ts-expect-error "es" is not in locales
    await expect(cms.getGlobal("translations", { locale: "es" })).rejects.toThrow();
  });

  it("rejects a language in a code default that is not in locales, also in the types", () => {
    expect(() =>
      defineCms({
        localization: {
          locales: ["en", "de"],
          defaultLocale: "en",
          // @ts-expect-error "es" is not in locales
          translations: { general: { strings: { search: { en: "Search", es: "Buscar" } } } },
        },
        database: testDatabase(),
        secret: base.secret,
      }),
    ).toThrow(/general\.search.*"es"/);
  });

  it("keeps the type of a site's own global named translations without texts", async () => {
    const cms = defineCms({
      globals: { translations: { fields: { note: { type: "text" as const } } } },
      database: testDatabase(),
      secret: base.secret,
      media: false,
    });
    const own = await cms.getGlobal("translations");
    expectTypeOf(own.note).toEqualTypeOf<string | null | undefined>();
    expect(cms.schema.globals!.translations.fields).toHaveProperty("note");
  });
});

describe("the texts stay out of the localization config", () => {
  it("leaves them out of cms.localization", () => {
    const cms = make();
    expect(cms.localization).not.toHaveProperty("translations");
    expectTypeOf(cms.localization!).not.toHaveProperty("translations");
  });

  it("leaves them out of GET /localization", async () => {
    const { fetch } = setup(make());
    const body = await (await fetch(`${origin}/_tenon/localization`)).json();
    expect(body).toMatchObject({ locales: ["en", "de", "fr"], defaultLocale: "en" });
    expect(body).not.toHaveProperty("translations");
  });
});

describe("/schema", () => {
  it("tells the built-in global from a site's own", async () => {
    const own = await withAdmin(
      defineCms({
        localization: { locales: ["en", "de"], defaultLocale: "en" },
        globals: { translations: { fields: { note: { type: "text" } } } },
        database: testDatabase(),
        secret: base.secret,
        auth: base.auth,
        media: false,
      }),
    );
    expect((await own.client.getSchema()).localization).not.toHaveProperty("translations");
    const builtIn = await withAdmin(make());
    expect((await builtIn.client.getSchema()).localization).toMatchObject({ translations: true });
  });
});

describe("startup checks", () => {
  const define =
    (texts: object, extra: object = {}) =>
    () =>
      defineCms({
        localization: { locales: ["en", "de"], defaultLocale: "en", translations: texts },
        database: testDatabase(),
        secret: base.secret,
        media: false,
        ...extra,
      } as never);

  it("throws for a code default without a text in the default language", () => {
    expect(define({ general: { strings: { search: { de: "Suche" } } } })).toThrow(
      /general\.search.*"en"/,
    );
  });

  it("throws for a reserved group name", () => {
    expect(define({ locale: { strings: { a: "A" } } })).toThrow(/reserved field name/);
  });

  it("throws for a global named translations of the host, a plugin or a preset", () => {
    const own = { fields: { note: { type: "text" as const } } };
    const texts = { general: { strings: { a: "A" } } };
    const plugin = definePlugin({ name: "p", globals: { translations: own } });
    for (const extra of [
      { globals: { translations: own } },
      { plugins: [plugin] },
      { presets: [stringsPreset({ a: "A" }, { name: "translations" })] },
    ])
      expect(define(texts, extra)).toThrow(/global "translations"/);
  });

  it("hides the global from the menu and the visual editor", () => {
    const g = make().schema.globals!.translations as Record<string, any>;
    expect(g).toMatchObject({ localized: true, nav: { display: "none" }, visualEditing: false });
    expect(Object.keys(g.fields)).toEqual(["general", "comments"]);
    expect(Object.keys(g.fields.general.fields)).toEqual(["search", "close"]);
  });
});

describe("publishing every language", () => {
  const menu = (database = testDatabase()) =>
    defineCms({
      localization: { locales: ["en", "de", "fr"], defaultLocale: "en", translations },
      globals: {
        menu: {
          localized: true,
          fields: {
            title: { type: "text", required: true },
            note: { type: "text", localized: false },
          },
        },
      },
      database,
      secret: base.secret,
      media: false,
    });

  it("publishes each language that has a draft", async () => {
    const cms = make();
    await cms.setGlobal("translations", { general: { search: "Finden" } }, { ...de, draft: true });
    await cms.setGlobal(
      "translations",
      { general: { search: "Chercher" } },
      { ...fr, draft: true },
    );

    await cms.publishGlobal("translations", { all: true });

    expect((await cms.getGlobal("translations", de)).general.search).toBe("Finden");
    expect((await cms.getGlobal("translations", fr)).general.search).toBe("Chercher");
    expect((await cms.withDrafts().getGlobal("translations", fr)).hasDraft).toBe(false);
  });

  it("publishes none when one language fails", async () => {
    const cms = menu();
    await cms.setGlobal("menu", { title: "Menu" });
    await cms.setGlobal("menu", { title: "Menü" }, { ...de, draft: true });
    await cms.setGlobal("menu", { title: "" }, { ...fr, draft: true });

    await expect(cms.publishGlobal("menu", { all: true })).rejects.toThrow();

    expect((await cms.getGlobal("menu", { ...de, fallback: false })).title).toBeUndefined();
    expect((await cms.withDrafts().getGlobal("menu", de)).hasDraft).toBe(true);
  });

  it("publishes a shared draft that no language holds", async () => {
    const cms = menu();
    await cms.setGlobal("menu", { title: "Menu" });
    await cms.setGlobal("menu", { note: "Shared" }, { draft: true });
    await cms.discardGlobal("menu", { locale: "en" });
    expect(await cms.withDrafts().getGlobal("menu")).toMatchObject({ sharedDraft: true });

    await cms.publishGlobal("menu", { all: true });

    expect(await cms.getGlobal("menu")).toMatchObject({ note: "Shared", title: "Menu" });
    expect(await cms.withDrafts().getGlobal("menu")).toMatchObject({ sharedDraft: false });
  });

  it("reports an unexpected error to the afterError hooks once", async () => {
    const errors: string[] = [];
    const cms = defineCms({
      localization: { locales: ["en", "de"], defaultLocale: "en" },
      globals: {
        menu: {
          localized: true,
          fields: { title: { type: "text" } },
          hooks: {
            afterError: [({ error }: any) => void errors.push(error.message)],
            beforeChange: {
              fail: ({ data, draft }: any) => {
                if (!draft && data.title === "Menü") throw new Error("boom");
                return data;
              },
            },
          },
        },
      },
      database: testDatabase(),
      secret: base.secret,
      media: false,
    } as never) as any;
    await cms.setGlobal("menu", { title: "Menü" }, { ...de, draft: true });

    await expect(cms.publishGlobal("menu", { all: true })).rejects.toThrow("boom");
    expect(errors).toEqual(["boom"]);
  });

  it("rejects all together with locale or updatedAt", async () => {
    const cms = make();
    for (const options of [{ locale: "de" }, { updatedAt: new Date().toISOString() }])
      await expect(
        cms.publishGlobal("translations", { all: true, ...options } as never),
      ).rejects.toBeInstanceOf(ValidationError);
  });

  it("publishes every language over HTTP", async () => {
    const { client, cms } = await withAdmin(make());
    await client.setGlobalDraft("translations", { comments: { send: "Abschicken" } }, de);
    await client.setGlobalDraft("translations", { comments: { send: "Expédier" } }, fr);
    await client.publishGlobal("translations", { all: true });
    expect((await cms.getGlobal("translations", de)).comments.send).toBe("Abschicken");
    expect((await cms.getGlobal("translations", fr)).comments.send).toBe("Expédier");
  });
});

describe("GET /translations", () => {
  it("needs a session", async () => {
    const { fetch } = setup(make());
    expect((await fetch(`${origin}/_tenon/translations`)).status).toBe(401);
  });

  it("answers 404 without texts in the config", async () => {
    const { fetch } = await withAdmin(
      defineCms({
        localization: { locales: ["en", "de"], defaultLocale: "en" },
        database: testDatabase(),
        secret: base.secret,
        auth: base.auth,
        media: false,
      }),
    );
    expect((await fetch(`${origin}/_tenon/translations`)).status).toBe(404);
  });

  it("returns the code defaults and what each language stores", async () => {
    const { client, cms } = await withAdmin(make());
    await cms.setGlobal("translations", { general: { close: "Close" } }, de);
    await cms.setGlobal(
      "translations",
      { comments: { send: "Abschicken" } },
      { ...de, draft: true },
    );

    await client.preview.enter("drafts");
    const stored = await client.getStoredTranslations();

    expect(stored.defaults).toEqual({
      general: { search: { en: "Search", de: "Suche" }, close: { en: "Close" } },
      comments: { send: { en: "Send", de: "Senden" } },
    });
    expect(stored.locales.de).toEqual({
      data: { general: { search: null, close: "Close" }, comments: { send: "Abschicken" } },
      updatedAt: expect.any(String),
      hasDraft: true,
    });
    expect(stored.locales.fr).toEqual({
      data: { general: { search: null, close: null }, comments: { send: null } },
      updatedAt: null,
      hasDraft: false,
    });
  });

  it("shows only published texts in the published perspective", async () => {
    const cms = make();
    await cms.setGlobal("translations", { general: { close: "Schließen" } }, de);
    await cms.setGlobal("translations", { general: { close: "Zu" } }, { ...de, draft: true });
    expect((await cms.getStoredTranslations()).locales.de.data.general.close).toBe("Schließen");
    expect((await cms.withDrafts().getStoredTranslations()).locales.de.data.general.close).toBe(
      "Zu",
    );
  });
});
