import { getNodeDefinition } from "@/engine/nodes";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import type { GraphEdge, GraphNode } from "@/engine/types";
import type { ColumnSchema } from "./dataset-service";
import { PipelineQueryError, type PipelineService } from "./pipeline-service";

export interface PipelineRuntimeIssue {
  stage: "source" | "sql" | "runtime";
  nodeId: string;
  nodeLabel: string;
  nodeKind: string;
  outputHandle?: string;
  message: string;
  sql?: string;
  inputSchemas?: Record<string, ColumnSchema[]>;
}

export interface PipelineVerificationResult {
  ok: boolean;
  checkedNodes: number;
  runtimeChecked: boolean;
  issues: PipelineRuntimeIssue[];
}

export interface VerifyPipelineOptions {
  availableFiles?: ReadonlySet<string>;
  pipelineService?: Pick<PipelineService, "getNodePreview" | "getInputSchemas">;
}

function getTopologicalOrder(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
): GraphNode[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();

  for (const node of nodes) {
    inDegree.set(node.id, 0);
    outgoing.set(node.id, []);
  }

  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    outgoing.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const node of nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
    }
  }

  const ordered: GraphNode[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const node = nodeMap.get(id);
    if (node) {
      ordered.push(node);
    }
    for (const nextId of outgoing.get(id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        queue.push(nextId);
      }
    }
  }

  // Include any remaining nodes if graph has disconnected cycles
  if (ordered.length < nodes.length) {
    const seen = new Set(ordered.map((n) => n.id));
    for (const node of nodes) {
      if (!seen.has(node.id)) {
        ordered.push(node);
      }
    }
  }

  return ordered;
}

function hasFailedAncestor(
  nodeId: string,
  incomingMap: ReadonlyMap<string, string[]>,
  failedNodeIds: ReadonlySet<string>,
): boolean {
  const stack = [...(incomingMap.get(nodeId) ?? [])];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    if (failedNodeIds.has(cur)) return true;
    for (const parent of incomingMap.get(cur) ?? []) {
      stack.push(parent);
    }
  }
  return false;
}

/**
 * Verifies a compiled Sift pipeline:
 * 1. Source file existence (when project has uploaded datasets).
 * 2. Node connectivity & SQL compilation (compilePipelineToSql).
 * 3. Live DuckDB + Custom JS execution (via PipelineService.getNodePreview with LIMIT 1)
 *    when datasets are available in the project.
 */
