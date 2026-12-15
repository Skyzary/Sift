import type { Edge, Node } from "@xyflow/react";
import { wouldCreateCycle } from "@/engine/dag";
import { getNodeDefinition } from "@/engine/nodes";
import type { PipelineNodeData } from "@/engine/types";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";
import type {
  DslDiagnostic,
  EdgeChainStmtAst,
  NodeDeclStmtAst,
  StatementAst,
} from "../ast";
import { resolveDslColor } from "../colors";
import { resolveNodeId } from "../id";
import { diagAt, type CompiledNodeMeta } from "./diagnostics";
import { buildNodeData } from "./node-compiler";

export function compileStatementBlock(
  statements: readonly StatementAst[],
  templateMap: ReadonlyMap<string, CustomNodeTemplate>,
  errors: DslDiagnostic[],
  opts?: { forbidSource?: boolean; contextName?: string },
): { orderedMeta: CompiledNodeMeta[]; edges: Edge[] } {
  const nodeDecls: NodeDeclStmtAst[] = [];
  const edgeChains: EdgeChainStmtAst[] = [];

  for (const stmt of statements) {
    if (stmt.type === "NodeDecl") {
      nodeDecls.push(stmt);
    } else if (stmt.type === "EdgeChain") {
      edgeChains.push(stmt);
    } else {
      errors.push(
        diagAt(
          `Вложенное объявление define "${stmt.ref.name}" внутри другого шаблона не поддерживается`,
          stmt.loc,
        ),
      );
    }
  }

  const metaByName = new Map<string, CompiledNodeMeta>();
  const metaById = new Map<string, CompiledNodeMeta>();
  const orderedMeta: CompiledNodeMeta[] = [];

  for (const decl of nodeDecls) {
    if (opts?.forbidSource && decl.kind === "source") {
      errors.push(
        diagAt(
          `Шаблон "${opts.contextName ?? ""}" не может содержать ноду source`,
          decl.loc,
        ),
      );
      continue;
    }

    const id = resolveNodeId(decl.ref.name, decl.ref.quoted);

    if (metaByName.has(decl.ref.name)) {
      errors.push(
        diagAt(`Дублирующееся имя ноды "${decl.ref.name}"`, decl.ref.loc),
      );
      continue;
    }
    if (metaById.has(id)) {
      errors.push(
        diagAt(
          `Конфликт идентификатора "${id}" для ноды "${decl.ref.name}"`,
          decl.ref.loc,
        ),
      );
      continue;
    }

    let data = buildNodeData(decl, id, errors, templateMap);
    if (decl.color) {
      const resolvedColor = resolveDslColor(decl.color.value);
      if (!resolvedColor) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": недопустимый цвет "${decl.color.value}" (используйте HEX, например #38bdf8, или имя: blue, purple, green, amber, pink, red)`,
            decl.color.loc,
          ),
        );
      } else {
        data = { ...data, color: resolvedColor };
      }
    }
    const node: Node<PipelineNodeData> = {
      id,
      type: data.kind,
      position: { x: 0, y: 0 },
      data,
    };
    const meta: CompiledNodeMeta = { node, loc: decl.loc };
    metaByName.set(decl.ref.name, meta);
    metaById.set(id, meta);
    orderedMeta.push(meta);
  }

  const edges: Edge[] = [];
  const occupiedTargetPorts = new Set<string>();

  for (const chain of edgeChains) {
    const { endpoints } = chain;
    for (let i = 0; i < endpoints.length - 1; i += 1) {
      const srcEp = endpoints[i];
      const dstEp = endpoints[i + 1];

      const srcMeta =
        metaByName.get(srcEp.ref.name) ??
        metaById.get(resolveNodeId(srcEp.ref.name, srcEp.ref.quoted));
      const dstMeta =
        metaByName.get(dstEp.ref.name) ??
        metaById.get(resolveNodeId(dstEp.ref.name, dstEp.ref.quoted));

      if (!srcMeta) {
        errors.push(
          diagAt(
            `Неизвестная нода "${srcEp.ref.name}" в описании связи`,
            srcEp.ref.loc,
          ),
        );
      }
      if (!dstMeta) {
        errors.push(
          diagAt(
            `Неизвестная нода "${dstEp.ref.name}" в описании связи`,
            dstEp.ref.loc,
          ),
        );
      }
      if (!srcMeta || !dstMeta) {
        continue;
      }

      const srcDef = getNodeDefinition(srcMeta.node.data.kind);
      const dstDef = getNodeDefinition(dstMeta.node.data.kind);

      if (srcDef.outputs.length === 0) {
        errors.push(
          diagAt(
            `Нода "${srcEp.ref.name}" (${srcDef.title}) не имеет выходных портов`,
            srcEp.loc,
          ),
        );
        continue;
      }

      let sourceHandle = srcDef.outputs[0];
      if (srcEp.port !== null) {
        const isMiddle = i > 0;
        if (srcDef.outputs.includes(srcEp.port)) {
          sourceHandle = srcEp.port;
        } else if (isMiddle && srcDef.inputs.includes(srcEp.port)) {
          sourceHandle = srcDef.outputs[0];
        } else {
          errors.push(
            diagAt(
              `Неизвестный выходной порт ".${srcEp.port}" у ноды "${srcEp.ref.name}" (доступны: ${srcDef.outputs.join(", ")})`,
              srcEp.portLoc ?? srcEp.loc,
            ),
          );
          continue;
        }
      }

      if (dstDef.inputs.length === 0) {
        errors.push(
          diagAt(
            `Нода "${dstEp.ref.name}" (${dstDef.title}) не имеет входных портов`,
            dstEp.loc,
          ),
        );
        continue;
      }

      let targetHandle = dstDef.inputs[0];
      if (dstEp.port !== null) {
        const isMiddle = i + 1 < endpoints.length - 1;
        if (dstDef.inputs.includes(dstEp.port)) {
          targetHandle = dstEp.port;
        } else if (isMiddle && dstDef.outputs.includes(dstEp.port)) {
          targetHandle = dstDef.inputs[0];
        } else {
          errors.push(
            diagAt(
              `Неизвестный входной порт ".${dstEp.port}" у ноды "${dstEp.ref.name}" (доступны: ${dstDef.inputs.join(", ")})`,
              dstEp.portLoc ?? dstEp.loc,
            ),
          );
          continue;
        }
      }

      const portKey = `${dstMeta.node.id}::${targetHandle}`;
      if (occupiedTargetPorts.has(portKey)) {
        errors.push(
          diagAt(
            `Входной порт "${targetHandle}" ноды "${dstEp.ref.name}" уже занят другой связью`,
            dstEp.loc,
          ),
        );
        continue;
      }

      if (wouldCreateCycle(edges, srcMeta.node.id, dstMeta.node.id)) {
        errors.push(
          diagAt(
            `Связь "${srcEp.ref.name}" -> "${dstEp.ref.name}" образует цикл в графе`,
            dstEp.loc,
          ),
        );
        continue;
      }

      occupiedTargetPorts.add(portKey);
      edges.push({
        id: `edge-${srcMeta.node.id}-${sourceHandle}-${dstMeta.node.id}-${targetHandle}`,
        source: srcMeta.node.id,
        target: dstMeta.node.id,
        sourceHandle,
        targetHandle,
      });
    }
  }

  return { orderedMeta, edges };
}
