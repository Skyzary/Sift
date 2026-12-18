import { getNodeDefinition } from "@/engine/nodes";
import { extractParamNamesFromNodes } from "@/engine/nodes/custom-node";
import type {
  CustomNodeData,
  CustomNodeParam,
  CustomNodeSubgraphEdge,
  CustomNodeSubgraphNode,
} from "@/engine/types";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";
import type {
  DefineTemplateStmtAst,
  DslDiagnostic,
  StatementAst,
  UseNodeDeclAst,
} from "../ast";
import { resolveNodeId } from "../id";
import { diagAt, type CompiledNodeMeta } from "./diagnostics";
import type { Edge } from "@xyflow/react";

export function buildCustomNodeData(
  decl: UseNodeDeclAst,
  errors: DslDiagnostic[],
  templateMap: ReadonlyMap<string, CustomNodeTemplate>,
): CustomNodeData {
  const base: CustomNodeData = getNodeDefinition("customNode").createData();
  const template = templateMap.get(decl.templateRef.name);
  if (!template) {
    errors.push(
      diagAt(
        `Неизвестная кастомная нода "${decl.templateRef.name}" — объявите её через define или сохраните шаблон`,
        decl.templateRef.loc,
      ),
    );
    return {
      ...base,
      label: decl.ref.name,
      templateName: decl.templateRef.name,
    };
  }

  const paramValues: Record<string, string> = {};
  const validParamNames = new Set(template.params.map((p) => p.name));
  for (const p of template.params) {
    paramValues[p.name] = p.defaultValue;
  }

  let positionalIndex = 0;
  for (const arg of decl.args) {
    if (arg.name === null) {
      const targetParam = template.params[positionalIndex];
      if (!targetParam) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": лишний позиционный аргумент для шаблона "${template.name}" (ожидается не более ${template.params.length})`,
            arg.loc,
          ),
        );
        continue;
      }
      paramValues[targetParam.name] = arg.value;
      positionalIndex += 1;
    } else {
      if (validParamNames.size > 0 && !validParamNames.has(arg.name)) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": неизвестный параметр "${arg.name}" для шаблона "${template.name}" (доступны: ${Array.from(validParamNames).join(", ")})`,
            arg.loc,
          ),
        );
        continue;
      }
      paramValues[arg.name] = arg.value;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    templateName: template.name,
    description: template.description,
    params: template.params.map((p) => ({ ...p })),
    paramValues,
    nodes: structuredClone(template.nodes),
    edges: structuredClone(template.edges),
    entryNodeId: template.entryNodeId,
    exitNodeId: template.exitNodeId,
    ...(template.exitOutputHandle
      ? { exitOutputHandle: template.exitOutputHandle }
      : {}),
  };
}

export type StatementBlockCompiler = (
  statements: readonly StatementAst[],
  templateMap: ReadonlyMap<string, CustomNodeTemplate>,
  errors: DslDiagnostic[],
  opts?: { forbidSource?: boolean; contextName?: string },
) => { orderedMeta: CompiledNodeMeta[]; edges: Edge[] };

export function compileTemplateDefinition(
  defStmt: DefineTemplateStmtAst,
  templateMap: ReadonlyMap<string, CustomNodeTemplate>,
  errors: DslDiagnostic[],
  compileBlock: StatementBlockCompiler,
): CustomNodeTemplate | null {
  const { orderedMeta, edges } = compileBlock(
    defStmt.statements,
    templateMap,
    errors,
    { forbidSource: true, contextName: defStmt.ref.name },
  );

  if (orderedMeta.length === 0) {
    errors.push(
      diagAt(
        `Шаблон кастомной ноды "${defStmt.ref.name}" должен содержать хотя бы одну ноду`,
        defStmt.loc,
      ),
    );
    return null;
  }

  const subNodes: CustomNodeSubgraphNode[] = orderedMeta.map((m) => ({
    id: m.node.id,
    data: m.node.data,
  }));
  const subEdges: CustomNodeSubgraphEdge[] = edges.map((e) => ({
    source: e.source,
    target: e.target,
    ...(e.sourceHandle !== undefined ? { sourceHandle: e.sourceHandle } : {}),
    ...(e.targetHandle !== undefined ? { targetHandle: e.targetHandle } : {}),
  }));

  const inDegree = new Map<string, number>();
  const outDegree = new Map<string, number>();
  for (const n of subNodes) {
    inDegree.set(n.id, 0);
    outDegree.set(n.id, 0);
  }
  for (const e of subEdges) {
    outDegree.set(e.source, (outDegree.get(e.source) ?? 0) + 1);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  const entryNode =
    subNodes.find((n) => (inDegree.get(n.id) ?? 0) === 0) ?? subNodes[0];
  const exitCandidates = subNodes.filter(
    (n) => (outDegree.get(n.id) ?? 0) === 0,
  );
  const exitNode =
    exitCandidates[exitCandidates.length - 1] ?? subNodes[subNodes.length - 1];

  const paramMap = new Map<string, CustomNodeParam>();
  for (const p of defStmt.params) {
    if (paramMap.has(p.name)) {
      errors.push(
        diagAt(
          `Дублирующийся параметр "${p.name}" в шаблоне "${defStmt.ref.name}"`,
          p.loc,
        ),
      );
      continue;
    }
    paramMap.set(p.name, { name: p.name, defaultValue: p.defaultValue });
  }
  for (const detected of extractParamNamesFromNodes(subNodes)) {
    if (!paramMap.has(detected)) {
      paramMap.set(detected, { name: detected, defaultValue: "" });
    }
  }

  return {
    id: `tpl-${resolveNodeId(defStmt.ref.name, defStmt.ref.quoted)}`,
    name: defStmt.ref.name,
    description: "",
    params: Array.from(paramMap.values()),
    nodes: subNodes,
    edges: subEdges,
    entryNodeId: entryNode.id,
    exitNodeId: exitNode.id,
    updatedAt: 0,
  };
}
