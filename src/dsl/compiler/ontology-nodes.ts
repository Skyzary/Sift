import { getNodeDefinition } from "@/engine/nodes";
import type { LinkTypeNodeData, ObjectTypeNodeData } from "@/engine/types";
import type { LinkTypeNodeDeclAst, ObjectTypeNodeDeclAst } from "../ast";

export function buildObjectTypeNodeData(
  decl: ObjectTypeNodeDeclAst,
  nodeId: string,
): ObjectTypeNodeData {
  const base: ObjectTypeNodeData = getNodeDefinition("objectType").createData();
  let name = decl.ref.name;
  let primaryKey = base.primaryKey;
  let titleColumn = base.titleColumn;
  const properties: string[] = [];
  const links: ObjectTypeNodeData["links"] = [];

  for (const entry of decl.entries) {
    switch (entry.kind) {
      case "name":
        name = entry.value;
        break;
      case "pk":
        primaryKey = entry.column;
        break;
      case "title":
        titleColumn = entry.column;
        break;
      case "properties":
        properties.push(...entry.columns);
        break;
      case "link":
        links.push({
          id: `${nodeId}__link_${links.length}`,
          name: entry.name,
          foreignKey: entry.foreignKey,
          targetObjectType: entry.targetObjectType,
        });
        break;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    name,
    primaryKey,
    titleColumn,
    properties,
    links,
  };
}

export function buildLinkTypeNodeData(
  decl: LinkTypeNodeDeclAst,
): LinkTypeNodeData {
  const base: LinkTypeNodeData = getNodeDefinition("linkType").createData();
  let name = decl.ref.name;
  let sourceObjectType = base.sourceObjectType;
  let sourceKey = base.sourceKey;
  let targetObjectType = base.targetObjectType;
  let targetKey = base.targetKey;

  for (const entry of decl.entries) {
    switch (entry.kind) {
      case "name":
        name = entry.value;
        break;
      case "from":
        sourceObjectType = entry.objectType;
        sourceKey = entry.key;
        break;
      case "to":
        targetObjectType = entry.objectType;
        targetKey = entry.key;
        break;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    name,
    sourceObjectType,
    sourceKey,
    targetObjectType,
    targetKey,
  };
}
