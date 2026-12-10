import { escapeIdentifier } from "../sql-utils";
import type { JoinNodeData, JoinType } from "../types";
import { defineNode } from "./types";

const JOIN_SQL_KEYWORDS: Record<JoinType, string> = {
  INNER: "INNER JOIN",
  LEFT: "LEFT JOIN",
  RIGHT: "RIGHT JOIN",
  FULL: "FULL OUTER JOIN",
  SEMI: "SEMI JOIN",
  ANTI: "ANTI JOIN",
};

function pluralizeKeys(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} ключ`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} ключа`;
  }
  return `${count} ключей`;
}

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

    if (
      !Object.prototype.hasOwnProperty.call(JOIN_SQL_KEYWORDS, data.joinType)
    ) {
      throw new Error(
        `Нода "${data.label}": неподдерживаемый тип соединения "${String(data.joinType)}"`,
      );
    }
    const joinKeyword = JOIN_SQL_KEYWORDS[data.joinType];

    const hasIncompleteKey = data.keys.some(
      (k) => (k.left.trim().length === 0) !== (k.right.trim().length === 0),
    );
    if (hasIncompleteKey) {
      throw new Error(
        `Нода "${data.label}": заполните обе колонки (left и right) для каждой пары ключей Join`,
      );
    }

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
            sql: `SELECT l.* FROM ${leftCte} l ${joinKeyword} ${rightCte} r ON ${onClause}`,
          },
        ],
        outputs: { out: ctx.cteName },
      };
    }

    const leftCols = ctx.inputColumns.left ?? [];
    const rightCols = ctx.inputColumns.right ?? [];
    const suffix = data.rightSuffix.trim() || "_right";

    const usedLower = new Set(leftCols.map((c) => c.toLowerCase()));
    const needsAlias = new Set<number>();

    rightCols.forEach((col, idx) => {
      const lower = col.toLowerCase();
      if (usedLower.has(lower)) {
        needsAlias.add(idx);
      } else {
        usedLower.add(lower);
      }
    });

    const rightSelects =
      rightCols.length > 0
        ? rightCols.map((col, idx) => {
            const id = escapeIdentifier(col);
            if (!needsAlias.has(idx)) {
              return `r.${id}`;
            }
            let alias = `${col}${suffix}`;
            let counter = 2;
            while (usedLower.has(alias.toLowerCase())) {
              alias = `${col}${suffix}_${counter}`;
              counter += 1;
            }
            usedLower.add(alias.toLowerCase());
            return `r.${id} AS ${escapeIdentifier(alias)}`;
          })
        : ["r.*"];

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
  summary: (data) => {
    const validCount = data.keys.filter(
      (k) => k.left.trim().length > 0 && k.right.trim().length > 0,
    ).length;
    return `${data.joinType} (${pluralizeKeys(validCount)})`;
  },
});
