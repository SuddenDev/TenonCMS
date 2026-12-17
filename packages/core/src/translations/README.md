# translations

The interface texts of a site, such as "Read more" or "Send": `localization.translations` in the config. Developers add texts and groups in code. Editors change the wording and translate on the admin's Translations page. The [strings preset](../presets/README.md) is a separate global and stays as it is.

`defineCms()` turns the config into a built-in localized global named `translations`: one `group` field per group, one `text` field per text, in the order of the config. It is a normal global, so reads, writes, drafts, versions, backups, HTTP and the client work without code of their own. `cms.localization` reaches browsers, so `create-cms.ts` takes `translations` out of it, and the `Localization` type has no such key.

## Follow a read

`cms.getGlobal("translations", { locale: "de" })` runs the normal global read ([globals](../globals/README.md)), with two differences:

1. `locOf()` (`content/reads/loc-of.ts`) turns `fallback` off for this global. `mergeLocale()` falls back per top-level key, so a group of the default locale would win over the code defaults of the read's locale.
2. The `afterRead` hook `fillTexts()` (`reads/fill-texts.ts`) gives each text the first that exists: the saved text of the locale, its code default, the saved text of the default locale, the code default of the default locale. The last two come from one nested `getGlobal()` of the default locale, in the perspective of the call, or in the drafts one for the result of a draft write. The hook makes it only when a text is still missing, so never for the default locale. A global that was never saved gets every text too.

So a read always returns a string, and `TranslationsGlobal` in `types.ts` types it so: its `filled: true` exists in types only and makes `GlobalFieldsRead` (`schema/inference/read.ts`) drop the `Partial` of a global read. Hooks run before `select`, so the hook fills every text and `select` keeps what the caller asked for.

A `beforeChange` hook on each text stores `null` for a text equal to the code default of its locale, and for an empty text. A later change of the default in code then reaches every locale that did not change the text, and clearing a field resets it.

## Follow a stored read

The admin needs to tell a missing text from one that equals the default locale's, which a normal read hides. `GET /translations` flows through:

`endpoints/translations.endpoint.ts` → `operations/local/get-stored.local.ts` → `operations/get-stored.operation.ts` → `loadGlobal()`

The route runs behind `session`, so API keys get 403. It answers 404 without texts in the config. The operation checks the read rule of the global, then loads each locale with `fallback` off, in the perspective of the scope: the draft where there is one, or only published data in the Published view. It returns the code defaults and, per locale, the saved texts (`null` for none), `updatedAt` and `hasDraft`. A text is missing when it has no saved text and no code default in its locale.

## Startup

`resolveTranslations()` (`config/translations-global.ts`) throws for a code default without a text in the default locale, or with a locale that is not in `locales`. `addTranslationsGlobal()` throws when the host, a plugin or a preset has a global named `translations`. A reserved group name, like `locale`, fails in `checkSchema()`. With texts, the structure switches of older versions move from `translations` to `tenon:structure` even with `settings: false` or `contentStructure: false` (`cms/config/site-settings.ts`), so they never read as texts.

## Files

| Path                                   | What it does                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `types.ts`                             | The option types, `StoredTranslations`, and the instance type of the global. No runtime imports.  |
| `config/translations-global.ts`        | `resolveTranslations()` checks and fills the config. `addTranslationsGlobal()` builds the global. |
| `reads/fill-texts.ts`                  | `fillTexts()`, the `afterRead` hook with the read order.                                          |
| `operations/get-stored.operation.ts`   | `getStoredTranslations()`: the code defaults and the stored texts of every locale.                |
| `operations/local/get-stored.local.ts` | `cms.getStoredTranslations()`. Throws without texts in the config.                                |
| `endpoints/translations.endpoint.ts`   | `GET /translations`, behind `session`.                                                            |

Publishing every locale at once is `publishGlobal(name, { all: true })` in [globals](../globals/README.md), because it works for every localized global.

## Known limit

A global write replaces each group it receives. A script that reads a locale, changes one text and writes the group back also stores the texts that filled the gaps, which then count as translated. Send only the texts to save, with the group's other saved texts from `GET /translations`.
