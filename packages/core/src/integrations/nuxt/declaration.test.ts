import { expect, it } from "vitest";
import { emitDeclaration } from "../../tests/emit-declaration.ts";

// `nuxt typecheck` writes this declaration after an update of tenoncms. A type written out in full holds the schema of
// the site in every method, and the typecheck runs out of memory.
it("names the type that useTenon() returns", () => {
  const { declaration, errors } = emitDeclaration("src/integrations/nuxt/runtime/composables.ts");

  expect(errors).toEqual([]);
  expect(declaration).toContain("export declare function useTenon(): TenonReads;");
}, 60_000);
