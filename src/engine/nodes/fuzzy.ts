import {
  buildRightSelects,
  escapeIdentifier,
  makeUniqueColumnName,
} from "../sql-utils";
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

    const leftCols = ctx.inputColumns.left ?? [];
    const rightCols = ctx.inputColumns.right ?? [];
    const suffix = data.rightSuffix.trim() || "_right";

    const allInputLower = new Set(
      [...leftCols, ...rightCols].map((c) => c.toLowerCase()),
    );
    const lidCol = makeUniqueColumnName("__sift_lid", allInputLower);
    const lidId = escapeIdentifier(lidCol);

    let rightSelects: string[];
    let usedLower: Set<string>;
    if (rightCols.length > 0) {
      const built = buildRightSelects(leftCols, rightCols, suffix, [lidCol]);
      rightSelects = built.selects;
      usedLower = built.usedLower;
    } else {
      usedLower = new Set(
        [...leftCols, lidCol].map((c) => c.toLowerCase()),
      );
      if (usedLower.has(data.rightColumn.toLowerCase())) {
        const keyAlias = makeUniqueColumnName(
          data.rightColumn,
          usedLower,
          suffix,
        );
        const rightKeyId = escapeIdentifier(data.rightColumn);
        rightSelects = [
          `r.* EXCLUDE (${rightKeyId})`,
          `r.${rightKeyId} AS ${escapeIdentifier(keyAlias)}`,
        ];
      } else {
        rightSelects = ["r.*"];
      }
    }

    const matchScoreCol = makeUniqueColumnName("match_score", usedLower);
    const matchScoreId = escapeIdentifier(matchScoreCol);

    const threshold = Number.isFinite(data.threshold) ? data.threshold : 0.85;
    const onCondition =
      data.algorithm === "levenshtein" && threshold > 0
        ? `ABS(length(${lExpr}) - length(${rExpr})) <= (1.0 - ${threshold}) * GREATEST(length(${lExpr}), length(${rExpr}), 1) AND ${scoreExpr} >= ${threshold}`
        : `${scoreExpr} >= ${threshold}`;

    const qualify = data.keepBestOnly
      ? ` QUALIFY ROW_NUMBER() OVER (PARTITION BY l.${lidId} ORDER BY ${scoreExpr} DESC) = 1`
      : "";

    const cteA = `${ctx.cteName}_a`;
    const cteB = `${ctx.cteName}_b`;

    return {
      ctes: [
        {
          name: cteA,
          sql: `SELECT *, ROW_NUMBER() OVER () AS ${lidId} FROM ${leftCte}`,
        },
        {
          name: cteB,
          sql: `SELECT l.*, ${rightSelects.join(", ")}, ${scoreExpr} AS ${matchScoreId} FROM ${cteA} l JOIN ${rightCte} r ON ${onCondition}${qualify}`,
        },
        {
          name: ctx.cteName,
          sql: `SELECT * EXCLUDE (${lidId}) FROM ${cteB}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => {
    const t = Number(data.threshold);
    return `${data.algorithm} >= ${Number.isFinite(t) ? t.toFixed(2) : "0.85"}`;
  },
});
