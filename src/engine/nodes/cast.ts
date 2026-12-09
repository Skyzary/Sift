import { escapeIdentifier } from "../sql-utils";
import type { CastNodeData } from "../types";
import { defineNode } from "./types";

export const castNodeDef = defineNode<CastNodeData>({
  kind: "cast",
  title: "Cast",
  description: "Преобразование типов колонок",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "cast",
    label: "Cast",
    casts: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const valid = data.casts.filter((c) => c.column.trim().length > 0);
    if (valid.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const replacements = valid.map((c) => {
      const col = escapeIdentifier(c.column);
      const fn = c.tryCast ? "TRY_CAST" : "CAST";
      return `${fn}(${col} AS ${c.type}) AS ${col}`;
    });

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT * REPLACE (${replacements.join(", ")}) FROM ${parent}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => `Преобразований: ${data.casts.length}`,
});
