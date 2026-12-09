import { escapeIdentifier } from "../sql-utils";
import type { SelectNodeData } from "../types";
import { defineNode } from "./types";

export const selectNodeDef = defineNode<SelectNodeData>({
  kind: "select",
  title: "Select / Rename",
  description: "Выбор, удаление и переименование колонок",
  category: "Базовые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "select",
    label: "Select",
    mode: "keep",
    columns: [],
    renames: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const renameMap = new Map<string, string>();
    const validRenames = data.renames.filter(
      (r) => r.from.trim() && r.to.trim(),
    );
    for (const r of validRenames) {
      renameMap.set(r.from, r.to);
    }

    if (data.mode === "keep") {
      if (data.columns.length === 0) {
        return {
          ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
          outputs: { out: ctx.cteName },
        };
      }
      const projections = data.columns.map((col) => {
        const to = renameMap.get(col);
        return to && to !== col
          ? `${escapeIdentifier(col)} AS ${escapeIdentifier(to)}`
          : escapeIdentifier(col);
      });
      return {
        ctes: [
          {
            name: ctx.cteName,
            sql: `SELECT ${projections.join(", ")} FROM ${parent}`,
          },
        ],
        outputs: { out: ctx.cteName },
      };
    }

    // drop mode
    const excludeSet = new Set<string>(data.columns);
    const renameSelects: string[] = [];
    for (const r of validRenames) {
      if (!excludeSet.has(r.from)) {
        renameSelects.push(
          `${escapeIdentifier(r.from)} AS ${escapeIdentifier(r.to)}`,
        );
      }
      excludeSet.add(r.from);
    }

    if (excludeSet.size === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const excluded = Array.from(excludeSet).map(escapeIdentifier).join(", ");
    const extra =
      renameSelects.length > 0 ? `, ${renameSelects.join(", ")}` : "";

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT * EXCLUDE (${excluded})${extra} FROM ${parent}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    data.mode === "keep"
      ? `Оставить: ${data.columns.length || "все"}`
      : `Исключить: ${data.columns.length}`,
});
