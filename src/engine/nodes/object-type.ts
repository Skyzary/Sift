import { escapeIdentifier } from "../sql-utils";
import type { ObjectTypeNodeData } from "../types";
import { defineNode } from "./types";

export const objectTypeNodeDef = defineNode<ObjectTypeNodeData>({
  kind: "objectType",
  title: "Object Type",
  description: "Маппинг датасета в тип объектов Онтологии",
  category: "Онтология",
  inputs: ["in"],
  outputs: [],
  createData: () => ({
    kind: "objectType",
    label: "Object Type",
    name: "",
    primaryKey: "",
    titleColumn: "",
    properties: [],
    links: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const typeName = data.name.trim();
    const pk = data.primaryKey.trim();

    if (!typeName || !pk) {
      throw new Error(
        `Нода "${data.label}": укажите имя Object Type и Primary Key`,
      );
    }

    const colSet = new Set<string>([pk]);
    if (data.titleColumn.trim()) {
      colSet.add(data.titleColumn.trim());
    }
    for (const prop of data.properties) {
      if (prop.trim()) {
        colSet.add(prop.trim());
      }
    }
    for (const link of data.links) {
      if (link.foreignKey.trim()) {
        colSet.add(link.foreignKey.trim());
      }
    }

    const colsSql = Array.from(colSet).map(escapeIdentifier).join(", ");
    const pkSql = escapeIdentifier(pk);

    return {
      ctes: [
        {
          name: ctx.cteName,
          sql: `SELECT DISTINCT ON (${pkSql}) ${colsSql} FROM ${parent} WHERE ${pkSql} IS NOT NULL ORDER BY ${pkSql}`,
        },
      ],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    data.name ? `${data.name} (PK: ${data.primaryKey || "?"})` : "Не настроен",
});
