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
import type { SerializedGraph } from "@/engine/graph-schema";
import { computeLayeredLayout } from "@/engine/layout";
import {
  PipelineHistoryCaretaker,
  PipelineMemento,
} from "@/engine/memento";
import { getNodeDefinition, isRegisteredKind } from "@/engine/nodes";
import {
  applyParamsToNodeData,
  resolveCustomNodeParams,
} from "@/engine/nodes/custom-node";
import type {
  CleanNodeData,
  CustomNodeData,
  FilterNodeData,
  NodeKind,
  PipelineNodeData,
  SourceNodeData,
} from "@/engine/types";
import {
  buildCustomNodeDataFromTemplate,
  type CustomNodeTemplate,
} from "./use-custom-nodes-store";
import {
  getDataSetService,
  getExportService,
  getPipelineService,
  getProjectService,
} from "@/services";
import type { ColumnSchema, DataSetService } from "@/services/dataset-service";
import type { ExportFormat, ExportService } from "@/services/export-service";
import {
  PipelineQueryError,
  type PipelineService,
} from "@/services/pipeline-service";
import type { ProjectService } from "@/services/project-service";
import { downloadBlob } from "@/utils/download";
import { isXlsxFile, xlsxToCsvFile } from "@/utils/xlsx";
import { cancelPendingAutosave, syncAutosaveSignature } from "./persistence";

const DEFAULT_PREVIEW_LIMIT = 500;
const SOURCE_NODE_START_X = 80;
const SOURCE_NODE_GAP_X = 260;
const SOURCE_NODE_START_Y = 120;

export type { SourceNodeData, FilterNodeData, CleanNodeData, PipelineNodeData };
export type PipelineNode = Node<PipelineNodeData>;

export type PipelineDataSetService = Pick<
  DataSetService,
  | "importFile"
  | "restoreAll"
  | "removeFile"
  | "listFiles"
  | "getSchema"
  | "getPreview"
>;

export type PipelinePreviewService = Pick<
  PipelineService,
  "getNodePreview" | "getInputSchemas"
> &
  Partial<Pick<PipelineService, "clearJsCache">>;

export type PipelineProjectService = Pick<
  ProjectService,
  "loadGraph" | "exportProjectJson" | "parseProjectJson" | "clearProject"
>;

export type PipelineExportService = Pick<ExportService, "exportNode">;

export interface PipelineNodeGroup {
  id: string;
  label: string;
  nodeIds: string[];
  color: string;
}

export interface NodeClipboard {
  nodes: PipelineNode[];
  edges: Edge[];
  mode: "copy" | "cut";
}

export interface PipelineStore {
  nodes: PipelineNode[];
  edges: Edge[];
  groups: PipelineNodeGroup[];
  nodeClipboard: NodeClipboard | null;
  canUndo: boolean;
  canRedo: boolean;
  selectedNodeId: string | null;

