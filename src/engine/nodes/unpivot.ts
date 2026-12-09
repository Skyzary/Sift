import { chain, escapeIdentifier } from "../sql-utils";
import type { UnpivotNodeData } from "../types";
import { defineNode } from "./types";

export const unpivotNodeDef = defineNode<UnpivotNodeData>({
  kind: "unpivot",
  title: "Unpivot",
  description: "Сворачивание столбцов в пары имя/значение",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "unpivot",
    label: "Unpivot",
    columns: [],
    nameColumn: "name",
    valueColumn: "value",
    castToVarchar: false,
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const cols = data.columns.filter((c) => c.trim().length > 0);
    if (cols.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const nameCol = escapeIdentifier(data.nameColumn.trim() || "name");
    const valueCol = escapeIdentifier(data.valueColumn.trim() || "value");
    const colList = cols.map(escapeIdentifier).join(", ");

    const steps: ((prev: string) => string)[] = [];
    if (data.castToVarchar) {
      const casts = cols
        .map((c) => `CAST(${escapeIdentifier(c)} AS VARCHAR) AS ${escapeIdentifier(c)}`)
        .join(", ");
      steps.push((prev) => `SELECT * REPLACE (${casts}) FROM ${prev}`);
    }

    steps.push(
      (prev) =>
        `SELECT * FROM (UNPIVOT ${prev} ON ${colList} INTO NAME ${nameCol} VALUE ${valueCol})`,
    );

    const { ctes, lastCte } = chain(ctx.cteName, parent, steps);
    return { ctes, outputs: { out: lastCte } };
  },
  summary: (data) => `Колонок: ${data.columns.length}`,
});
