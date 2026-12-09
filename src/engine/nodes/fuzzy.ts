import { escapeIdentifier } from "../sql-utils";
import type { FuzzyNodeData } from "../types";
import { defineNode } from "./types";

export const fuzzyNodeDef = defineNode<FuzzyNodeData>({
  kind: "fuzzy",
  title: "Fuzzy Match",
  description: "Нечёткое сведение записей (Jaro-Winkler / Levenshtein)",
  category: "Объединение",
  inputs: ["left", "right"],
  outputs: ["out"],
  needsInputColumns: true,
  createData: () => ({
    kind: "fuzzy",
    label: "Fuzzy Match",
    leftColumn: "",
    rightColumn: "",
    algorithm: "jaro_winkler",
    threshold: 0.85,
    keepBestOnly: true,
    rightSuffix: "_right",
  }),
  compile: (data, ctx) => {
    const leftCte = ctx.inputs.left!;
    const rightCte = ctx.inputs.right!;

    if (!data.leftColumn.trim() || !data.rightColumn.trim()) {
      throw new Error(
        `Нода "${data.label}": выберите колонки для нечёткого сопоставления`,
      );
    }

    const lExpr = `CAST(l.${escapeIdentifier(data.leftColumn)} AS VARCHAR)`;
    const rExpr = `CAST(r.${escapeIdentifier(data.rightColumn)} AS VARCHAR)`;

    const scoreExpr =
      data.algorithm === "jaro_winkler"
        ? `jaro_winkler_similarity(${lExpr}, ${rExpr})`
        : `(1.0 - levenshtein(${lExpr}, ${rExpr})::DOUBLE / GREATEST(length(${lExpr}), length(${rExpr}), 1))`;

    const leftCols = new Set(ctx.inputColumns.left ?? []);
    const rightCols = ctx.inputColumns.right ?? [];
    const suffix = data.rightSuffix || "_right";

    const rightSelects =
      rightCols.length > 0
        ? rightCols.map((col) => {
            const id = escapeIdentifier(col);
            return leftCols.has(col)
              ? `r.${id} AS ${escapeIdentifier(`${col}${suffix}`)}`
              : `r.${id}`;
          })
        : ["r.*"];

    const threshold = Number.isFinite(data.threshold) ? data.threshold : 0.85;
    const qualify = data.keepBestOnly
      ? ` QUALIFY ROW_NUMBER() OVER (PARTITION BY l.__sift_lid ORDER BY "match_score" DESC) = 1`
      : "";

    const cteA = `${ctx.cteName}_a`;
    const cteB = `${ctx.cteName}_b`;

    return {
      ctes: [
        {
          name: cteA,
          sql: `SELECT *, ROW_NUMBER() OVER () AS __sift_lid FROM ${leftCte}`,
        },
        {
          name: cteB,
          sql: `SELECT l.*, ${rightSelects.join(", ")}, ${scoreExpr} AS "match_score" FROM ${cteA} l JOIN ${rightCte} r ON ${scoreExpr} >= ${threshold}${qualify}`,
        },
        {
          name: ctx.cteName,
          sql: `SELECT * EXCLUDE (__sift_lid) FROM ${cteB}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    `${data.algorithm} >= ${Number(data.threshold).toFixed(2)}`,
});
