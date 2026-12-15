import { dirname, resolve } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");

/** The declaration TypeScript writes for `source`, as if it were a file in `src/`, and what stops it. */
function emitDeclaration(source: string): { declaration: string; errors: string[] } {
  const file = resolve(root, "src/__declaration.ts");
  const { config } = ts.readConfigFile(resolve(root, "tsconfig.json"), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  host.fileExists = (name) => name === file || fileExists(name);
  host.getSourceFile = (name, target, ...rest) =>
    name === file
      ? ts.createSourceFile(name, source, target)
      : getSourceFile(name, target, ...rest);

  const program = ts.createProgram(
    [file, resolve(dirname(file), "admin/virtual.d.ts")],
    { ...options, noEmit: false, declaration: true, emitDeclarationOnly: true },
    host,
  );
  const sourceFile = program.getSourceFile(file);
  let declaration = "";
  program.emit(sourceFile, (_name, text) => (declaration = text));
  const errors = program
    .getDeclarationDiagnostics(sourceFile)
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"));
  return { declaration, errors };
}

// `vue-tsc --incremental`, which `nuxt typecheck` runs, writes this declaration to find out what a change affects.
it("names the instance type in a config's declaration instead of writing out every method", () => {
  const { declaration, errors } = emitDeclaration(`
    import { defineCms } from "./index.ts";
    export default defineCms({
      collections: { posts: { fields: { title: { type: "text" } } } },
      database: { url: ":memory:" },
      secret: "x".repeat(32),
    });
  `);

  expect(errors).toEqual([]);
  expect(declaration).toContain("CmsInstance<");
  expect(declaration).not.toContain("findById");
}, 60_000);
