import { expect, it } from "vitest";
import { emitDeclaration } from "../tests/emit-declaration.ts";

// `vue-tsc --incremental`, which `nuxt typecheck` runs, writes this declaration to find out what a change affects.
it("names the instance type in a config's declaration instead of writing out every method", () => {
  const { declaration, errors } = emitDeclaration(
    "src/__declaration.ts",
    `
    import { defineCms } from "./index.ts";
    export default defineCms({
      collections: { posts: { fields: { title: { type: "text" } } } },
      database: { url: ":memory:" },
      secret: "x".repeat(32),
    });
  `,
  );

  expect(errors).toEqual([]);
  expect(declaration).toContain("CmsInstance<");
  expect(declaration).not.toContain("findById");
}, 60_000);
