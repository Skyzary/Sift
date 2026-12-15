import { escapeIdentifier } from "../sql-utils";
import type { LinkTypeNodeData } from "../types";
import { defineNode } from "./types";

export const linkTypeNodeDef = defineNode<LinkTypeNodeData>({
  kind: "linkType",
  title: "Link Type",
  description: "Маппинг таблицы связей M:N в Онтологию",
  category: "Онтология",
  inputs: ["in"],
  outputs: [],
  createData: () => ({
    kind: "linkType",
    label: "Link Type",
    name: "",
    sourceObjectType: "",
    sourceKey: "",
    targetObjectType: "",
    targetKey: "",
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    if (
      !data.name.trim() ||
      !data.sourceObjectType.trim() ||
      !data.sourceKey.trim() ||
      !data.targetObjectType.trim() ||
      !data.targetKey.trim()
    ) {
      throw new Error(
        `Нода "${data.label}": заполните имя связи, типы объектов и ключи`,
      );
    }

    const cols = Array.from(
      new Set([data.sourceKey.trim(), data.targetKey.trim()]),
    )
      .map(escapeIdentifier)
      .join(", ");

    return {
      ctes: [{ name: ctx.cteName, sql: `SELECT DISTINCT ${cols} FROM ${parent}` }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    data.name && data.sourceObjectType && data.targetObjectType
      ? `${data.sourceObjectType} ↔ ${data.targetObjectType}`
      : "Не настроен",
});
