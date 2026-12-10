import {
  addEdge,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { create } from "zustand";
import { wouldCreateCycle } from "@/engine/dag";
import type {
  CleanNodeData,
  FilterNodeData,
  PipelineNodeData,
  SourceNodeData,
} from "@/engine/types";
import { getDataSetService, getPipelineService } from "@/services";
import type { ColumnSchema, DataSetService } from "@/services/dataset-service";
import type { PipelineService } from "@/services/pipeline-service";

const DEFAULT_PREVIEW_LIMIT = 500;
const SOURCE_NODE_START_X = 80;
const SOURCE_NODE_GAP_X = 260;
const SOURCE_NODE_START_Y = 120;

export type { SourceNodeData, FilterNodeData, CleanNodeData, PipelineNodeData };
export type PipelineNode = Node<PipelineNodeData>;

export type PipelineDataSetService = Pick<
  DataSetService,
  "importFile" | "restoreAll" | "removeFile" | "getSchema" | "getPreview"
>;

export type PipelinePreviewService = Pick<PipelineService, "getNodePreview">;

export interface PipelineStore {
  nodes: PipelineNode[];
  edges: Edge[];
  selectedNodeId: string | null;

  previewRows: Record<string, unknown>[];
  previewSchema: ColumnSchema[];
  previewSql: string | null;
  isLoadingPreview: boolean;
  isRestoring: boolean;
  error: string | null;

  onNodesChange: OnNodesChange<PipelineNode>;
  onEdgesChange: OnEdgesChange<Edge>;
  onConnect: (connection: Connection) => void;

  importSourceFile: (
    file: File,
    position?: { x: number; y: number },
  ) => Promise<void>;
  addTransformNode: (
    kind: "filter" | "clean",
    position?: { x: number; y: number },
    sourceNodeId?: string,
  ) => Promise<void>;
  updateNodeData: (
    nodeId: string,
    updater: (data: PipelineNodeData) => PipelineNodeData,
  ) => Promise<void>;
  selectNode: (nodeId: string | null) => Promise<void>;
  removeNode: (nodeId: string) => Promise<void>;
  restoreSources: () => Promise<void>;
}

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const isValidFileName = (fileName: string): boolean => {
  const trimmed = fileName.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") {
    return false;
  }
  return !trimmed.includes("/") && !trimmed.includes("\\");
};

const getNextSourceNodePosition = (
  nodes: PipelineNode[],
): { x: number; y: number } => {
  if (nodes.length === 0) {
    return { x: SOURCE_NODE_START_X, y: SOURCE_NODE_START_Y };
  }
  const maxX = Math.max(...nodes.map((node) => node.position.x));
  return {
    x: maxX + SOURCE_NODE_GAP_X,
    y: SOURCE_NODE_START_Y,
  };
};

const createSourceNode = (
  fileName: string,
  position: { x: number; y: number },
): PipelineNode => ({
  id: `source-${fileName}`,
  type: "source",
  position,
  data: {
    label: fileName,
    fileName,
    kind: "source",
  },
});

export const isValidPipelineConnection = (
  nodes: PipelineNode[],
  edges: Edge[],
  connection: Pick<Connection, "source" | "target">,
): boolean => {
  const { source, target } = connection;
  if (!source || !target || source === target) {
    return false;
  }
  const targetNode = nodes.find((n) => n.id === target);
  if (!targetNode || targetNode.data.kind === "source") {
    return false;
  }
  const hasIncomingEdge = edges.some((e) => e.target === target);
  if (hasIncomingEdge) {
    return false;
  }
  if (wouldCreateCycle(edges, source, target)) {
    return false;
  }
  return true;
};

const createTransformNode = (
  kind: "filter" | "clean",
  position: { x: number; y: number },
): PipelineNode => {
  const id = `${kind}-${crypto.randomUUID()}`;
  if (kind === "filter") {
    return {
      id,
      type: "filter",
      position,
      data: {
        kind: "filter",
        label: "Filter",
        combinator: "AND",
        conditions: [],
      },
    };
  }
  return {
    id,
    type: "clean",
    position,
    data: {
      kind: "clean",
      label: "Clean",
      rules: [],
    },
  };
};

