import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref, type Ref } from "vue";

const mocks = vi.hoisted(() => ({ app: {}, event: undefined as object | undefined }));
const state = new Map<string, Ref>();

// Like Nuxt, whose `useAsyncData` runs the read again for a key it already read in the same render.
vi.mock("#app", () => ({
  useNuxtApp: () => mocks.app,
  useRequestEvent: () => mocks.event,
  useRoute: () => ({ path: "/" }),
  useState: (key: string, init?: () => unknown) => {
    if (!state.has(key)) state.set(key, ref(init?.()));
    return state.get(key);
  },
  useAsyncData: (_key: unknown, read: () => Promise<unknown>) => {
    const data = ref<unknown>();
    const result = { data };
    return Object.assign(
      read().then((value) => ((data.value = value), result)),
      result,
    );
  },
}));
vi.mock("tenoncms/client", () => import("../../client/index.ts"));
vi.mock("tenoncms/preview", () => import("../../preview/index.ts"));

import { loadLocalization, useTenon } from "./runtime/composables.ts";

const recording = () => {
  const sent: string[] = [];
  const fetch = async (input: RequestInfo | URL) => {
    sent.push(String(input));
    return Response.json({ name: "Site" });
  };
  return { sent, fetch };
};

beforeEach(() => {
  state.clear();
  state.set("tenon:localization", ref(null));
  mocks.app = {};
  mocks.event = undefined;
  vi.unstubAllGlobals();
});

it("calls the CMS once for equal reads of one server render", async () => {
  const { sent, fetch } = recording();
  mocks.event = { fetch, headers: new Headers() };

  await Promise.all([useTenon().getGlobal("site" as never), useTenon().getGlobal("site" as never)]);
  const { data } = await useTenon().getGlobal("site" as never);

  expect(sent).toEqual(["/_tenon/globals/site"]);
  expect(data.value).toEqual({ name: "Site" });
});

it("reads again for the next server render", async () => {
  const { sent, fetch } = recording();
  mocks.event = { fetch, headers: new Headers() };

  await useTenon().getGlobal("site" as never);
  mocks.app = {};
  await useTenon().getGlobal("site" as never);

  expect(sent).toHaveLength(2);
});

it("reads again in the browser, where a refresh MUST reach the CMS", async () => {
  const { sent, fetch } = recording();
  vi.stubGlobal("fetch", fetch);

  await useTenon().getGlobal("site" as never);
  await useTenon().getGlobal("site" as never);

  expect(sent).toHaveLength(2);
});

describe("loadLocalization()", () => {
  const config = { locales: ["en", "de"], defaultLocale: "en", fallback: true, routing: false };
  const localization = () => state.get("tenon:localization")?.value;
  beforeEach(() => state.clear());

  it.each([
    ["the config", config],
    ["`null` without `localization`", null],
  ])("takes %s from the request during a server render, without a fetch", async (_name, value) => {
    const { sent, fetch } = recording();
    mocks.event = { fetch, headers: new Headers(), context: { tenonLocalization: value } };

    await loadLocalization();

    expect(localization()).toEqual(value);
    expect(sent).toEqual([]);
  });

  it("gives each render its own copy, so a page cannot change the config of the next one", async () => {
    const shared = structuredClone(config);
    mocks.event = { headers: new Headers(), context: { tenonLocalization: shared } };

    await loadLocalization();
    localization().locales.reverse();

    expect(shared).toEqual(config);
  });

  it("uses the payload in the browser", async () => {
    const { sent, fetch } = recording();
    vi.stubGlobal("fetch", fetch);
    state.set("tenon:localization", ref(null));

    await loadLocalization();

    expect(sent).toEqual([]);
  });

  it("asks the CMS in the browser when no server rendered the page", async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL) => Response.json(config));
    vi.stubGlobal("fetch", fetch);

    await loadLocalization();

    expect(fetch.mock.calls.map(([input]) => String(input))).toEqual(["/_tenon/localization"]);
    expect(localization()).toEqual(config);
  });
});
