import { consola } from "consola";
import { afterEach, expect, it, vi } from "vitest";
import { base } from "../tests/setup.ts";
import { defineCms } from "./create-cms.ts";

const info = vi.fn();
consola.level = 3;
consola.mockTypes((type) => (type === "info" ? info : undefined) as never);

afterEach(() => {
  info.mockClear();
  vi.unstubAllEnvs();
});

it("rejects an option that is not JSON before the first request", () => {
  const views = { type: "number", default: 10n as never } as const;
  expect(() => defineCms({ ...base, collections: { posts: { fields: { views } } } })).toThrow(
    /BigInt/,
  );
});

it.each([
  ["development", 1],
  ["production", 0],
])("in %s, logs what it initialized %i time(s)", (mode, times) => {
  vi.stubEnv("NODE_ENV", mode);
  defineCms(base);
  expect(info).toHaveBeenCalledTimes(times);
});
