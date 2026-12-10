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

    if (data.orderDir !== "ASC" && data.orderDir !== "DESC") {
      throw new Error(
        `Недопустимое направление сортировки: ${String(data.orderDir)}`,
      );
    }

    const keyList = keys.map(escapeIdentifier).join(", ");
    const orderBy = data.orderBy.trim();
    const orderByInKeys = orderBy.length > 0 && keys.includes(orderBy);
    const orderParts = keys.map((k) =>
      orderByInKeys && k === orderBy
        ? `${escapeIdentifier(k)} ${data.orderDir}`
        : escapeIdentifier(k),
    );
    if (orderBy && !orderByInKeys) {
      orderParts.push(`${escapeIdentifier(orderBy)} ${data.orderDir}`);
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
