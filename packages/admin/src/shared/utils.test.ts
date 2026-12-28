import { describe, expect, it } from "vitest";
import { createApp, type InjectionKey } from "vue";
import { ago, formatDateTime, moveItem, requireInject } from "./utils";

describe("ago", () => {
  it("formats in the given language", () => {
    const twoHours = Date.now() - 2 * 36e5;
    expect(ago(twoHours, "en")).toBe("2 hours ago");
    expect(ago(twoHours, "de")).toBe("vor 2 Stunden");
  });

  it("says now below a minute", () => {
    expect(ago(Date.now(), "en")).toBe("now");
    expect(ago(Date.now() - 5000, "de")).toBe("jetzt");
  });
});

describe("formatDateTime", () => {
  it("shows the instant in the given time zone", () => {
    const at = "2027-01-05T09:00:00Z";
    expect(formatDateTime(at, "en", "UTC")).toBe("Jan 5, 2027, 9:00 AM");
    expect(formatDateTime(at, "en", "Asia/Tokyo")).toBe("Jan 5, 2027, 6:00 PM");
  });
});

describe("moveItem", () => {
  it("moves up and down without changing the input", () => {
    const list = ["a", "b", "c"];

    expect(moveItem(list, 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(list, 0, 1)).toEqual(["b", "a", "c"]);
    expect(list).toEqual(["a", "b", "c"]);
  });

  it("ignores positions outside the list", () => {
    expect(moveItem(["a", "b"], 0, 2)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });
});

describe("requireInject", () => {
  const key: InjectionKey<number> = Symbol("count");

  it("returns the provided value, also a falsy one", () => {
    const app = createApp({});
    app.provide(key, 0);
    expect(app.runWithContext(() => requireInject(key, "the count"))).toBe(0);
  });

  it("names the missing value when nothing provides it", () => {
    const app = createApp({});
    expect(() => app.runWithContext(() => requireInject(key, "the count"))).toThrow("the count");
  });
});
