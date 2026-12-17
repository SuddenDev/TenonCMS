// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { currentAdminLocale, pickAdminLocale } from "./locale.ts";

describe("pickAdminLocale", () => {
  it("keeps a supported stored choice", () => {
    expect(pickAdminLocale("de", ["en-US"])).toBe("de");
  });

  it("takes the first browser language whose base is supported", () => {
    expect(pickAdminLocale(null, ["es-ES", "de-AT", "en"])).toBe("de");
  });

  it("takes Canadian French for every French browser", () => {
    expect(pickAdminLocale(null, ["fr-CA", "en"])).toBe("fr-CA");
    expect(pickAdminLocale(null, ["fr", "en"])).toBe("fr-CA");
  });

  it("ignores an unsupported stored value", () => {
    expect(pickAdminLocale("es", ["de"])).toBe("de");
  });

  it("falls back to English", () => {
    expect(pickAdminLocale(undefined, ["it", "es"])).toBe("en");
    expect(pickAdminLocale("", [])).toBe("en");
  });
});

describe("currentAdminLocale", () => {
  it("reads the stored choice of the admin on this origin", () => {
    localStorage.setItem("tenon-admin-locale", "de");
    expect(currentAdminLocale()).toBe("de");
    localStorage.clear();
    expect(currentAdminLocale()).toBe("en");
  });
});
