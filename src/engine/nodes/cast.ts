import { escapeIdentifier } from "../sql-utils";
import type { CastNodeData, CastRule, CastTargetType } from "../types";
import { defineNode } from "./types";

const VALID_CAST_TYPES = new Set<CastTargetType>([
  "VARCHAR",
  "BIGINT",
  "DOUBLE",
  "DATE",
  "TIMESTAMP",
  "BOOLEAN",
]);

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
    const deduped = new Map<string, CastRule>();
    for (const c of data.casts) {
      if (c.column.trim().length === 0) {
        continue;
      }
      if (!VALID_CAST_TYPES.has(c.type)) {
        throw new Error(`Недопустимый целевой тип Cast: ${String(c.type)}`);
      }
      deduped.set(c.column, c);
    }

    if (deduped.size === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const replacements = Array.from(deduped.values()).map((c) => {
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
