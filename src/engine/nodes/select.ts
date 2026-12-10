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
    for (const r of data.renames) {
      const from = r.from;
      const to = r.to.trim();
      if (from.trim() && to) {
        renameMap.set(from, to);
      }
    }

    if (data.mode === "keep") {
      const keepCols = data.columns.filter((c) => c.trim().length > 0);
      if (keepCols.length === 0) {
        const renames = Array.from(renameMap.entries()).filter(
          ([from, to]) => from !== to,
        );
        if (renames.length === 0) {
          return {
            ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
            outputs: { out: ctx.cteName },
          };
        }
        const renameClauses = renames.map(
          ([from, to]) =>
            `${escapeIdentifier(from)} AS ${escapeIdentifier(to)}`,
        );
        return {
          ctes: [
            {
              name: ctx.cteName,
              sql: `SELECT * RENAME (${renameClauses.join(", ")}) FROM ${parent}`,
            },
          ],
          outputs: { out: ctx.cteName },
        };
      }
      const projections = keepCols.map((col) => {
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
    const excludeSet = new Set<string>(
      data.columns.filter((c) => c.trim().length > 0),
    );
    const renameSelects: string[] = [];
    for (const [from, to] of renameMap.entries()) {
      if (!excludeSet.has(from) && from !== to) {
        renameSelects.push(
          `${escapeIdentifier(from)} AS ${escapeIdentifier(to)}`,
        );
        excludeSet.add(from);
      }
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
