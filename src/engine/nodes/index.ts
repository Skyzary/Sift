import type { NodeKind, PipelineNodeData } from "../types";
import { cleanNodeDef } from "./clean";
import { filterNodeDef } from "./filter";
import { sourceNodeDef } from "./source";
import type { AnyNodeDefinition, NodeDefinition, NodeRegistry } from "./types";

export type {
  AnyNodeDefinition,
  CompileContext,
  CompiledNode,
  NodeCategory,
  NodeDefinition,
} from "./types";

export const NODE_REGISTRY: NodeRegistry = {
  source: sourceNodeDef,
  filter: filterNodeDef,
  clean: cleanNodeDef,
};

export function getNodeDefinition<K extends PipelineNodeData["kind"]>(
  kind: K,
): NodeDefinition<Extract<PipelineNodeData, { kind: K }>> {
  const def = NODE_REGISTRY[kind];
  if (!def) {
    throw new Error(`Неизвестный тип ноды: "${kind}"`);
  }
  return def as NodeDefinition<Extract<PipelineNodeData, { kind: K }>>;
}

export function getAllNodeDefinitions(): AnyNodeDefinition[] {
  return Object.values(NODE_REGISTRY).filter(
    (def): def is AnyNodeDefinition => Boolean(def),
  );
}

export function isRegisteredKind(kind: string): kind is NodeKind {
  return Object.prototype.hasOwnProperty.call(NODE_REGISTRY, kind);
}
