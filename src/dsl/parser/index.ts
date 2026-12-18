import type { DslDiagnostic, ProgramAst } from "../ast";
import { syntaxErrorToDiagnostic } from "./errors";
import { parse as peggyParse } from "./generated-parser.js";

export type ParseDslResult =
  | { ok: true; ast: ProgramAst; errors: [] }
  | { ok: false; ast: null; errors: DslDiagnostic[] };

export function parseDsl(source: string): ParseDslResult {
  try {
    const ast = peggyParse(source);
    return { ok: true, ast, errors: [] };
  } catch (error: unknown) {
    return {
      ok: false,
      ast: null,
      errors: [syntaxErrorToDiagnostic(error)],
    };
  }
}
