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
import { getNodeDefinition } from "@/engine/nodes";
import type {
  CleanNodeData,
  FilterNodeData,
  NodeKind,
  PipelineNodeData,
  SourceNodeData,
} from "@/engine/types";
import { getDataSetService, getPipelineService } from "@/services";
import type { ColumnSchema, DataSetService } from "@/services/dataset-service";
import {
  PipelineQueryError,
  type PipelineService,
} from "@/services/pipeline-service";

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

export type PipelinePreviewService = Pick<
  PipelineService,
  "getNodePreview" | "getInputSchemas"
>;

export interface PipelineStore {
  nodes: PipelineNode[];
  edges: Edge[];
  selectedNodeId: string | null;

  previewRows: Record<string, unknown>[];
  previewSchema: ColumnSchema[];
  previewSql: string | null;
  previewOutput: string | null;
  inputSchemas: Record<string, ColumnSchema[]>;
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
    kind: Exclude<NodeKind, "source">,
    position?: { x: number; y: number },
    sourceNodeId?: string,
  ) => Promise<void>;
  updateNodeData: (
    nodeId: string,
    updater: (data: PipelineNodeData) => PipelineNodeData,
  ) => void;
  selectNode: (nodeId: string | null) => Promise<void>;
  setPreviewOutput: (handle: string | null) => Promise<void>;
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
  connection: Pick<Connection, "source" | "target" | "targetHandle">,
): boolean => {
  const { source, target } = connection;
  if (!source || !target || source === target) {
    return false;
  }
  const targetNode = nodes.find((n) => n.id === target);
  if (!targetNode) {
    return false;
  }
  const targetDef = getNodeDefinition(targetNode.data.kind);
  if (targetDef.inputs.length === 0) {
    return false;
  }
  const targetHandle = connection.targetHandle ?? targetDef.inputs[0] ?? "in";
  const hasIncomingEdgeOnHandle = edges.some(
    (e) =>
      e.target === target &&
      (e.targetHandle ?? targetDef.inputs[0] ?? "in") === targetHandle,
  );
  if (hasIncomingEdgeOnHandle) {
    return false;
  }
  if (wouldCreateCycle(edges, source, target)) {
    return false;
  }
  return true;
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
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let restorePromise: Promise<void> | null = null;
  const importingFiles = new Set<string>();
  const removingNodeIds = new Set<string>();

  const cancelScheduledRefresh = () => {
    if (refreshTimer !== null) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
  };

  const schedulePreviewRefresh = (
    nodeId: string,
    refresh: (id: string) => Promise<void>,
  ) => {
    cancelScheduledRefresh();
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      void refresh(nodeId);
    }, 300);
  };

  return create<PipelineStore>((set, get) => ({
    nodes: [],
    edges: [],
    selectedNodeId: null,

    previewRows: [],
    previewSchema: [],
    previewSql: null,
    previewOutput: null,
    inputSchemas: {},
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
          cancelScheduledRefresh();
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
                previewSql: null,
                previewOutput: null,
                inputSchemas: {},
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

      const def = getNodeDefinition(kind);
      const newNode: PipelineNode = {
        id: `${kind}-${crypto.randomUUID()}`,
        type: kind,
        position: nodePosition,
        data: def.createData(),
      };
      const nextNodes = [...nodes, newNode];
      let nextEdges = get().edges;
      if (sourceNode && def.inputs.length > 0) {
        const parentDef = getNodeDefinition(sourceNode.data.kind);
        const sourceHandle = parentDef.outputs[0] ?? null;
        const targetHandle = def.inputs[0] ?? null;
        if (sourceHandle) {
          nextEdges = addEdge(
            {
              source: sourceNode.id,
              target: newNode.id,
              sourceHandle,
              targetHandle,
            },
            nextEdges,
          );
        }
      }

      set({ nodes: nextNodes, edges: nextEdges });
      if (sourceNode) {
        await get().selectNode(newNode.id);
      } else {
        cancelScheduledRefresh();
        previewRequestId += 1;
        set({
          selectedNodeId: newNode.id,
          previewRows: [],
          previewSchema: [],
          previewSql: null,
          previewOutput: def.outputs[0] ?? null,
          inputSchemas: {},
          isLoadingPreview: false,
          error: null,
        });
      }
    },

    updateNodeData: (nodeId, updater) => {
      let prevData: PipelineNodeData | undefined;
      let nextData: PipelineNodeData | undefined;
      const nextNodes = get().nodes.map((node) => {
        if (node.id !== nodeId) {
          return node;
        }
        prevData = node.data;
        nextData = updater(node.data);
        return { ...node, data: nextData };
      });
      set({ nodes: nextNodes });

      if (!prevData || !nextData || prevData === nextData) {
        return;
      }

      const { label: _prevLabel, ...prevRest } = prevData;
      const { label: _nextLabel, ...nextRest } = nextData;
      const onlyLabelChanged =
        JSON.stringify(prevRest) === JSON.stringify(nextRest);

      if (!onlyLabelChanged && get().selectedNodeId === nodeId) {
        schedulePreviewRefresh(nodeId, (id) => get().selectNode(id));
      }
    },

    selectNode: async (nodeId) => {
      cancelScheduledRefresh();

      if (!nodeId) {
        previewRequestId += 1;
        set({
          selectedNodeId: null,
          previewRows: [],
          previewSchema: [],
          previewSql: null,
          previewOutput: null,
          inputSchemas: {},
          isLoadingPreview: false,
          error: null,
        });
        return;
      }

      const { nodes, edges, selectedNodeId: prevSelectedId, previewOutput } =
        get();
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) {
        return;
      }

      const def = getNodeDefinition(node.data.kind);
      const isChangingNode = prevSelectedId !== nodeId;
      const activeOutput =
        !isChangingNode && previewOutput && def.outputs.includes(previewOutput)
          ? previewOutput
          : (def.outputs[0] ?? null);

      const requestId = ++previewRequestId;
      set({
        selectedNodeId: nodeId,
        previewOutput: activeOutput,
        isLoadingPreview: true,
        error: null,
        ...(isChangingNode ? { previewSchema: [], previewSql: null } : {}),
      });

      const pipelineSvc = resolvePipelineService();
      const schemaCache = new Map<string, ColumnSchema[]>();
      const inputSchemasPromise = pipelineSvc
        .getInputSchemas(nodes, edges, nodeId, schemaCache)
        .catch(() => ({}) as Record<string, ColumnSchema[]>);

      const previewPromise = pipelineSvc
        .getNodePreview(
          nodes,
          edges,
          nodeId,
          DEFAULT_PREVIEW_LIMIT,
          activeOutput ?? undefined,
          schemaCache,
        )
        .then((res) => ({ ok: true as const, res }))
        .catch((error) => ({
          ok: false as const,
          message: getErrorMessage(error),
          sql: error instanceof PipelineQueryError ? error.sql : null,
        }));

      const [inputSchemas, previewOutcome] = await Promise.all([
        inputSchemasPromise,
        previewPromise,
      ]);

      if (
        requestId !== previewRequestId ||
        get().selectedNodeId !== nodeId
      ) {
        return;
      }

      if (previewOutcome.ok) {
        set({
          inputSchemas,
          previewSql: previewOutcome.res.sql,
          previewSchema: previewOutcome.res.schema,
          previewRows: previewOutcome.res.rows,
          isLoadingPreview: false,
          error: null,
        });
      } else {
        set({
          inputSchemas,
          previewRows: [],
          previewSchema: [],
          previewSql: previewOutcome.sql,
          isLoadingPreview: false,
          error: previewOutcome.message,
        });
      }
    },

    setPreviewOutput: async (handle) => {
      set({ previewOutput: handle });
      const selectedId = get().selectedNodeId;
      if (selectedId) {
        await get().selectNode(selectedId);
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
            cancelScheduledRefresh();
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
                  previewOutput: null,
                  inputSchemas: {},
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
