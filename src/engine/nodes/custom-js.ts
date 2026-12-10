import { escapeSqlString } from "../sql-utils";
import type { CustomJsNodeData } from "../types";
import { defineNode } from "./types";

export const customJsNodeDef = defineNode<CustomJsNodeData>({
  kind: "customJs",
  title: "Custom JS",
  description: "Изолированный JavaScript обработчик над батчем строк",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "customJs",
    label: "Custom JS",
    code: "return rows.filter((row) => row.amount > 100);",
  }),
  compile: (_data, ctx) => {
    const parent = ctx.inputs.in!;
    if (ctx.materializedFile === undefined) {
      throw new Error(
        "Нода Custom JS требует предварительной материализации перед компиляцией SQL",
      );
    }
    const sql =
      ctx.materializedFile.length > 0
        ? `SELECT * FROM read_json_auto(${escapeSqlString(ctx.materializedFile)})`
        : `SELECT * FROM ${parent} LIMIT 0`;

    return {
      ctes: [{ name: ctx.cteName, sql }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: () => "JS-трансформация",
});
