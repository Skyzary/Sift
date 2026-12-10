import {
  addEdge,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { create } from "zustand";
import { getDataSetService } from "@/services";
import type { ColumnSchema, DataSetService } from "@/services/dataset-service";

const DEFAULT_PREVIEW_LIMIT = 500;
const SOURCE_NODE_START_X = 80;
const SOURCE_NODE_GAP_X = 260;
const SOURCE_NODE_START_Y = 120;

export interface SourceNodeData extends Record<string, unknown> {
  label: string;
  fileName: string;
  kind: "source";
}

export type PipelineNode = Node<SourceNodeData>;

export type PipelineDataSetService = Pick<
  DataSetService,
  "importFile" | "restoreAll" | "removeFile" | "getSchema" | "getPreview"
>;

export interface PipelineStore {
  nodes: PipelineNode[];
  edges: Edge[];
  selectedNodeId: string | null;

  previewRows: Record<string, unknown>[];
  previewSchema: ColumnSchema[];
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

export const createPipelineStore = (
  serviceProvider:
    | PipelineDataSetService
    | (() => PipelineDataSetService) = getDataSetService,
) => {
  const resolveService = (): PipelineDataSetService =>
    typeof serviceProvider === "function" ? serviceProvider() : serviceProvider;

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
        void service.removeFile(node.data.fileName).catch((error) => {
          set({ error: getErrorMessage(error) });
        });
      }
    },

    onEdgesChange: (changes) => {
      if (changes.isEmpty()) {
        return;
      }
      set((state) => ({ edges: changes.applyTo(state.edges) }));
    },

    onConnect: (connection) => {
      set((state) => ({ edges: addEdge(connection, state.edges) }));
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
            (n) => n.data.fileName === file.name,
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

    selectNode: async (nodeId) => {
      if (!nodeId) {
        previewRequestId += 1;
        set({
          selectedNodeId: null,
          previewRows: [],
          previewSchema: [],
          isLoadingPreview: false,
          error: null,
        });
        return;
      }

      const node = get().nodes.find((n) => n.id === nodeId);
      if (!node) {
        return;
      }

      const requestId = ++previewRequestId;
      set({ selectedNodeId: nodeId, isLoadingPreview: true, error: null });

      try {
        const service = resolveService();
        const [previewSchema, previewRows] = await Promise.all([
          service.getSchema(node.data.fileName),
          service.getPreview(node.data.fileName, DEFAULT_PREVIEW_LIMIT),
        ]);

        if (
          requestId === previewRequestId &&
          get().selectedNodeId === nodeId
        ) {
          set({ previewSchema, previewRows, isLoadingPreview: false });
        }
      } catch (error) {
        if (
          requestId === previewRequestId &&
          get().selectedNodeId === nodeId
        ) {
          set({
            previewRows: [],
            previewSchema: [],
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
        await resolveService().removeFile(node.data.fileName);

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
              state.nodes.map((node) => [node.data.fileName, node]),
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
              if (!restoredFileSet.has(node.data.fileName)) {
                nextNodes.push(node);
              }
            }

            const validNodeIds = new Set(nextNodes.map((node) => node.id));
            const nextEdges = state.edges.filter(
              (edge) =>
                validNodeIds.has(edge.source) && validNodeIds.has(edge.target),
            );

            const hasValidSelection =
              state.selectedNodeId !== null &&
              validNodeIds.has(state.selectedNodeId) &&
              restoredFileSet.has(
                nextNodes.find((n) => n.id === state.selectedNodeId)?.data
                  .fileName ?? "",
              );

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
