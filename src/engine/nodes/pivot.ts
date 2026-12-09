import { escapeIdentifier } from "../sql-utils";
import type { PivotNodeData } from "../types";
import { defineNode } from "./types";

export const pivotNodeDef = defineNode<PivotNodeData>({
  kind: "pivot",
  title: "Pivot",
  description: "Разворачивание значений в столбцы",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "pivot",
    label: "Pivot",
    onColumn: "",
    valueColumn: "",
    aggregate: "SUM",
    groupBy: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    if (!data.onColumn.trim() || !data.valueColumn.trim()) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const onCol = escapeIdentifier(data.onColumn);
    const valCol = escapeIdentifier(data.valueColumn);
    const groups = data.groupBy.filter((c) => c.trim().length > 0);
    const groupClause =
      groups.length > 0
        ? ` GROUP BY ${groups.map(escapeIdentifier).join(", ")}`
        : "";

    const pivotStmt = `PIVOT ${parent} ON ${onCol} USING ${data.aggregate}(${valCol})${groupClause}`;

    return {
      ctes: [{ name: ctx.cteName, sql: `SELECT * FROM (${pivotStmt})` }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    data.onColumn ? `ON ${data.onColumn}` : "Не настроен",
});
