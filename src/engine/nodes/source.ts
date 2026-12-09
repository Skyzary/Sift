import { escapeSqlString } from "../sql-utils";
import type { SourceNodeData } from "../types";
import { defineNode } from "./types";

export const sourceNodeDef = defineNode<SourceNodeData>({
  kind: "source",
  title: "Source",
  description: "Источник данных из локального файла",
  category: "Источники",
  inputs: [],
  outputs: ["out"],
  createData: () => ({
    kind: "source",
    label: "Источник",
    fileName: "",
  }),
  compile: (data, ctx) => ({
    ctes: [
      {
        name: ctx.cteName,
        sql: `SELECT * FROM ${escapeSqlString(data.fileName)}`,
      },
    ],
    outputs: { out: ctx.cteName },
  }),
  summary: (data) => data.fileName || "Файл не задан",
});
