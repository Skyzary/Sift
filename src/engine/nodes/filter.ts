import {
  escapeIdentifier,
  escapeSqlString,
  formatSqlValue,
} from "../sql-utils";
import type {
  FilterCondition,
  FilterNodeData,
  FilterOperator,
} from "../types";
import { defineNode } from "./types";

const ALLOWED_FILTER_OPERATORS = new Set<FilterOperator>([
  "=",
  "!=",
  ">",
  ">=",
  "<",
  "<=",
  "LIKE",
  "ILIKE",
  "IS NULL",
  "IS NOT NULL",
]);

const ALLOWED_COMBINATORS = new Set<"AND" | "OR">(["AND", "OR"]);

function validateOperator(operator: string): asserts operator is FilterOperator {
  if (!ALLOWED_FILTER_OPERATORS.has(operator as FilterOperator)) {
    throw new Error(`Недопустимый оператор фильтрации: "${operator}"`);
  }
}

function validateCombinator(
  combinator: string,
): asserts combinator is "AND" | "OR" {
  if (!ALLOWED_COMBINATORS.has(combinator as "AND" | "OR")) {
    throw new Error(`Недопустимый логический оператор: "${combinator}"`);
  }
}

function compileFilterCondition(cond: FilterCondition): string {
  validateOperator(cond.operator);
  const col = escapeIdentifier(cond.column);
  if (cond.operator === "IS NULL" || cond.operator === "IS NOT NULL") {
    return `${col} ${cond.operator}`;
  }
  if (cond.operator === "LIKE" || cond.operator === "ILIKE") {
    return `CAST(${col} AS VARCHAR) ${cond.operator} ${escapeSqlString(cond.value)}`;
  }
  return `${col} ${cond.operator} ${formatSqlValue(cond.value)}`;
}

export const filterNodeDef = defineNode<FilterNodeData>({
  kind: "filter",
  title: "Filter",
  description: "Фильтрация строк по условиям",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "filter",
    label: "Filter",
    combinator: "AND",
    conditions: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const validConditions = data.conditions.filter(
      (c) => c.column.trim().length > 0,
    );

    if (validConditions.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const predicates = validConditions
      .map((cond, index) => {
        const expr = compileFilterCondition(cond);
        if (index === 0) {
          return expr;
        }
        const joiner = cond.combinator ?? data.combinator;
        validateCombinator(joiner);
        return `${joiner} ${expr}`;
      })
      .join(" ");

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT * FROM ${parent} WHERE ${predicates}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => {
    if (data.conditions.length === 0) {
      return "Нет условий";
    }
    return `Условий: ${data.conditions.length}`;
  },
});
