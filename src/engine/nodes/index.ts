import type { NodeKind, PipelineNodeData } from "../types";
import { aggregateNodeDef } from "./aggregate";
import { castNodeDef } from "./cast";
import { cleanNodeDef } from "./clean";
import { deduplicateNodeDef } from "./deduplicate";
import { filterNodeDef } from "./filter";
import { formulaNodeDef } from "./formula";
import { joinNodeDef } from "./join";
import { selectNodeDef } from "./select";
import { sourceNodeDef } from "./source";
import type {
  AnyNodeDefinition,
  CompileContext,
  CompiledNode,
  NodeDefinition,
  NodeRegistry,
} from "./types";
import { unionNodeDef } from "./union";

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
  select: selectNodeDef,
  cast: castNodeDef,
  formula: formulaNodeDef,
  deduplicate: deduplicateNodeDef,
  aggregate: aggregateNodeDef,
  join: joinNodeDef,
  union: unionNodeDef,
};

export function getNodeDefinition<K extends NodeKind>(
  kind: K,
): NodeDefinition<Extract<PipelineNodeData, { kind: K }>> {
  const def = NODE_REGISTRY[kind];
  if (!def) {
    throw new Error(`Неизвестный тип ноды: "${kind}"`);
  }
  return def;
}

export function compileNode(
  data: PipelineNodeData,
  ctx: CompileContext,
): CompiledNode {
  const def = getNodeDefinition(data.kind) as NodeDefinition<PipelineNodeData>;
  return def.compile(data, ctx);
}

export function summarizeNode(data: PipelineNodeData): string {
  const def = getNodeDefinition(data.kind) as NodeDefinition<PipelineNodeData>;
  return def.summary(data);
}

export function getAllNodeDefinitions(): AnyNodeDefinition[] {
  return Object.values(NODE_REGISTRY);
}

export function isRegisteredKind(kind: string): kind is NodeKind {
  return Object.prototype.hasOwnProperty.call(NODE_REGISTRY, kind);
}