export async function verifyCompiledPipeline(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: VerifyPipelineOptions = {},
): Promise<PipelineVerificationResult> {
  if (nodes.length === 0) {
    return { ok: true, checkedNodes: 0, runtimeChecked: false, issues: [] };
  }

  const ordered = getTopologicalOrder(nodes, edges);
  const incomingParents = new Map<string, string[]>();
  const incomingEdgesByTarget = new Map<string, GraphEdge[]>();

  for (const edge of edges) {
    const parents = incomingParents.get(edge.target) ?? [];
    parents.push(edge.source);
    incomingParents.set(edge.target, parents);

    const list = incomingEdgesByTarget.get(edge.target) ?? [];
    list.push(edge);
    incomingEdgesByTarget.set(edge.target, list);
  }

  const availableFiles = options.availableFiles;
  const hasRealFiles = Boolean(availableFiles && availableFiles.size > 0);
  const canRunRuntime = Boolean(options.pipelineService && hasRealFiles);

  const issues: PipelineRuntimeIssue[] = [];
  const failedNodeIds = new Set<string>();
  const schemaCache = new Map<string, ColumnSchema[]>();
  let checkedNodes = 0;

  for (const node of ordered) {
    if (hasFailedAncestor(node.id, incomingParents, failedNodeIds)) {
      continue;
    }

    checkedNodes += 1;
    const def = getNodeDefinition(node.data.kind);

    // 1. Verify source file exists when datasets are loaded in project
    if (node.data.kind === "source") {
      if (
        hasRealFiles &&
        availableFiles &&
        !availableFiles.has(node.data.fileName)
      ) {
        failedNodeIds.add(node.id);
        issues.push({
          stage: "source",
          nodeId: node.id,
          nodeLabel: node.data.label,
          nodeKind: node.data.kind,
          message: `Файл "${node.data.fileName}" не найден в проекте. Доступные файлы: ${Array.from(
            availableFiles,
          )
            .sort((a, b) => a.localeCompare(b))
            .join(", ")}`,
        });
        continue;
      }
    }

    // 2. Verify required input ports are connected
    if (def.inputs.length > 0) {
      const incoming = incomingEdgesByTarget.get(node.id) ?? [];
      const connectedHandles = new Set<string>();
      for (const edge of incoming) {
        connectedHandles.add(edge.targetHandle ?? def.inputs[0] ?? "in");
      }
      const missingHandles = def.inputs.filter((h) => !connectedHandles.has(h));
      if (missingHandles.length > 0) {
        failedNodeIds.add(node.id);
        issues.push({
          stage: "sql",
          nodeId: node.id,
          nodeLabel: node.data.label,
          nodeKind: node.data.kind,
          message: `Нода "${node.data.label}" (${node.data.kind}): не подключены обязательные входы: ${missingHandles
            .map((h) => `.${h}`)
            .join(", ")}`,
        });
        continue;
      }
    }

    const outputsToCheck: (string | undefined)[] =
      def.outputs.length > 0 ? def.outputs : [undefined];

    // 3. Full DuckDB + Custom JS execution when real datasets exist
    if (canRunRuntime && options.pipelineService) {
      let nodeFailed = false;
      for (const outputHandle of outputsToCheck) {
        try {
          await options.pipelineService.getNodePreview(
            nodes,
            edges,
            node.id,
            1,
            outputHandle,
            schemaCache,
          );
        } catch (error: unknown) {
          nodeFailed = true;
          let inputSchemas: Record<string, ColumnSchema[]> | undefined;
          try {
            inputSchemas = await options.pipelineService.getInputSchemas(
              nodes,
              edges,
              node.id,
              schemaCache,
            );
          } catch {
            // Best-effort input schema collection
          }

          if (error instanceof PipelineQueryError) {
            issues.push({
              stage: "runtime",
              nodeId: node.id,
              nodeLabel: node.data.label,
              nodeKind: node.data.kind,
              outputHandle,
              message: error.message,
              sql: error.sql,
              inputSchemas,
            });
          } else {
            issues.push({
              stage: "sql",
              nodeId: node.id,
              nodeLabel: node.data.label,
              nodeKind: node.data.kind,
              outputHandle,
              message: error instanceof Error ? error.message : String(error),
              inputSchemas,
            });
          }
          break;
        }
      }

      if (nodeFailed) {
        failedNodeIds.add(node.id);
      }
    } else if (node.data.kind !== "customJs") {
      // 4. Dry-run SQL compilation check (when no files are loaded yet)
      let nodeFailed = false;
      for (const outputHandle of outputsToCheck) {
        try {
          compilePipelineToSql(nodes, edges, node.id, { outputHandle });
        } catch (error: unknown) {
          const msg = error instanceof Error ? error.message : String(error);
          // Skip false positives for nodes that require live DuckDB column discovery
          if (def.needsInputColumns) {
            continue;
          }
          nodeFailed = true;
          issues.push({
            stage: "sql",
            nodeId: node.id,
            nodeLabel: node.data.label,
            nodeKind: node.data.kind,
            outputHandle,
            message: msg,
          });
          break;
        }
      }
      if (nodeFailed) {
        failedNodeIds.add(node.id);
      }
    }
  }

  return {
    ok: issues.length === 0,
    checkedNodes,
    runtimeChecked: canRunRuntime,
    issues,
  };
}
