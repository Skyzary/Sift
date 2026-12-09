import { escapeIdentifier } from "../sql-utils";
import type { JoinNodeData } from "../types";
import { defineNode } from "./types";

export const joinNodeDef = defineNode<JoinNodeData>({
  kind: "join",
  title: "Join",
  description: "Слияние двух потоков по ключам",
  category: "Объединение",
  inputs: ["left", "right"],
  outputs: ["out"],
  needsInputColumns: true,
  createData: () => ({
    kind: "join",
    label: "Join",
    joinType: "INNER",
    keys: [],
    rightSuffix: "_right",
  }),
  compile: (data, ctx) => {
    const leftCte = ctx.inputs.left!;
    const rightCte = ctx.inputs.right!;

    const validKeys = data.keys.filter(
      (k) => k.left.trim().length > 0 && k.right.trim().length > 0,
    );
    if (validKeys.length === 0) {
      throw new Error(
        `Нода "${data.label}": выберите хотя бы одну пару ключей для Join`,
      );
    }

    const onClause = validKeys
      .map(
        (k) =>
          `l.${escapeIdentifier(k.left)} = r.${escapeIdentifier(k.right)}`,
      )
      .join(" AND ");

    if (data.joinType === "SEMI" || data.joinType === "ANTI") {
      return {
        ctes: [
          {
            name: ctx.cteName,
            sql: `SELECT l.* FROM ${leftCte} l ${data.joinType} JOIN ${rightCte} r ON ${onClause}`,
          },
        ],
        outputs: { out: ctx.cteName },
      };
    }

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

    const joinKeyword =
      data.joinType === "FULL" ? "FULL OUTER JOIN" : `${data.joinType} JOIN`;

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT l.*, ${rightSelects.join(", ")} FROM ${leftCte} l ${joinKeyword} ${rightCte} r ON ${onClause}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => `${data.joinType} (${data.keys.length} ключей)`,
});
