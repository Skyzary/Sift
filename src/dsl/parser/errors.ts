import type { DslDiagnostic } from "../ast";
import type { PeggySyntaxError } from "./generated-parser.js";

function isPeggySyntaxError(err: unknown): err is PeggySyntaxError {
  return (
    err instanceof Error &&
    typeof (err as PeggySyntaxError).location === "object" &&
    (err as PeggySyntaxError).location !== null
  );
}

export function syntaxErrorToDiagnostic(error: unknown): DslDiagnostic {
  if (isPeggySyntaxError(error) && error.location) {
    const { start, end } = error.location;
    return {
      message: error.message,
      line: start.line,
      column: start.column,
      offset: start.offset,
      endLine: end.line,
      endColumn: end.column,
      endOffset: end.offset,
    };
  }
  return {
    message: error instanceof Error ? error.message : String(error),
    line: 1,
    column: 1,
    offset: 0,
  };
}
