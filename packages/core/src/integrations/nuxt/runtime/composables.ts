import {
  type AsyncData,
  createError,
  navigateTo,
  type NuxtError,
  onNuxtReady,
  useAsyncData,
  useNuxtApp,
  useHead,
  useRequestEvent,
  useRequestFetch,
  useRoute,
  useState,
} from "#app";
import type cms from "#tenon/config";
import {
  type Checked,
  CmsError,
  type Collections as HttpCollections,
  type CountOptions,
  createReadClient,
  type DocumentOf,
  type FindOptions,
  type GlobalOf,
  type Globals as HttpGlobals,
  localeFromPath,
  localizePath,
  type Locale,
  type Localization,
  type ReadClient,
  type ReadOptions,
  type SeoTemplates,
  seoHead,
  seoMeta,
  switchTarget,
} from "tenoncms/client";
import { getDrafts, isLivePreview, merge, setReadDocuments, subscribe } from "tenoncms/preview";
import {
  computed,
  type MaybeRefOrGetter,
  onScopeDispose,
  type Ref,
  shallowRef,
  toRaw,
  toValue,
  watchEffect,
} from "vue";

// The client's types, so the options check the same way.
type Collections = HttpCollections<typeof cms>;
type Globals = HttpGlobals<typeof cms>;
type Fields<K extends keyof Collections> = Collections[K]["fields"];
type Depth = (typeof cms)["populate"]["depth"];

type L = Locale<typeof cms>;

type Client = ReadClient<typeof cms>;
// Untyped by locale, so the helpers work for every instance; `null` without `localization`.
type Config = Localization<string> | null;
type Alternates = Record<string, string> | null;

// One client per Nuxt app. During SSR the app lives for one request: the client reads in-process through it, and shares
// equal reads, because `useAsyncData` runs a read again for every component that calls it.
const clients = new WeakMap<object, Client>();
function useClient(): Client {
  const nuxtApp = useNuxtApp();
  const event = useRequestEvent();
  let client = clients.get(nuxtApp);
  if (!client) {
    client = createReadClient<typeof cms>({
      fetch: event && requestFetch(event),
      shareReads: !!event,
    });
    clients.set(nuxtApp, client);
  }
  return client;
}

/** A `fetch` that calls the server of the render in-process, with the headers of its request. */
function requestFetch(event: object): typeof fetch {
  // The event has a `fetch` on Nitro 2 only. Nuxt 4.6 and later give the one of `useRequestFetch()`.
  const { fetch: eventFetch } = event as { fetch?: typeof fetch };
  const send = eventFetch ?? (useRequestFetch() as unknown as { native: typeof fetch }).native;
  return (input, init) => send(String(input), init);
}

/**
 * `site.url` of the config, in the payload. During SSR it comes from the request's `event.context`, which the server
 * middleware `server/site.ts` sets; the browser reads the payload.
 */
const useSiteUrl = () =>
  useState<string | null>(
    "tenon:site",
    () => (useRequestEvent()?.context.tenonSiteUrl as string | undefined) ?? null,
  );

/** The localization config in the payload. The plugin loads it before the first page renders. */
const useLocalization = () => useState<Config>("tenon:localization");

/**
 * Puts the localization config into the payload. During SSR it comes from the request's `event.context`, which the
 * server middleware `server/site.ts` sets. Without SSR, the browser fetches it once.
 */
export async function loadLocalization() {
  const config = useLocalization();
  if (config.value !== undefined) return;

  const fromServer = useRequestEvent()?.context.tenonLocalization as Config | undefined;
  // A copy, because every request shares the config object and the page's state is writable.
  config.value =
    fromServer === undefined
      ? ((await useClient().localization()) as Config)
      : structuredClone(fromServer);
}

// Merges the admin's unsaved changes into `data` while the page runs in the live preview, and lists the documents
// in "On this page" while the read lives. `find` gets each document merged. The awaited result gets the same `data`, because Nuxt resolves it to an object of its own. Nuxt also sets
// `then`, `catch` and `finally` as own properties, bound to its promise. They MUST NOT replace the merged promise's.
function live<R extends Promise<{ data: Ref<unknown> }> & { data: Ref<unknown> }>(
  collection: string,
  result: R,
): R {
  const drafts = shallowRef(getDrafts());
  const source = result.data;
  // Servers render once and never dispose the scope, so only browsers subscribe.
  if (globalThis.window) {
    onScopeDispose(subscribe((d) => (drafts.value = d)));
    const owner = {};
    watchEffect(() => setReadDocuments(owner, documentRefs(collection, source.value)));
    onScopeDispose(() => setReadDocuments(owner, []));
  }
  const data = computed({
    get: () => {
      const value = source.value;
      return Array.isArray(value)
        ? value.map((doc) => merge(collection, doc, drafts.value))
        : merge(collection, value, drafts.value);
    },
    set: (value) => (source.value = value),
  });
  const { then, catch: _catch, finally: _finally, ...fields } = result;
  return Object.assign(
    Promise.resolve(result).then((r) => ({ ...r, data })),
    { ...fields, data },
  ) as unknown as R;
}

