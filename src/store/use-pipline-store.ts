import {
  addEdge,
  type Connection,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { create } from "zustand";
import { dataSetService } from "@/services";
import type { ColumnSchema } from "@/services/dataset-service";

export interface SourceNodeData extends Record<string, unknown> {
  label: string;
  fileName: string;
  kind: "source";
}

export type PipelineNode = Node<SourceNodeData>;

interface PipelineStore {
  nodes: PipelineNode[];
  edges: Edge[];
  selectedNodeId: string | null;

  previewRows: Record<string, unknown>[];
  previewSchema: ColumnSchema[];
  isLoadingPreview: boolean;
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

const createSourceNode = (
  fileName: string,
  index: number,
  position?: { x: number; y: number },
): PipelineNode => ({
  id: `source-${fileName}`,
  type: "source",
  position: position ?? { x: 80 + index * 260, y: 120 },
  data: {
    label: fileName,
    fileName,
    kind: "source",
  },
});

export const usePipelineStore = create<PipelineStore>((set, get) => ({
  nodes: [],
  edges: [],
  selectedNodeId: null,

  previewRows: [],
  previewSchema: [],
  isLoadingPreview: false,
  error: null,

  onNodesChange: (changes) => {
    set({ nodes: changes.applyTo(get().nodes) });
  },

  onEdgesChange: (changes) => {
    set({ edges: changes.applyTo(get().edges) });
  },

  onConnect: (connection) => {
    set({ edges: addEdge(connection, get().edges) });
  },

  importSourceFile: async (file, position) => {
    set({ isLoadingPreview: true, error: null });
    try {
      await dataSetService.importFile(file.name, file);

      const existing = get().nodes.find((n) => n.data.fileName === file.name);
      const node =
        existing ?? createSourceNode(file.name, get().nodes.length, position);

      if (!existing) {
        set({ nodes: [...get().nodes, node] });
      }

      await get().selectNode(node.id);
    } catch (error) {
      set({
        isLoadingPreview: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  selectNode: async (nodeId) => {
    if (!nodeId) {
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

    set({ selectedNodeId: nodeId, isLoadingPreview: true, error: null });
    try {
      const [previewSchema, previewRows] = await Promise.all([
        dataSetService.getSchema(node.data.fileName),
        dataSetService.getPreview(node.data.fileName, 500),
      ]);

      if (get().selectedNodeId === nodeId) {
        set({ previewSchema, previewRows, isLoadingPreview: false });
      }
    } catch (error) {
      if (get().selectedNodeId === nodeId) {
        set({
          previewRows: [],
          previewSchema: [],
          isLoadingPreview: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  },

  removeNode: async (nodeId) => {
    const node = get().nodes.find((n) => n.id === nodeId);
    if (!node) {
      return;
    }

    await dataSetService.removeFile(node.data.fileName);

    const nextNodes = get().nodes.filter((n) => n.id !== nodeId);
    const nextEdges = get().edges.filter(
      (e) => e.source !== nodeId && e.target !== nodeId,
    );
    const wasSelected = get().selectedNodeId === nodeId;

    set({
      nodes: nextNodes,
      edges: nextEdges,
      ...(wasSelected
        ? { selectedNodeId: null, previewRows: [], previewSchema: [] }
        : {}),
    });
  },

  restoreSources: async () => {
    set({ error: null });
    try {
      const fileNames = await dataSetService.restoreAll();
      const restoredNodes = fileNames.map((fileName, index) =>
        createSourceNode(fileName, index),
      );
      set({ nodes: restoredNodes });

      if (restoredNodes.length > 0 && !get().selectedNodeId) {
        await get().selectNode(restoredNodes[0].id);
      }
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
}));

export default usePipelineStore;
