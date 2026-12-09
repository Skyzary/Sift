import { chain, escapeIdentifier, escapeSqlString } from "../sql-utils";
import type { JsonNodeData, JsonOperation } from "../types";
import { defineNode } from "./types";

function compileJsonOp(op: JsonOperation, prev: string): string {
  const col = escapeIdentifier(op.column);
  switch (op.op) {
    case "json_extract": {
      const alias = escapeIdentifier(
        op.alias.trim() || `${op.column}_extracted`,
      );
      const path = escapeSqlString(op.path.trim() || "$");
      return `SELECT *, json_extract_string(${col}, ${path}) AS ${alias} FROM ${prev}`;
    }
    case "unnest": {
      const alias = escapeIdentifier(op.alias.trim() || op.column);
      return `SELECT * EXCLUDE (${col}), UNNEST(${col}) AS ${alias} FROM ${prev}`;
    }
    case "struct_flatten":
      return `SELECT * EXCLUDE (${col}), UNNEST(${col}) FROM ${prev}`;
  }
}

export const jsonNodeDef = defineNode<JsonNodeData>({
  kind: "json",
  title: "JSON / Struct",
  description: "Извлечение JSON-полей, UNNEST списков и структур",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "json",
    label: "JSON / Struct",
    operations: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const valid = data.operations.filter((o) => o.column.trim().length > 0);
    if (valid.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const bodies = valid.map(
      (op) => (prev: string) => compileJsonOp(op, prev),
    );
    const { ctes, lastCte } = chain(ctx.cteName, parent, bodies);
    return { ctes, outputs: { out: lastCte } };
  },
  summary: (data) => `Операций: ${data.operations.length}`,
});
