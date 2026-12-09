import { escapeIdentifier } from "../sql-utils";
import type { DeduplicateNodeData } from "../types";
import { defineNode } from "./types";

export const deduplicateNodeDef = defineNode<DeduplicateNodeData>({
  kind: "deduplicate",
  title: "Deduplicate",
  description: "Удаление дубликатов по ключу",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "deduplicate",
    label: "Deduplicate",
    keys: [],
    orderBy: "",
    orderDir: "ASC",
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const keys = data.keys.filter((k) => k.trim().length > 0);

    if (keys.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT DISTINCT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const keyList = keys.map(escapeIdentifier).join(", ");
    const orderParts = keys.map(escapeIdentifier);
    if (data.orderBy.trim()) {
      orderParts.push(
        `${escapeIdentifier(data.orderBy.trim())} ${data.orderDir}`,
      );
    }

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT DISTINCT ON (${keyList}) * FROM ${parent} ORDER BY ${orderParts.join(", ")}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    data.keys.length === 0 ? "Полные дубликаты" : `Ключи: ${data.keys.join(", ")}`,
});
