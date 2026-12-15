import type { UnionNodeData } from "../types";
import { defineNode } from "./types";

export const unionNodeDef = defineNode<UnionNodeData>({
  kind: "union",
  title: "Union",
  description: "Вертикальное объединение двух таблиц по именам колонок",
  category: "Объединение",
  inputs: ["left", "right"],
  outputs: ["out"],
  createData: () => ({
    kind: "union",
    label: "Union",
    distinct: false,
  }),
  compile: (data, ctx) => {
    const leftCte = ctx.inputs.left!;
    const rightCte = ctx.inputs.right!;
    const op = data.distinct ? "UNION BY NAME" : "UNION ALL BY NAME";

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT * FROM ${leftCte} ${op} SELECT * FROM ${rightCte}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => (data.distinct ? "UNION BY NAME" : "UNION ALL BY NAME"),
});
