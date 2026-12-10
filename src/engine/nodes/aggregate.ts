import { escapeIdentifier } from "../sql-utils";
import type {
  AggregateFn,
  AggregateNodeData,
  AggregationSpec,
} from "../types";
import { defineNode } from "./types";

const VALID_AGGREGATE_FNS = new Set<AggregateFn>([
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
  "COUNT_DISTINCT",
  "LIST",
]);

function defaultAlias(spec: AggregationSpec): string {
  const colPart = spec.column.trim() ? spec.column.trim() : "all";
  const sanitized = `${spec.fn}_${colPart}`
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, "_")
    .replace(/^_+|_+$/g, "");
  return sanitized || spec.fn.toLowerCase();
}

function uniqueAlias(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 1;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function compileAgg(spec: AggregationSpec, usedAliases: Set<string>): string {
  if (!VALID_AGGREGATE_FNS.has(spec.fn)) {
    throw new Error(`Недопустимая функция агрегации: ${String(spec.fn)}`);
  }
  const baseAlias = spec.alias.trim() ? spec.alias.trim() : defaultAlias(spec);
  const alias = escapeIdentifier(uniqueAlias(baseAlias, usedAliases));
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

    const usedAliases = new Set<string>(groupCols.map((c) => c.toLowerCase()));
    const selectItems = [
      ...groupCols.map(escapeIdentifier),
      ...validAggs.map((agg) => compileAgg(agg, usedAliases)),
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
