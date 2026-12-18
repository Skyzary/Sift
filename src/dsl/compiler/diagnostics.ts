import type { Edge, Node } from "@xyflow/react";
import type { PipelineNodeData } from "@/engine/types";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";
import type { DslDiagnostic, SourceLocation } from "../ast";

export interface CompileDslSuccess {
  ok: true;
  nodes: Node<PipelineNodeData>[];
  edges: Edge[];
  definedTemplates: CustomNodeTemplate[];
  errors: [];
}

export interface CompileDslFailure {
  ok: false;
  nodes: [];
  edges: [];
  definedTemplates: [];
  errors: DslDiagnostic[];
}

export type CompileDslResult = CompileDslSuccess | CompileDslFailure;

export interface CompiledNodeMeta {
  node: Node<PipelineNodeData>;
  loc: SourceLocation;
}

export function diagAt(message: string, loc: SourceLocation): DslDiagnostic {
  return {
    message,
    line: loc.start.line,
    column: loc.start.column,
    offset: loc.start.offset,
    endLine: loc.end.line,
    endColumn: loc.end.column,
    endOffset: loc.end.offset,
  };
}
