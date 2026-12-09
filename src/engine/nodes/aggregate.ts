import { escapeIdentifier } from "../sql-utils";
import type { AggregateNodeData, AggregationSpec } from "../types";
import { defineNode } from "./types";

function defaultAlias(spec: AggregationSpec): string {
  const colPart = spec.column.trim() ? spec.column.trim() : "all";
  return `${spec.fn}_${colPart}`.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
}

function compileAgg(spec: AggregationSpec): string {
  const alias = escapeIdentifier(
    spec.alias.trim() ? spec.alias.trim() : defaultAlias(spec),
  );
  if (spec.fn === "COUNT" && !spec.column.trim()) {
    return `COUNT(*) AS ${alias}`;
  }
  const col = escapeIdentifier(spec.column);
  if (spec.fn === "COUNT_DISTINCT") {
    return `COUNT(DISTINCT ${col}) AS ${alias}`;
  }
  return `${spec.fn}(${col}) AS ${alias}`;
}

export const aggregateNodeDef = defineNode<AggregateNodeData>({
  kind: "aggregate",
  title: "Group By",
  description: "Группировка и агрегация данных",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "aggregate",
    label: "Group By",
    groupBy: [],
    aggregations: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const groupCols = data.groupBy.filter((c) => c.trim().length > 0);
    const validAggs = data.aggregations.filter(
      (a) => a.fn === "COUNT" || a.column.trim().length > 0,
    );

    if (groupCols.length === 0 && validAggs.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const selectItems = [
      ...groupCols.map(escapeIdentifier),
      ...validAggs.map(compileAgg),
    ];

    const groupClause =
      groupCols.length > 0
        ? ` GROUP BY ${groupCols.map(escapeIdentifier).join(", ")}`
        : "";

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT ${selectItems.join(", ")} FROM ${parent}${groupClause}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    `Групп: ${data.groupBy.length}, агрегатов: ${data.aggregations.length}`,
});
