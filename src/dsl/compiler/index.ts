import type { Node } from "@xyflow/react";
import type { PipelineNodeData } from "@/engine/types";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";
import type {
  DefineTemplateStmtAst,
  DslDiagnostic,
  StatementAst,
} from "../ast";
import { parseDsl } from "../parser";
import { compileStatementBlock } from "./block-compiler";
import { compileTemplateDefinition } from "./custom-nodes";
import {
  diagAt,
  type CompileDslFailure,
  type CompileDslResult,
  type CompileDslSuccess,
} from "./diagnostics";
import {
  positionCompiledNodes,
  validateCompiledGraph,
} from "./layout-positions";

export type { CompileDslFailure, CompileDslResult, CompileDslSuccess };

export function compileDslToGraph(
  source: string,
  existingNodes?: Node<PipelineNodeData>[],
  externalTemplates?: readonly CustomNodeTemplate[],
): CompileDslResult {
  const parsed = parseDsl(source);
  if (!parsed.ok) {
    return {
      ok: false,
      nodes: [],
      edges: [],
      definedTemplates: [],
      errors: parsed.errors,
    };
  }

  const errors: DslDiagnostic[] = [];
  const defineStmts: DefineTemplateStmtAst[] = [];
  const topStatements: StatementAst[] = [];

  for (const stmt of parsed.ast.statements) {
    if (stmt.type === "DefineTemplate") {
      defineStmts.push(stmt);
    } else {
      topStatements.push(stmt);
    }
  }

  // 1. Seed template map from external library, then compile local define blocks
  const templateMap = new Map<string, CustomNodeTemplate>();
  if (externalTemplates) {
    for (const tpl of externalTemplates) {
      templateMap.set(tpl.name, tpl);
    }
  }

  const localDefinedNames = new Set<string>();
  const definedTemplates: CustomNodeTemplate[] = [];
  for (const defStmt of defineStmts) {
    if (localDefinedNames.has(defStmt.ref.name)) {
      errors.push(
        diagAt(
          `Дублирующееся объявление кастомной ноды "${defStmt.ref.name}"`,
          defStmt.ref.loc,
        ),
      );
      continue;
    }
    localDefinedNames.add(defStmt.ref.name);
    const compiledTpl = compileTemplateDefinition(
      defStmt,
      templateMap,
      errors,
      compileStatementBlock,
    );
    if (compiledTpl) {
      templateMap.set(compiledTpl.name, compiledTpl);
      definedTemplates.push(compiledTpl);
    }
  }

  // 2. Compile top-level nodes and edges
  const { orderedMeta, edges } = compileStatementBlock(
    topStatements,
    templateMap,
    errors,
  );

  if (errors.length > 0) {
    return {
      ok: false,
      nodes: [],
      edges: [],
      definedTemplates: [],
      errors,
    };
  }

  // 3. Position nodes: preserve existing positions, auto-layout new nodes
  const finalNodes = positionCompiledNodes(orderedMeta, edges, existingNodes);

  // 4. Validate final graph with SerializedGraphSchema
  const schemaErrors = validateCompiledGraph(
    finalNodes,
    edges,
    orderedMeta,
    parsed.ast.loc,
  );
  if (schemaErrors.length > 0) {
    return {
      ok: false,
      nodes: [],
      edges: [],
      definedTemplates: [],
      errors: schemaErrors,
    };
  }

  return {
    ok: true,
    nodes: finalNodes,
    edges,
    definedTemplates,
    errors: [],
  };
}