  previewRows: Record<string, unknown>[];
  previewSchema: ColumnSchema[];
  previewSql: string | null;
  previewOutput: string | null;
  inputSchemas: Record<string, ColumnSchema[]>;
  isLoadingPreview: boolean;
  isRestoring: boolean;
  isExporting: boolean;
  isResetting: boolean;
  layoutVersion: number;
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
  addCustomNodeFromTemplate: (
    template: CustomNodeTemplate,
    position?: { x: number; y: number },
    sourceNodeId?: string,
  ) => Promise<void>;
  unpackCustomNode: (nodeId: string) => void;
  updateNodeData: (
    nodeId: string,
    updater: (data: PipelineNodeData) => PipelineNodeData,
  ) => void;
  selectNode: (nodeId: string | null) => Promise<void>;
  setPreviewOutput: (handle: string | null) => Promise<void>;
  removeNode: (nodeId: string) => Promise<void>;
  restoreSources: () => Promise<void>;
  restoreProject: () => Promise<boolean>;
  exportSelected: (format: ExportFormat) => Promise<void>;
  exportProjectFile: () => void;
  importProjectFile: (text: string) => Promise<void>;
  newProject: () => Promise<boolean>;
  autoLayout: () => void;
  applyDslGraph: (nodes: PipelineNode[], edges: Edge[]) => void;
  updatePreviewCell: (
    rowIndex: number,
    columnName: string,
    value: unknown,
  ) => void;
  copyNodes: (nodeIds: string[]) => void;
  cutNodes: (nodeIds: string[]) => void;
  pasteNodes: (position?: { x: number; y: number }) => void;
  createGroup: (nodeIds: string[], label?: string) => void;
  addNodeToGroup: (groupId: string, nodeId: string) => void;
  setGroupColor: (groupId: string, color: string) => void;
  removeGroup: (groupId: string) => void;
  undo: () => void;
  redo: () => void;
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

const EMPTY_PREVIEW_STATE = {
  selectedNodeId: null as string | null,
  previewRows: [] as Record<string, unknown>[],
  previewSchema: [] as ColumnSchema[],
  previewSql: null as string | null,
  previewOutput: null as string | null,
  inputSchemas: {} as Record<string, ColumnSchema[]>,
  isLoadingPreview: false,
  error: null as string | null,
};

function hydrateSerializedGraph(
  graph: SerializedGraph,
  availableSourceFiles?: Set<string>,
): {
  nodes: PipelineNode[];
  edges: Edge[];
  presentSourceFiles: Set<string>;
  missingSourceFiles: string[];
} {
  const nodes: PipelineNode[] = [];
  const presentSourceFiles = new Set<string>();
  const missingSourceFiles: string[] = [];

  for (const rawNode of graph.nodes) {
    if (!isRegisteredKind(rawNode.data.kind) || rawNode.type !== rawNode.data.kind) {
      continue;
    }
    if (rawNode.data.kind === "source") {
      const { fileName } = rawNode.data;
      if (availableSourceFiles && !availableSourceFiles.has(fileName)) {
        missingSourceFiles.push(fileName);
        continue;
      }
      presentSourceFiles.add(fileName);
    }
    nodes.push({
      id: rawNode.id,
      type: rawNode.data.kind,
      position: rawNode.position,
      data: rawNode.data,
    });
  }

  const validNodeIds = new Set(nodes.map((n) => n.id));
  const edges: Edge[] = graph.edges.filter(
    (e) => validNodeIds.has(e.source) && validNodeIds.has(e.target),
  );

  return { nodes, edges, presentSourceFiles, missingSourceFiles };
}

export const createPipelineStore = (
  serviceProvider:
    | PipelineDataSetService
    | (() => PipelineDataSetService) = getDataSetService,
  pipelineServiceProvider:
    | PipelinePreviewService
    | (() => PipelinePreviewService) = getPipelineService,
  projectServiceProvider:
    | PipelineProjectService
    | (() => PipelineProjectService) = getProjectService,
  exportServiceProvider:
    | PipelineExportService
    | (() => PipelineExportService) = getExportService,
) => {
  const resolveService = (): PipelineDataSetService =>
    typeof serviceProvider === "function" ? serviceProvider() : serviceProvider;
  const resolvePipelineService = (): PipelinePreviewService =>
    typeof pipelineServiceProvider === "function"
      ? pipelineServiceProvider()
      : pipelineServiceProvider;
  const resolveProjectService = (): PipelineProjectService =>
    typeof projectServiceProvider === "function"
      ? projectServiceProvider()
      : projectServiceProvider;
  const resolveExportService = (): PipelineExportService =>
    typeof exportServiceProvider === "function"
      ? exportServiceProvider()
      : exportServiceProvider;

  let previewRequestId = 0;
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  let restorePromise: Promise<void> | null = null;
  let restoreProjectPromise: Promise<boolean> | null = null;
  const importingFiles = new Set<string>();
  const removingNodeIds = new Set<string>();
  const historyCaretaker = new PipelineHistoryCaretaker<
    PipelineNode,
    Edge,
    PipelineNodeGroup
  >(50);

  let isDraggingNodes = false;

  const createCurrentMemento = (state: {
    nodes: PipelineNode[];
    edges: Edge[];
    groups: PipelineNodeGroup[];
    selectedNodeId: string | null;
  }) =>
    new PipelineMemento({
      nodes: state.nodes,
      edges: state.edges,
      groups: state.groups,
      selectedNodeId: state.selectedNodeId,
    });

  const recordHistorySnapshot = (state: {
    nodes: PipelineNode[];
    edges: Edge[];
    groups: PipelineNodeGroup[];
    selectedNodeId: string | null;
  }) => {
    historyCaretaker.save(createCurrentMemento(state));
    return {
      canUndo: historyCaretaker.canUndo,
      canRedo: historyCaretaker.canRedo,
    };
  };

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
    groups: [],
    nodeClipboard: null,
    canUndo: false,
    canRedo: false,
    selectedNodeId: null,

    previewRows: [],
    previewSchema: [],
    previewSql: null,
    previewOutput: null,
    inputSchemas: {},
    isLoadingPreview: false,
    isRestoring: false,
    isExporting: false,
    isResetting: false,
    layoutVersion: 0,
    error: null,

    onNodesChange: (changes) => {
      if (changes.isEmpty()) {
        return;
      }

      const positionChanges = changes.getByType("position");
      const anyDragging = positionChanges.some((c) => c.dragging === true);
      const anyDragEnd = positionChanges.some((c) => c.dragging === false);
      let historyFlags: { canUndo: boolean; canRedo: boolean } | undefined;

      if (anyDragging && !isDraggingNodes) {
        isDraggingNodes = true;
        historyFlags = recordHistorySnapshot(get());
      } else if (anyDragEnd) {
        isDraggingNodes = false;
      }

      const removeChanges = changes.getByType("remove");
      if (removeChanges.length === 0) {
        set((state) => ({
          nodes: changes.applyTo(state.nodes),
          ...(historyFlags ?? {}),
        }));
        return;
      }

      historyFlags = recordHistorySnapshot(get());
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
          ...(historyFlags ?? {}),
          ...(wasSelected ? EMPTY_PREVIEW_STATE : {}),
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
      const historyFlags = hasEdgeRemoval
        ? recordHistorySnapshot(get())
        : undefined;
      set((state) => ({
        edges: changes.applyTo(state.edges),
        ...(historyFlags ?? {}),
      }));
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
      const historyFlags = recordHistorySnapshot(get());
      set((state) => ({
        edges: addEdge(connection, state.edges),
        ...historyFlags,
      }));
      if (connection.target && get().selectedNodeId === connection.target) {
        void get().selectNode(connection.target);
      }
    },

    importSourceFile: async (file, position) => {
      if (get().isResetting) {
        return;
      }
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
      let targetFileName = file.name;

      set({ error: null });

      try {
        const targetFile = isXlsxFile(file.name)
          ? await xlsxToCsvFile(file)
          : file;
        targetFileName = targetFile.name;

        await service.importFile(targetFileName, targetFile);
        imported = true;

        const [previewSchema, previewRows] = await Promise.all([
          service.getSchema(targetFileName),
          service.getPreview(targetFileName, DEFAULT_PREVIEW_LIMIT),
        ]);

        let targetNodeId = `source-${targetFileName}`;

        set((state) => {
          const existing = state.nodes.find(
            (n) => n.data.kind === "source" && n.data.fileName === targetFileName,
          );
          const node =
            existing ??
            createSourceNode(
              targetFileName,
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
          await service.removeFile(targetFileName).catch(() => {});
        }
        set({
          error: getErrorMessage(error),
        });
      } finally {
        importingFiles.delete(file.name);
      }
    },

    addTransformNode: async (kind, position, sourceNodeId) => {
      historyCaretaker.save(createCurrentMemento(get()));
      set({ canUndo: historyCaretaker.canUndo, canRedo: historyCaretaker.canRedo });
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

    addCustomNodeFromTemplate: async (template, position, sourceNodeId) => {
      historyCaretaker.save(createCurrentMemento(get()));
      set({
        canUndo: historyCaretaker.canUndo,
        canRedo: historyCaretaker.canRedo,
      });
      const nodes = get().nodes;
      const sourceNode = sourceNodeId
        ? nodes.find((n) => n.id === sourceNodeId)
        : undefined;

      const nodePosition =
        position ??
        (sourceNode
          ? { x: sourceNode.position.x + 260, y: sourceNode.position.y }
          : { x: 120 + nodes.length * 60, y: 160 });

      const newNode: PipelineNode = {
        id: `customNode-${crypto.randomUUID()}`,
        type: "customNode",
        position: nodePosition,
        data: buildCustomNodeDataFromTemplate(template),
      };

      const nextNodes = [...nodes, newNode];
      let nextEdges = get().edges;
      if (sourceNode) {
        const parentDef = getNodeDefinition(sourceNode.data.kind);
        const sourceHandle = parentDef.outputs[0] ?? null;
        if (sourceHandle) {
          nextEdges = addEdge(
            {
              source: sourceNode.id,
              target: newNode.id,
              sourceHandle,
              targetHandle: "in",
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
          previewOutput: "out",
          inputSchemas: {},
          isLoadingPreview: false,
          error: null,
        });
      }
    },

    unpackCustomNode: (nodeId) => {
      const currentState = get();
      const target = currentState.nodes.find((n) => n.id === nodeId);
      if (!target || target.data.kind !== "customNode") {
        return;
      }
      const customData: CustomNodeData = target.data;
      if (customData.nodes.length === 0) {
        return;
      }

      const historyFlags = recordHistorySnapshot(currentState);
      const resolvedParams = resolveCustomNodeParams(customData);
      const ts = Date.now();
      const idMap = new Map<string, string>();

      const unpackedNodes: PipelineNode[] = customData.nodes.map((sub, idx) => {
        const newId = `${sub.data.kind}-${ts}-${idx}`;
        idMap.set(sub.id, newId);
        const substituted = applyParamsToNodeData(sub.data, resolvedParams);
        return {
          id: newId,
          type: substituted.kind,
          position: {
            x: target.position.x + idx * 240,
            y: target.position.y,
          },
          data: structuredClone(substituted),
        };
      });

      const entryNewId =
        idMap.get(customData.entryNodeId) ?? unpackedNodes[0].id;
      const exitNewId =
        idMap.get(customData.exitNodeId) ??
        unpackedNodes[unpackedNodes.length - 1].id;

      const internalEdges: Edge[] = customData.edges
        .filter((e) => idMap.has(e.source) && idMap.has(e.target))
        .map((e, idx) => ({
          id: `edge-unpack-${ts}-${idx}`,
          source: idMap.get(e.source)!,
          target: idMap.get(e.target)!,
          ...(e.sourceHandle !== undefined
            ? { sourceHandle: e.sourceHandle }
            : {}),
          ...(e.targetHandle !== undefined
            ? { targetHandle: e.targetHandle }
            : {}),
        }));

      const rewiredEdges: Edge[] = currentState.edges.map((e) => {
        if (e.target === nodeId) {
          const entryNode = unpackedNodes.find((n) => n.id === entryNewId)!;
          const entryDef = getNodeDefinition(entryNode.data.kind);
          return {
            ...e,
            target: entryNewId,
            targetHandle: entryDef.inputs[0] ?? "in",
          };
        }
        if (e.source === nodeId) {
          const exitNode = unpackedNodes.find((n) => n.id === exitNewId)!;
          const exitDef = getNodeDefinition(exitNode.data.kind);
          return {
            ...e,
            source: exitNewId,
            sourceHandle:
              customData.exitOutputHandle ?? exitDef.outputs[0] ?? "out",
          };
        }
        return e;
      });

      const nextNodes = [
        ...currentState.nodes.filter((n) => n.id !== nodeId),
        ...unpackedNodes,
      ];
      const nextEdges = [...rewiredEdges, ...internalEdges];

      set({
        nodes: nextNodes,
        edges: nextEdges,
        selectedNodeId: exitNewId,
        ...historyFlags,
      });
      void get().selectNode(exitNewId);
    },

    updateNodeData: (nodeId, updater) => {
      let prevData: PipelineNodeData | undefined;
      let nextData: PipelineNodeData | undefined;
      const currentState = get();
      const nextNodes = currentState.nodes.map((node) => {
        if (node.id !== nodeId) {
          return node;
        }
        prevData = node.data;
        nextData = updater(node.data);
        return { ...node, data: nextData };
      });

      if (!prevData || !nextData || prevData === nextData) {
        return;
      }

      const historyFlags = recordHistorySnapshot(currentState);
      set({ nodes: nextNodes, ...historyFlags });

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
        set(EMPTY_PREVIEW_STATE);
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
        const historyFlags = recordHistorySnapshot(get());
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
            ...historyFlags,
            ...(wasSelected ? EMPTY_PREVIEW_STATE : {}),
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

    restoreProject: async () => {
      if (restoreProjectPromise) {
        return restoreProjectPromise;
      }

      restoreProjectPromise = (async () => {
        set({ isRestoring: true, error: null });
        try {
          const [savedGraph, restoredFiles] = await Promise.all([
            resolveProjectService().loadGraph(),
            resolveService().restoreAll(),
          ]);
          const restoredSet = new Set(restoredFiles);

          let nodes: PipelineNode[];
          let edges: Edge[];

          if (savedGraph) {
            const hydrated = hydrateSerializedGraph(savedGraph, restoredSet);
            nodes = [...hydrated.nodes];
            for (const fileName of restoredFiles) {
              if (!hydrated.presentSourceFiles.has(fileName)) {
                nodes.push(
                  createSourceNode(fileName, getNextSourceNodePosition(nodes)),
                );
              }
            }
            edges = hydrated.edges;
          } else {
            nodes = [];
            for (const fileName of restoredFiles) {
              nodes.push(
                createSourceNode(fileName, getNextSourceNodePosition(nodes)),
              );
            }
            edges = [];
          }

          set({ nodes, edges, isRestoring: false });

          if (nodes.length > 0 && !get().selectedNodeId) {
            await get().selectNode(nodes[0].id);
          }
          return true;
        } catch (error) {
          set({
            isRestoring: false,
            error: getErrorMessage(error),
          });
          return false;
        } finally {
          restoreProjectPromise = null;
        }
      })();

      return restoreProjectPromise;
    },

    exportSelected: async (format) => {
      const { nodes, edges, selectedNodeId, previewOutput } = get();
      if (!selectedNodeId) {
        return;
      }

      set({ isExporting: true, error: null });
      try {
        const { fileName, blob } = await resolveExportService().exportNode(
          nodes,
          edges,
          selectedNodeId,
          format,
          previewOutput ?? undefined,
        );
        downloadBlob(blob, fileName);
        set({ isExporting: false });
      } catch (error) {
        set({
          isExporting: false,
          error: getErrorMessage(error),
        });
      }
    },

    exportProjectFile: () => {
      const { nodes, edges } = get();
      const json = resolveProjectService().exportProjectJson(nodes, edges);
      const blob = new Blob([json], {
        type: "application/json;charset=utf-8",
      });
      downloadBlob(blob, `sift-project-${Date.now()}.json`);
    },

    importProjectFile: async (text) => {
      if (get().isResetting) {
        return;
      }
      cancelScheduledRefresh();
      previewRequestId += 1;
      set({ error: null });
      try {
        const parsed = resolveProjectService().parseProjectJson(text);
        const availableFiles = await resolveService().restoreAll();
        const availableSet = new Set(availableFiles);

        const hydrated = hydrateSerializedGraph(parsed, availableSet);
        if (hydrated.missingSourceFiles.length > 0) {
          throw new Error(
            `Отсутствуют файлы источников: ${hydrated.missingSourceFiles.join(", ")}`,
          );
        }

        const nextNodes = [...hydrated.nodes];
        for (const fileName of availableFiles) {
          if (!hydrated.presentSourceFiles.has(fileName)) {
            nextNodes.push(
              createSourceNode(fileName, getNextSourceNodePosition(nextNodes)),
            );
          }
        }

        try {
          const { projectDb } = await import("@/storage/project-db");
          await projectDb.clearOntologyData();
        } catch {
          // IndexedDB may be unavailable in non-browser test environments
        }
        try {
          const { useOntologyStore } = await import("./use-ontology-store");
          useOntologyStore.getState().reset();
        } catch {
          // Ignore if ontology store cannot be reset
        }

        set({
          nodes: nextNodes,
          edges: hydrated.edges,
          ...EMPTY_PREVIEW_STATE,
        });

        if (nextNodes.length > 0) {
          await get().selectNode(nextNodes[0].id);
        }
      } catch (error) {
        set({
          isLoadingPreview: false,
          error: getErrorMessage(error),
        });
      }
    },

    newProject: async () => {
      if (get().isResetting) {
        return false;
      }

      cancelScheduledRefresh();
      previewRequestId += 1;
      cancelPendingAutosave();
      set({ isResetting: true, error: null });

      try {
        const svc = resolveService();
        const files = await svc.listFiles();
        await Promise.all(files.map((name) => svc.removeFile(name)));
        await resolvePipelineService().clearJsCache?.();

        historyCaretaker.clear();
        set({
          nodes: [],
          edges: [],
          groups: [],
          canUndo: false,
          canRedo: false,
          ...EMPTY_PREVIEW_STATE,
          isExporting: false,
          isResetting: false,
        });
        syncAutosaveSignature();
        await resolveProjectService().clearProject();
        return true;
      } catch (error) {
        set({
          isResetting: false,
          error: getErrorMessage(error),
        });
        return false;
      }
    },

    autoLayout: () => {
      const { nodes, edges, layoutVersion } = get();
      if (nodes.length === 0) {
        return;
      }
      const nextNodes = computeLayeredLayout(nodes, edges);
      if (nextNodes === nodes) {
        set({ layoutVersion: layoutVersion + 1 });
        return;
      }
      const historyFlags = recordHistorySnapshot(get());
      set({ nodes: nextNodes, layoutVersion: layoutVersion + 1, ...historyFlags });
    },

    applyDslGraph: (nextNodes, nextEdges) => {
      const currentState = get();
      const historyFlags = recordHistorySnapshot(currentState);
      const prevSelected = currentState.selectedNodeId
        ? currentState.nodes.find((n) => n.id === currentState.selectedNodeId)
        : undefined;

      let nextSelectedId: string | null = null;
      if (prevSelected) {
        const matched =
          nextNodes.find((n) => n.id === prevSelected.id) ??
          nextNodes.find(
            (n) =>
              n.data.kind === prevSelected.data.kind &&
              n.data.label === prevSelected.data.label,
          );
        nextSelectedId = matched?.id ?? null;
      }

      if (!nextSelectedId && currentState.selectedNodeId !== null) {
        cancelScheduledRefresh();
        previewRequestId += 1;
      }

      set({
        nodes: nextNodes,
        edges: nextEdges,
        ...historyFlags,
        ...(nextSelectedId
          ? { selectedNodeId: nextSelectedId }
          : EMPTY_PREVIEW_STATE),
      });

      if (nextSelectedId) {
        schedulePreviewRefresh(nextSelectedId, (id) => get().selectNode(id));
      }
    },

    updatePreviewCell: (rowIndex, columnName, value) => {
      const { previewRows } = get();
      if (rowIndex < 0 || rowIndex >= previewRows.length) {
        return;
      }
      const nextRows = previewRows.slice();
      nextRows[rowIndex] = {
        ...nextRows[rowIndex],
        [columnName]: value,
      };
      set({ previewRows: nextRows });
    },

    copyNodes: (nodeIds) => {
      const { nodes, edges } = get();
      const idSet = new Set(nodeIds);
      const picked = nodes.filter((n) => idSet.has(n.id));
      if (picked.length === 0) return;
      const internalEdges = edges.filter(
        (e) => idSet.has(e.source) && idSet.has(e.target),
      );
      set({
        nodeClipboard: {
          nodes: picked.map((n) => structuredClone(n)),
          edges: internalEdges.map((e) => structuredClone(e)),
          mode: "copy",
        },
      });
    },

    cutNodes: (nodeIds) => {
      const { nodes, edges } = get();
      const idSet = new Set(nodeIds);
      const picked = nodes.filter((n) => idSet.has(n.id));
      if (picked.length === 0) return;
      const internalEdges = edges.filter(
        (e) => idSet.has(e.source) && idSet.has(e.target),
      );
      set({
        nodeClipboard: {
          nodes: picked.map((n) => structuredClone(n)),
          edges: internalEdges.map((e) => structuredClone(e)),
          mode: "cut",
        },
      });
    },

    pasteNodes: (position) => {
      const { nodeClipboard, nodes, edges } = get();
      if (!nodeClipboard || nodeClipboard.nodes.length === 0) return;
      historyCaretaker.save(createCurrentMemento(get()));
      set({ canUndo: historyCaretaker.canUndo, canRedo: historyCaretaker.canRedo });

      const minX = Math.min(...nodeClipboard.nodes.map((n) => n.position.x));
      const minY = Math.min(...nodeClipboard.nodes.map((n) => n.position.y));
      const offsetX = position ? position.x - minX : 48;
      const offsetY = position ? position.y - minY : 48;

      if (nodeClipboard.mode === "cut") {
        const cutIds = new Set(nodeClipboard.nodes.map((n) => n.id));
        const nextNodes = nodes.map((n) =>
          cutIds.has(n.id)
            ? {
                ...n,
                position: {
                  x: n.position.x + offsetX,
                  y: n.position.y + offsetY,
                },
              }
            : n,
        );
        set({ nodes: nextNodes, nodeClipboard: null });
        return;
      }

      const ts = Date.now();
      const idMap = new Map<string, string>();
      const clonedNodes: PipelineNode[] = nodeClipboard.nodes.map((n, idx) => {
        const newId = `${n.data.kind}-${ts}-${idx}`;
        idMap.set(n.id, newId);
        return {
          ...structuredClone(n),
          id: newId,
          selected: idx === 0,
          position: {
            x: n.position.x + offsetX,
            y: n.position.y + offsetY,
          },
          data: {
            ...structuredClone(n.data),
            label: `${n.data.label} (копия)`,
          },
        };
      });

      const clonedEdges: Edge[] = nodeClipboard.edges.map((e, idx) => ({
        ...structuredClone(e),
        id: `edge-${ts}-${idx}`,
        source: idMap.get(e.source) ?? e.source,
        target: idMap.get(e.target) ?? e.target,
      }));

      set({
        nodes: [...nodes.map((n) => ({ ...n, selected: false })), ...clonedNodes],
        edges: [...edges, ...clonedEdges],
        selectedNodeId: clonedNodes[0]?.id ?? null,
      });
    },

    createGroup: (nodeIds, label) => {
      const uniqueIds = Array.from(new Set(nodeIds));
      if (uniqueIds.length === 0) return;
      historyCaretaker.save(createCurrentMemento(get()));
      const { groups } = get();
      const id = `group-${Date.now()}`;
      const groupLabel = label?.trim() || `Группа ${groups.length + 1}`;
      set({
        groups: [
          ...groups,
          { id, label: groupLabel, nodeIds: uniqueIds, color: "#38bdf8" },
        ],
        canUndo: historyCaretaker.canUndo,
        canRedo: historyCaretaker.canRedo,
      });
    },

    setGroupColor: (groupId, color) => {
      historyCaretaker.save(createCurrentMemento(get()));
      set((state) => ({
        groups: state.groups.map((g) =>
          g.id === groupId ? { ...g, color } : g,
        ),
        canUndo: historyCaretaker.canUndo,
        canRedo: historyCaretaker.canRedo,
      }));
    },

    addNodeToGroup: (groupId, nodeId) => {
      historyCaretaker.save(createCurrentMemento(get()));
      set((state) => ({
        groups: state.groups.map((g) =>
          g.id === groupId && !g.nodeIds.includes(nodeId)
            ? { ...g, nodeIds: [...g.nodeIds, nodeId] }
            : g,
        ),
        canUndo: historyCaretaker.canUndo,
        canRedo: historyCaretaker.canRedo,
      }));
    },

    removeGroup: (groupId) => {
      historyCaretaker.save(createCurrentMemento(get()));
      set((state) => ({
        groups: state.groups.filter((g) => g.id !== groupId),
        canUndo: historyCaretaker.canUndo,
        canRedo: historyCaretaker.canRedo,
      }));
    },

    undo: () => {
      const previous = historyCaretaker.undo(createCurrentMemento(get()));
      if (!previous) return;
      const snap = previous.getState();
      set({
        nodes: snap.nodes,
        edges: snap.edges,
        groups: snap.groups,
        selectedNodeId: snap.selectedNodeId,
        canUndo: historyCaretaker.canUndo,
        canRedo: historyCaretaker.canRedo,
      });
      if (snap.selectedNodeId) {
        void get().selectNode(snap.selectedNodeId);
      }
    },

    redo: () => {
      const next = historyCaretaker.redo(createCurrentMemento(get()));
      if (!next) return;
      const snap = next.getState();
      set({
        nodes: snap.nodes,
        edges: snap.edges,
        groups: snap.groups,
        selectedNodeId: snap.selectedNodeId,
        canUndo: historyCaretaker.canUndo,
        canRedo: historyCaretaker.canRedo,
      });
      if (snap.selectedNodeId) {
        void get().selectNode(snap.selectedNodeId);
      }
    },
  }));
};

export const usePipelineStore = createPipelineStore();
