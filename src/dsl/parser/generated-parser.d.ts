import type { ProgramAst, SourceLocation } from "../ast";

export interface PeggySyntaxError extends Error {
  location?: SourceLocation;
  expected?: ReadonlyArray<{ type: string; description?: string }>;
  found?: string | null;
}

export declare function parse(input: string): ProgramAst;
