import { escapeIdentifier } from "../sql-utils";
import type { WindowFunctionSpec, WindowNodeData } from "../types";
import { defineNode } from "./types";

function compileWindowFn(
  spec: WindowFunctionSpec,
  partitionClause: string,
  orderClause: string,
): string {
  const alias = escapeIdentifier(
    spec.alias.trim() || `${spec.fn.toLowerCase()}_${spec.column || "row"}`,
  );
  const col = escapeIdentifier(spec.column);
  const offset = Math.max(1, Math.floor(spec.offset || 1));

  switch (spec.fn) {
    case "ROW_NUMBER":
    case "RANK":
    case "DENSE_RANK": {
      const over = [partitionClause, orderClause].filter(Boolean).join(" ");
      return `${spec.fn}() OVER (${over}) AS ${alias}`;
    }
    case "LAG":
    case "LEAD": {
      const over = [partitionClause, orderClause].filter(Boolean).join(" ");
      return `${spec.fn}(${col}, ${offset}) OVER (${over}) AS ${alias}`;
    }
    case "CUMULATIVE_SUM": {
      const over = [
        partitionClause,
        orderClause,
        "ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW",
      ]
        .filter(Boolean)
        .join(" ");
      return `SUM(${col}) OVER (${over}) AS ${alias}`;
    }
    case "MOVING_AVG": {
      const preceding = Math.max(0, offset - 1);
      const over = [
        partitionClause,
        orderClause,
        `ROWS BETWEEN ${preceding} PRECEDING AND CURRENT ROW`,
      ]
        .filter(Boolean)
        .join(" ");
      return `AVG(${col}) OVER (${over}) AS ${alias}`;
    }
  }
}

export const windowNodeDef = defineNode<WindowNodeData>({
  kind: "window",
  title: "Window",
  description: "Оконные функции (RANK, LAG/LEAD, бегущие суммы)",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "window",
    label: "Window",
    partitionBy: [],
    orderBy: [],
    functions: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const validFns = data.functions.filter(
      (f) =>
        f.fn === "ROW_NUMBER" ||
        f.fn === "RANK" ||
        f.fn === "DENSE_RANK" ||
        f.column.trim().length > 0,
    );

    if (validFns.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const partCols = data.partitionBy.filter((c) => c.trim().length > 0);
    const partitionClause =
      partCols.length > 0
        ? `PARTITION BY ${partCols.map(escapeIdentifier).join(", ")}`
        : "";

    const validOrder = data.orderBy.filter((o) => o.column.trim().length > 0);
    const needsOrder = validFns.some(
      (f) =>
        f.fn === "RANK" ||
        f.fn === "DENSE_RANK" ||
        f.fn === "LAG" ||
        f.fn === "LEAD",
    );
    if (needsOrder && validOrder.length === 0) {
      throw new Error(
        `Нода "${data.label}": для функций RANK, DENSE_RANK, LAG, LEAD необходимо указать сортировку (ORDER BY)`,
      );
    }
    const orderClause =
      validOrder.length > 0
        ? `ORDER BY ${validOrder
            .map((o) => `${escapeIdentifier(o.column)} ${o.dir}`)
            .join(", ")}`
        : "";

    const exprs = validFns.map((f) =>
      compileWindowFn(f, partitionClause, orderClause),
    );

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT *, ${exprs.join(", ")} FROM ${parent}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => `Функций: ${data.functions.length}`,
});