export const createPipelineStore = (
  serviceProvider:
    | PipelineDataSetService
    | (() => PipelineDataSetService) = getDataSetService,
  pipelineServiceProvider:
    | PipelinePreviewService
    | (() => PipelinePreviewService) = getPipelineService,
) => {
  const resolveService = (): PipelineDataSetService =>
    typeof serviceProvider === "function" ? serviceProvider() : serviceProvider;
  const resolvePipelineService = (): PipelinePreviewService =>
    typeof pipelineServiceProvider === "function"
      ? pipelineServiceProvider()
      : pipelineServiceProvider;

  let previewRequestId = 0;
  let restorePromise: Promise<void> | null = null;
  const importingFiles = new Set<string>();
  const removingNodeIds = new Set<string>();

  return create<PipelineStore>((set, get) => ({
    nodes: [],
    edges: [],
    selectedNodeId: null,

    previewRows: [],
    previewSchema: [],
    previewSql: null,
    isLoadingPreview: false,
    isRestoring: false,
    error: null,

    onNodesChange: (changes) => {
      if (changes.isEmpty()) {
        return;
      }

      const removeChanges = changes.getByType("remove");
      if (removeChanges.length === 0) {
        set((state) => ({ nodes: changes.applyTo(state.nodes) }));
        return;
      }

      const removedIds = new Set(removeChanges.map((change) => change.id));
      const removedNodes = get().nodes.filter((node) =>
        removedIds.has(node.id),
      );

      set((state) => {
        const nextNodes = changes.applyTo(state.nodes);
        const nextEdges = state.edges.filter(
          (edge) => !removedIds.has(edge.source) && !removedIds.has(edge.target),
        );
        const wasSelected =
          state.selectedNodeId !== null && removedIds.has(state.selectedNodeId);

        if (wasSelected) {
          previewRequestId += 1;
        }

        return {
          nodes: nextNodes,
          edges: nextEdges,
          ...(wasSelected
            ? {
                selectedNodeId: null,
                previewRows: [],
                previewSchema: [],
                isLoadingPreview: false,
                error: null,
              }
            : {}),
        };
      });

      const service = resolveService();
      for (const node of removedNodes) {
        if (node.data.kind === "source") {
          void service.removeFile(node.data.fileName).catch((error) => {
            set({ error: getErrorMessage(error) });
          });
        }
      }

      const remainingSelectedId = get().selectedNodeId;
      if (remainingSelectedId && !removedIds.has(remainingSelectedId)) {
        void get().selectNode(remainingSelectedId);
      }
    },

    onEdgesChange: (changes) => {
      if (changes.isEmpty()) {
        return;
      }
      const hasEdgeRemoval = changes.getByType("remove").length > 0;
      set((state) => ({ edges: changes.applyTo(state.edges) }));
      if (hasEdgeRemoval) {
        const selectedId = get().selectedNodeId;
        if (selectedId) {
          void get().selectNode(selectedId);
        }
      }
    },

    onConnect: (connection) => {
      if (!isValidPipelineConnection(get().nodes, get().edges, connection)) {
        return;
      }
      set((state) => ({ edges: addEdge(connection, state.edges) }));
      if (connection.target && get().selectedNodeId === connection.target) {
        void get().selectNode(connection.target);
      }
    },

    importSourceFile: async (file, position) => {
      if (!isValidFileName(file.name)) {
        set({ error: `Invalid file name: "${file.name}"` });
        return;
      }

      if (importingFiles.has(file.name)) {
        return;
      }

      importingFiles.add(file.name);
      const previousSelectedNodeId = get().selectedNodeId;
      const service = resolveService();
      let imported = false;

      set({ error: null });

      try {
        await service.importFile(file.name, file);
        imported = true;

        const [previewSchema, previewRows] = await Promise.all([
          service.getSchema(file.name),
          service.getPreview(file.name, DEFAULT_PREVIEW_LIMIT),
        ]);

        let targetNodeId = `source-${file.name}`;

        set((state) => {
          const existing = state.nodes.find(
            (n) => n.data.kind === "source" && n.data.fileName === file.name,
          );
          const node =
            existing ??
            createSourceNode(
              file.name,
              position ?? getNextSourceNodePosition(state.nodes),
            );
          targetNodeId = node.id;

          const nextNodes = existing ? state.nodes : [...state.nodes, node];
          const shouldSelect =
            state.selectedNodeId === previousSelectedNodeId ||
            state.selectedNodeId === targetNodeId;

          if (shouldSelect) {
            previewRequestId += 1;
          }

          return {
            nodes: nextNodes,
            ...(shouldSelect
              ? {
                  selectedNodeId: targetNodeId,
                  previewSchema,
                  previewRows,
                  isLoadingPreview: false,
                  error: null,
                }
              : {}),
          };
        });
      } catch (error) {
        if (imported) {
          await service.removeFile(file.name).catch(() => {});
        }
        set({
          error: getErrorMessage(error),
        });
      } finally {
        importingFiles.delete(file.name);
      }
    },

    addTransformNode: async (kind, position, sourceNodeId) => {
      const nodes = get().nodes;
      const sourceNode = sourceNodeId
        ? nodes.find((n) => n.id === sourceNodeId)
        : undefined;

      const nodePosition =
        position ??
        (sourceNode
          ? { x: sourceNode.position.x + 260, y: sourceNode.position.y }
          : { x: 120 + nodes.length * 60, y: 160 });

      const newNode = createTransformNode(kind, nodePosition);
      const nextNodes = [...nodes, newNode];
      const nextEdges = sourceNode
        ? addEdge(
            {
              source: sourceNode.id,
              target: newNode.id,
              sourceHandle: null,
              targetHandle: null,
            },
            get().edges,
          )
        : get().edges;

      set({ nodes: nextNodes, edges: nextEdges });
      if (sourceNode) {
        await get().selectNode(newNode.id);
      } else {
        previewRequestId += 1;
        set({
          selectedNodeId: newNode.id,
          previewRows: [],
          previewSchema: [],
          previewSql: null,
          isLoadingPreview: false,
          error: null,
        });
      }
    },

    updateNodeData: async (nodeId, updater) => {
      const nextNodes = get().nodes.map((node) =>
        node.id === nodeId ? { ...node, data: updater(node.data) } : node,
      );
      set({ nodes: nextNodes });

      if (get().selectedNodeId === nodeId) {
        await get().selectNode(nodeId);
      }
    },

    selectNode: async (nodeId) => {
      if (!nodeId) {
        previewRequestId += 1;
        set({
          selectedNodeId: null,
          previewRows: [],
          previewSchema: [],
          previewSql: null,
          isLoadingPreview: false,
          error: null,
        });
        return;
      }

      const { nodes, edges } = get();
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) {
        return;
      }

      const isChangingNode = get().selectedNodeId !== nodeId;
      const columnTypes =
        !isChangingNode && get().previewSchema.length > 0
          ? new Map(
              get().previewSchema.map((col) => [
                col.column_name,
                col.column_type,
              ]),
            )
          : undefined;

      const requestId = ++previewRequestId;
      set({
        selectedNodeId: nodeId,
        isLoadingPreview: true,
        error: null,
        ...(isChangingNode ? { previewSchema: [], previewSql: null } : {}),
      });

      try {
        const { sql, schema, rows } =
          await resolvePipelineService().getNodePreview(
            nodes,
            edges,
            nodeId,
            DEFAULT_PREVIEW_LIMIT,
            columnTypes,
          );

        if (
          requestId === previewRequestId &&
          get().selectedNodeId === nodeId
        ) {
          set({
            previewSql: sql,
            previewSchema: schema,
            previewRows: rows,
            isLoadingPreview: false,
          });
        }
      } catch (error) {
        if (
          requestId === previewRequestId &&
          get().selectedNodeId === nodeId
        ) {
          set({
            previewRows: [],
            previewSql: null,
            isLoadingPreview: false,
            error: getErrorMessage(error),
          });
        }
      }
    },

    removeNode: async (nodeId) => {
      if (removingNodeIds.has(nodeId)) {
        return;
      }

      const node = get().nodes.find((n) => n.id === nodeId);
      if (!node) {
        return;
      }

      removingNodeIds.add(nodeId);
      try {
        if (node.data.kind === "source") {
          await resolveService().removeFile(node.data.fileName);
        }

        let remainingSelectedId: string | null = null;
        set((state) => {
          if (!state.nodes.includes(node)) {
            return state;
          }

          const nextNodes = state.nodes.filter((n) => n !== node);
          const nextEdges = state.edges.filter(
            (e) => e.source !== nodeId && e.target !== nodeId,
          );
          const wasSelected = state.selectedNodeId === nodeId;

          if (wasSelected) {
            previewRequestId += 1;
          } else {
            remainingSelectedId = state.selectedNodeId;
          }

          return {
            nodes: nextNodes,
            edges: nextEdges,
            ...(wasSelected
              ? {
                  selectedNodeId: null,
                  previewRows: [],
                  previewSchema: [],
                  previewSql: null,
                  isLoadingPreview: false,
                  error: null,
                }
              : {}),
          };
        });

        if (remainingSelectedId) {
          await get().selectNode(remainingSelectedId);
        }
      } catch (error) {
        set({
          error: getErrorMessage(error),
        });
      } finally {
        removingNodeIds.delete(nodeId);
      }
    },

    restoreSources: async () => {
      if (restorePromise) {
        return restorePromise;
      }

      restorePromise = (async () => {
        set({ isRestoring: true, error: null });
        try {
          const fileNames = await resolveService().restoreAll();
          const restoredFileSet = new Set(fileNames);

          let firstNodeId: string | null = null;
          let shouldAutoSelect = false;

          set((state) => {
            const existingByFileName = new Map(
              state.nodes
                .filter((node) => node.data.kind === "source")
                .map((node) => [
                  (node.data as SourceNodeData).fileName,
                  node,
                ]),
            );
            const nextNodes: PipelineNode[] = [];

            for (const fileName of fileNames) {
              const existing = existingByFileName.get(fileName);
              if (existing) {
                nextNodes.push(existing);
              } else {
                nextNodes.push(
                  createSourceNode(
                    fileName,
                    getNextSourceNodePosition(nextNodes),
                  ),
                );
              }
            }

            // Preserve any nodes added by the user while restoreAll() was in flight
            for (const node of state.nodes) {
              if (
                node.data.kind !== "source" ||
                !restoredFileSet.has(node.data.fileName)
              ) {
                nextNodes.push(node);
              }
            }

            const validNodeIds = new Set(nextNodes.map((node) => node.id));
            const nextEdges = state.edges.filter(
              (edge) =>
                validNodeIds.has(edge.source) && validNodeIds.has(edge.target),
            );

            const selectedNode = nextNodes.find(
              (n) => n.id === state.selectedNodeId,
            );
            const hasValidSelection =
              selectedNode !== undefined &&
              (selectedNode.data.kind !== "source" ||
                restoredFileSet.has(selectedNode.data.fileName));

            if (!hasValidSelection && state.selectedNodeId !== null) {
              previewRequestId += 1;
            }

            firstNodeId = nextNodes[0]?.id ?? null;
            shouldAutoSelect = !hasValidSelection && firstNodeId !== null;

            return {
              nodes: nextNodes,
              edges: nextEdges,
              isRestoring: false,
              ...(!hasValidSelection
                ? {
                    selectedNodeId: null,
                    previewRows: [],
                    previewSchema: [],
                    isLoadingPreview: false,
                  }
                : {}),
            };
          });

          if (shouldAutoSelect && firstNodeId) {
            await get().selectNode(firstNodeId);
          }
        } catch (error) {
          set({
            isRestoring: false,
            error: getErrorMessage(error),
          });
        } finally {
          restorePromise = null;
        }
      })();

      return restorePromise;
    },
  }));
};

export const usePipelineStore = createPipelineStore();