// A global has no `id`, so its key ends empty, as in the preview's drafts.
const documentRefs = (collection: string, value: unknown) =>
  (Array.isArray(value) ? value : [value])
    .filter((doc): doc is { id?: unknown } => !!doc && typeof doc === "object")
    .map((doc) => ({ collection, id: String(doc.id ?? "") }));

// Reads once per key into Nuxt's payload, with the preview drafts merged in.
function load<T>(name: string, key: () => string, read: () => Promise<T>) {
  return live(name, readOnce(key, read));
}

// Nuxt hides the status of any error but its own behind a 500, so a refused read becomes one.
function readOnce<T>(key: () => string, read: () => Promise<T>) {
  return useAsyncData(
    () => `tenon:${key()}`,
    () =>
      read().catch((error: unknown) => {
        if (!(error instanceof CmsError) || error.status < 400) throw error;
        throw createError({ status: error.status, message: error.message });
      }),
  );
}

/** What a read of {@link useTenon} returns: the result of `useAsyncData`. */
type Reading<T> = AsyncData<T | undefined, NuxtError | undefined>;

/**
 * The read methods of {@link useTenon}. It MUST stay an interface that the function names as its return type.
 * TypeScript writes an inferred type out in full into declarations, with the schema in every method, and
 * `nuxt typecheck` runs out of memory.
 */
export interface TenonReads {
  find<K extends keyof Collections & string, const O extends FindOptions<typeof cms, K> = {}>(
    collection: K,
    options?: MaybeRefOrGetter<O> & MaybeRefOrGetter<Checked<O, Collections, Fields<K>, Depth>>,
  ): Reading<DocumentOf<K, O, typeof cms>[]>;

  findOne<K extends keyof Collections & string, const O extends FindOptions<typeof cms, K>>(
    collection: K,
    options: MaybeRefOrGetter<O> & MaybeRefOrGetter<Checked<O, Collections, Fields<K>, Depth>>,
  ): Reading<DocumentOf<K, O, typeof cms> | null>;

  /** The number of documents that match `where`. A count holds no document, so the live preview does not change it. */
  count<K extends keyof Collections & string>(
    collection: K,
    options?: MaybeRefOrGetter<CountOptions<Fields<K>, L>>,
  ): Reading<number>;

  findById<
    K extends keyof Collections & string,
    const O extends ReadOptions<Collections, Fields<K>, true, L> = {},
  >(
    collection: K,
    id: MaybeRefOrGetter<string>,
    options?: MaybeRefOrGetter<O> &
      MaybeRefOrGetter<Checked<O, Collections, Fields<K>, Depth, true, L>>,
  ): Reading<DocumentOf<K, O, typeof cms>>;

  getGlobal<
    K extends keyof Globals & string,
    const O extends ReadOptions<Collections, Globals[K]["fields"], false, L> = {},
  >(
    name: K,
    options?: MaybeRefOrGetter<O> &
      MaybeRefOrGetter<Checked<O, Collections, Globals[K]["fields"], Depth, false, L>>,
  ): Reading<GlobalOf<K, O, typeof cms>>;
}

/**
 * The client's read methods for pages, each wrapped in `useAsyncData`. During SSR the request stays in-process;
 * on client-side navigation it hits the public read API. In the admin's live preview, `data` shows unsaved changes.
 * @example
 * const { data: post } = await useTenon().findOne('posts', { where: { slug } })
 */
export function useTenon(): TenonReads {
  const client = useClient();
  const route = useRoute();
  const config = useLocalization();

  // The route's locale unless the options set one. The key holds it, so `/about` and `/de/about` read apart.
  function withLocale<O extends object>(options: O): O {
    if ("locale" in options || !config.value) return options;
    return { ...options, locale: localeFromPath(route.path, config.value).locale };
  }
  const keyOf = (key: string, options: object) => `${key}:${JSON.stringify(withLocale(options))}`;

  type Options = MaybeRefOrGetter<object>;
  // Untyped, because TypeScript cannot match the client's generic checks to these. `TenonReads` types it for the host.
  const untyped = client as unknown as Record<
    keyof TenonReads,
    (name: string, ...args: unknown[]) => Promise<unknown>
  >;

  const reads = {
    find: (collection: string, options: Options = {}) =>
      load(
        collection,
        () => keyOf(collection, toValue(options)),
        () => untyped.find(collection, withLocale(toValue(options))),
      ),

    findOne: (collection: string, options: Options) =>
      load(
        collection,
        () => keyOf(`${collection}:one`, toValue(options)),
        async () => (await untyped.findOne(collection, withLocale(toValue(options)))) ?? null,
      ),

    count: (collection: string, options: Options = {}) =>
      readOnce(
        () => keyOf(`${collection}:count`, toValue(options)),
        () => untyped.count(collection, withLocale(toValue(options))),
      ),

    findById: (collection: string, id: MaybeRefOrGetter<string>, options: Options = {}) =>
      load(
        collection,
        () => keyOf(`${collection}:${toValue(id)}`, toValue(options)),
        () => untyped.findById(collection, toValue(id), withLocale(toValue(options))),
      ),

    getGlobal: (name: string, options: Options = {}) =>
      load(
        name,
        () => keyOf(`global:${name}`, toValue(options)),
        () => untyped.getGlobal(name, withLocale(toValue(options))),
      ),
  };
  return reads as unknown as TenonReads;
}

