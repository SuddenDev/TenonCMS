import { resolve } from "node:path";
import ts from "typescript";

const root = resolve(import.meta.dirname, "../..");

/**
 * The declaration TypeScript writes for `file`, a path from the package root, and what stops it.
 * `source` replaces the file's content, so the file need not exist.
 */
export function emitDeclaration(
  path: string,
  source?: string,
): { declaration: string; errors: string[] } {
  const file = resolve(root, path);
  const { config } = ts.readConfigFile(resolve(root, "tsconfig.json"), ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  if (source !== undefined) {
    host.fileExists = (name) => name === file || fileExists(name);
    host.getSourceFile = (name, target, ...rest) =>
      name === file
        ? ts.createSourceFile(name, source, target)
        : getSourceFile(name, target, ...rest);
  }

  const program = ts.createProgram(
    [file, resolve(root, "env.d.ts"), resolve(root, "src/admin/virtual.d.ts")],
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
