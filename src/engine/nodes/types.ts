import type { NodeKind, PipelineNodeData } from "../types";

export type NodeCategory =
  | "Источники"
  | "Базовые"
  | "Объединение"
  | "Продвинутые"
  | "Онтология"
  | "Кастомные";

export interface CompileContext {
  cteName: string;
  inputs: Record<string, string | undefined>;
  inputColumns: Record<string, string[] | undefined>;
  inputColumnTypes?: Record<string, Record<string, string> | undefined>;
  materializedFile?: string;
}

export interface CompiledNode {
  ctes: { name: string; sql: string }[];
  outputs: Record<string, string>;
}

export interface NodeDefinition<D extends PipelineNodeData = PipelineNodeData> {
  kind: D["kind"];
  title: string;
  description: string;
  category: NodeCategory;
  inputs: string[];
  outputs: string[];
  needsInputColumns?: boolean;
  createData: () => D;
  compile: (data: D, ctx: CompileContext) => CompiledNode;
  summary: (data: D) => string;
}

export type RegisteredKind = PipelineNodeData["kind"];

export type AnyNodeDefinition = {
  [K in RegisteredKind]: NodeDefinition<Extract<PipelineNodeData, { kind: K }>>;
}[RegisteredKind];

export type NodeRegistry = {
  [K in NodeKind]: NodeDefinition<Extract<PipelineNodeData, { kind: K }>>;
};

export function defineNode<D extends PipelineNodeData>(
  def: NodeDefinition<D>,
): NodeDefinition<D> {
  return def;
}