/**
 * The localization config and the route's locale. Without `localization` in `defineCms()`, `locales` is empty,
 * `locale` and `defaultLocale` are `undefined`, and `localePath()` returns the path.
 * @example
 * const { locale, switchLocale } = useLocale()
 */
export function useLocale() {
  const route = useRoute();
  const data = useLocalization();
  const alternates = useState<Alternates>("tenon:alternates", () => null);

  const config = computed(() => data.value ?? null);
  const current = computed(() => config.value && localeFromPath(route.path, config.value));
  const locale = computed(() => current.value?.locale as L | undefined);
  const path = computed(() => current.value?.path ?? route.path);
  const switchLocalePath = (locale: L) =>
    config.value ? switchTarget(config.value, path.value, locale, alternates.value) : route.path;

  return {
    locales: computed(() => config.value?.locales ?? []),
    defaultLocale: computed(() => config.value?.defaultLocale),
    /** The locale of the route, from its prefix. */
    locale,
    /** The route's path without the locale prefix. */
    path,
    /** Prefixes `path` with `locale` (default: the route's). */
    localePath(path: string, locale?: L): string {
      const l = locale ?? current.value?.locale;
      return config.value && l ? localizePath(path, l, config.value) : path;
    },
    /** The page's alternate in `locale`, else that locale's homepage. */
    switchLocalePath,
    /** Navigates to the page's alternate in `locale`, else that locale's homepage. */
    switchLocale(locale: L) {
      if (!config.value) return;
      return navigateTo(switchLocalePath(locale));
    },
  };
}

/**
 * Whether the page runs in the admin's live preview, for example to skip intro animations. During SSR only the admin's
 * iframe shows; a preview tab turns it `true` after hydration, so the first render matches the server's.
 * @example
 * const livePreview = useLivePreview()
 */
export function useLivePreview(): Readonly<Ref<boolean>> {
  const event = useRequestEvent();
  const state = useState("tenon:live-preview", () => isLivePreview(event?.headers));
  if (import.meta.client) onNuxtReady(() => (state.value = isLivePreview()));
  return computed(() => state.value);
}

/**
 * Registers the `alternates` of the page's document, so `switchLocale()` links to its translations. The page
 * MUST read with `alternates: true`.
 * @example
 * useAlternates(() => page.value?.alternates)
 */
export function useAlternates(source: () => Alternates | undefined) {
  const alternates = useState<Alternates>("tenon:alternates", () => null);
  let mine: Alternates = null;
  watchEffect(() => (alternates.value = mine = source() ?? null));
  // A page that mounts first sets its own before this one is disposed.
  onScopeDispose(() => {
    if (toRaw(alternates.value) === toRaw(mine)) alternates.value = null;
  });
}

/**
 * Puts the `<head>` tags of `seoMeta()` on the page: title, description, Open Graph, robots, canonical and `hreflang`
 * links. Reads the `general` and `seo` settings and registers the page's alternates for
 * `switchLocale()`. Read the page with `alternates: true` for `hreflang` links; outside the pages preset, with
 * `permalink: true` for its canonical URL. Pass the collection's `templates` of `seo()` to use them. URLs are
 * absolute against `site.url` of the config, or the `site` option.
 * @returns The reactive `seoMeta()` result, once the settings are read.
 * @example
 * const { data: page } = await useTenon().findOne('pages', { where: { path }, alternates: true })
 * await useTenonSeo(page)
 */
export function useTenonSeo(
  page: MaybeRefOrGetter<Record<string, any> | null | undefined>,
  options: { templates?: SeoTemplates | null; site?: string } = {},
) {
  // The settings globals MAY be off, so the read is untyped. A missing one reads as an error, and its tags fall back.
  const read = useTenon().getGlobal as unknown as (name: string) => Promise<unknown> & {
    data: Ref<Record<string, any> | null | undefined>;
  };
  const general = read("general");
  const seo = read("seo");
  const site = options.site ?? useSiteUrl().value;
  const settings = () => ({
    general: general.data.value,
    seo: seo.data.value,
    templates: options.templates,
    site,
  });
  const meta = computed(() => seoMeta(toValue(page) ?? {}, settings()));
  const head = computed(() => seoHead(toValue(page) ?? {}, settings()));

  useAlternates(() => toValue(page)?.alternates);
  useHead(() => ({ title: head.value.title, meta: head.value.meta, link: head.value.links }));

  return Promise.all([general, seo]).then(() => meta);
}
