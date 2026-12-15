import type { CustomSqlNodeData } from "../types";
import { defineNode } from "./types";

function validateCustomSql(sql: string, label: string): void {
  let depth = 0;
  let firstKeyword = "";
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];
    const next = i + 1 < n ? sql[i + 1] : "";

    // Single-line comment
    if (ch === "-" && next === "-") {
      i += 2;
      while (i < n && sql[i] !== "\n") i += 1;
      continue;
    }

    // Block comment
    if (ch === "/" && next === "*") {
      i += 2;
      let commentDepth = 1;
      while (i < n && commentDepth > 0) {
        if (sql[i] === "/" && sql[i + 1] === "*") {
          commentDepth += 1;
          i += 2;
        } else if (sql[i] === "*" && sql[i + 1] === "/") {
          commentDepth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }
      continue;
    }

    // Single-quoted string literal
    if (ch === "'") {
      i += 1;
      while (i < n) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i += 1;
          break;
        } else {
          i += 1;
        }
      }
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      i += 1;
      while (i < n) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2;
        } else if (sql[i] === '"') {
          i += 1;
          break;
        } else {
          i += 1;
        }
      }
      continue;
    }

    if (ch === "(") {
      depth += 1;
      i += 1;
      continue;
    }

    if (ch === ")") {
      depth -= 1;
      if (depth < 0) {
        throw new Error(
          `Нода "${label}": несбалансированные скобки в SQL-запросе`,
        );
      }
      i += 1;
      continue;
    }

    if (ch === ";") {
      throw new Error(
        `Нода "${label}": разрешён только один SELECT / WITH запрос без ";" внутри`,
      );
    }

    if (!firstKeyword && /[A-Za-z_]/.test(ch)) {
      let end = i + 1;
      while (end < n && /[A-Za-z0-9_]/.test(sql[end])) end += 1;
      firstKeyword = sql.slice(i, end).toUpperCase();
      i = end;
      continue;
    }

    i += 1;
  }

  if (depth !== 0) {
    throw new Error(
      `Нода "${label}": несбалансированные скобки в SQL-запросе`,
    );
  }

  if (firstKeyword !== "SELECT" && firstKeyword !== "WITH") {
    throw new Error(
      `Нода "${label}": Custom SQL поддерживает только запросы SELECT или WITH`,
    );
  }
}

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
      .replace(/;+$/, "")
      .trim();

    validateCustomSql(body, data.label);

    return {
      ctes: [{ name: ctx.cteName, sql: `SELECT * FROM (${body}\n)` }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: () => "SQL-выражение",
});
