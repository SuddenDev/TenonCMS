import { describe, expect, it } from "vitest";
import { defineCms } from "../../index.ts";
import { durableObject } from "./index.ts";
import { cmsObjectStub, type DurableObjectNamespace, type ObjectPlacement } from "./object-stub.ts";

const cmsWith = (placement?: ObjectPlacement) =>
  defineCms({
    database: durableObject(placement),
    secret: "object-stub-test-secret-object-stub-test",
  });

/** A namespace that records how its stub is addressed. */
const recording = () => {
  const addressed: { jurisdiction?: string; name?: string; locationHint?: string } = {};
  const stub = { fetch: async () => new Response() };
  const namespace: DurableObjectNamespace = {
    jurisdiction(jurisdiction) {
      addressed.jurisdiction = jurisdiction;
      return namespace;
    },
    getByName(name, options) {
      addressed.name = name;
      addressed.locationHint = options?.locationHint;
      return stub;
    },
  };
  return { addressed, namespace, stub };
};

describe("cmsObjectStub", () => {
  it("addresses the object named `cms` without a placement", () => {
    const { addressed, namespace, stub } = recording();
    expect(cmsObjectStub(namespace, cmsWith())).toBe(stub);
    expect(addressed.name).toBe("cms");
    expect(addressed.jurisdiction).toBeUndefined();
    expect(addressed.locationHint).toBeUndefined();
  });

  it("addresses the object in the configured jurisdiction, with the location hint", () => {
    const { addressed, namespace, stub } = recording();
    const cms = cmsWith({ jurisdiction: "eu", locationHint: "weur" });
    expect(cmsObjectStub(namespace, cms)).toBe(stub);
    expect(addressed.name).toBe("cms");
    expect(addressed.jurisdiction).toBe("eu");
    expect(addressed.locationHint).toBe("weur");
  });

  it("passes a location hint without a jurisdiction", () => {
    const { addressed, namespace } = recording();
    cmsObjectStub(namespace, cmsWith({ locationHint: "apac" }));
    expect(addressed.jurisdiction).toBeUndefined();
    expect(addressed.locationHint).toBe("apac");
  });

  it("uses the plain namespace in local workerd, which has no jurisdictions", () => {
    const { addressed, namespace, stub } = recording();
    namespace.jurisdiction = () => {
      throw new Error("Jurisdiction restrictions are not implemented in workerd.");
    };
    expect(cmsObjectStub(namespace, cmsWith({ jurisdiction: "eu" }))).toBe(stub);
    expect(addressed.name).toBe("cms");
  });

  it("fails on any other jurisdiction error, so no request reaches an object outside it", () => {
    const { addressed, namespace } = recording();
    namespace.jurisdiction = () => {
      throw new Error("jurisdiction is not available for this account");
    };
    expect(() => cmsObjectStub(namespace, cmsWith({ jurisdiction: "eu" }))).toThrow(
      /not available/,
    );
    expect(addressed.name).toBeUndefined();
  });

  it("rejects an instance that `defineCms()` did not return", () => {
    const { addressed, namespace } = recording();
    const copy = cmsWith({ jurisdiction: "eu" }).withDrafts();
    expect(() => cmsObjectStub(namespace, copy)).toThrow(/defineCms\(\)/);
    expect(addressed.name).toBeUndefined();
  });
});
