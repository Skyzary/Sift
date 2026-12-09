import type { CustomSqlNodeData } from "../types";
import { defineNode } from "./types";

export const customSqlNodeDef = defineNode<CustomSqlNodeData>({
  kind: "customSql",
  title: "Custom SQL",
  description: "Произвольный SQL-запрос над {{input}}",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "customSql",
    label: "Custom SQL",
    sql: "SELECT * FROM {{input}}",
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    if (!data.sql.includes("{{input}}")) {
      throw new Error("Используйте {{input}} для ссылки на входные данные");
    }

    const body = data.sql
      .replaceAll("{{input}}", parent)
      .trim()
      .replace(/;+$/, "");

    return {
      ctes: [{ name: ctx.cteName, sql: `SELECT * FROM (${body})` }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: () => "SQL-выражение",
});
