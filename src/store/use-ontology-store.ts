import {
  addEdge,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { create } from "zustand";
import { computeLayeredLayout, type LayoutOptions } from "@/engine/layout";
import { getActionService, getOntologyService } from "@/services";
import type {
  ObjectInstance,
  ObjectTypeMeta,
  SearchAroundGroup,
} from "@/services/ontology-service";
import type { AuditLogEntry } from "@/storage/project-db";
import { downloadBlob } from "@/utils/download";
import { usePipelineStore } from "./use-pipeline-store";

export interface ObjectInstanceNodeData extends Record<string, unknown> {
  instance: ObjectInstance;
}

export type OntologyFlowNode = Node<ObjectInstanceNodeData>;

function instanceNodeId(typeName: string, primaryKey: string): string {
  return `${typeName}:${primaryKey}`;
}

const ONTOLOGY_LAYOUT_OPTIONS: LayoutOptions = {
  horizontalGap: 320,
  verticalGap: 110,
};

let searchRequestId = 0;
let ontologyRequestId = 0;
let searchAroundRequestId = 0;
let graphVersion = 0;

function mergeNeighboursIntoGraph(
  nodes: OntologyFlowNode[],
  edges: Edge[],
  centerId: string,
  items: { linkName: string; instance: ObjectInstance }[],
): {
  nodes: OntologyFlowNode[];
  edges: Edge[];
  topologyChanged: boolean;
  dataChanged: boolean;
} {
  const nodeMap = new Map<string, OntologyFlowNode>();
  for (const n of nodes) {
    nodeMap.set(n.id, n);
  }

  if (!nodeMap.has(centerId)) {
    return { nodes, edges, topologyChanged: false, dataChanged: false };
  }

  let nextEdges = [...edges];
  const existingEdgeIds = new Set(nextEdges.map((e) => e.id));
  let topologyChanged = false;
  let dataChanged = false;

  for (const item of items) {
    const nid = instanceNodeId(
      item.instance.typeName,
      item.instance.primaryKey,
    );
    const existingNode = nodeMap.get(nid);
    if (!existingNode) {
      nodeMap.set(nid, {
        id: nid,
        type: "objectInstance",
        position: { x: 0, y: 0 },
        data: { instance: item.instance },
      });
      topologyChanged = true;
    } else if (existingNode.data.instance !== item.instance) {
      nodeMap.set(nid, {
        ...existingNode,
        data: { instance: item.instance },
      });
      dataChanged = true;
    }

    const edgeId = `${centerId}->${nid}:${item.linkName}`;
    if (!existingEdgeIds.has(edgeId)) {
      existingEdgeIds.add(edgeId);
      nextEdges = addEdge(
        {
          id: edgeId,
          source: centerId,
          target: nid,
          label: item.linkName,
        },
        nextEdges,
      );
      topologyChanged = true;
    }
  }

  if (!topologyChanged && !dataChanged) {
    return { nodes, edges, topologyChanged: false, dataChanged: false };
  }

  const nextNodes = Array.from(nodeMap.values());
  return {
    nodes: topologyChanged
      ? computeLayeredLayout(nextNodes, nextEdges, ONTOLOGY_LAYOUT_OPTIONS)
      : nextNodes,
    edges: nextEdges,
    topologyChanged,
    dataChanged,
  };
}

interface OntologyStore {
  objectTypes: ObjectTypeMeta[];
  searchResults: ObjectInstance[];
  nodes: OntologyFlowNode[];
  edges: Edge[];
  selectedObject: ObjectInstance | null;
  searchAroundPreview: SearchAroundGroup[];
  searchAroundLoading: boolean;
  searchAroundSearched: boolean;
  searchAroundError: string | null;
  auditLog: AuditLogEntry[];
  layoutVersion: number;
  loading: boolean;
  error: string | null;

  onNodesChange: OnNodesChange<OntologyFlowNode>;
  onEdgesChange: OnEdgesChange<Edge>;

  reset: () => Promise<void>;
  loadOntology: () => Promise<void>;
  search: (typeName: string, query: string) => Promise<void>;
  focusObject: (instance: ObjectInstance) => Promise<void>;
  previewSearchAround: (
    typeName: string,
    primaryKey: string,
    query?: string,
    limit?: number,
  ) => Promise<void>;
  addNeighboursToGraph: (
    centerType: string,
    centerPk: string,
    linkName: string,
    objects: ObjectInstance[],
  ) => void;
  expandObject: (typeName: string, primaryKey: string) => Promise<void>;
  editProperty: (
    typeName: string,
    primaryKey: string,
    property: string,
    newValue: string,
  ) => Promise<boolean>;
  createLink: (input: {
    linkName: string;
    sourceType: string;
    sourcePk: string;
    targetType: string;
    targetPk: string;
  }) => Promise<boolean>;
  loadAuditLog: () => Promise<void>;
  exportOntologyModel: () => Promise<void>;
  autoLayout: () => void;
  clearGraph: () => void;
}

const EMPTY_GRAPH_STATE = {
  nodes: [] as OntologyFlowNode[],
  edges: [] as Edge[],
  selectedObject: null as ObjectInstance | null,
  searchAroundPreview: [] as SearchAroundGroup[],
  searchAroundLoading: false,
  searchAroundSearched: false,
  searchAroundError: null as string | null,
};

const EMPTY_ONTOLOGY_STATE = {
  objectTypes: [] as ObjectTypeMeta[],
  searchResults: [] as ObjectInstance[],
  ...EMPTY_GRAPH_STATE,
  auditLog: [] as AuditLogEntry[],
  layoutVersion: 0,
  loading: false,
  error: null as string | null,
};

export const useOntologyStore = create<OntologyStore>((set, get) => ({
  ...EMPTY_ONTOLOGY_STATE,

  onNodesChange: (changes) => {
    set({ nodes: changes.applyTo(get().nodes) });
  },

  onEdgesChange: (changes) => {
    set({ edges: changes.applyTo(get().edges) });
  },

  reset: async () => {
    ontologyRequestId += 1;
    searchRequestId += 1;
    searchAroundRequestId += 1;
    graphVersion += 1;
    set({ ...EMPTY_ONTOLOGY_STATE });
    await getOntologyService().reset();
  },

  loadOntology: async () => {
    const reqId = ++ontologyRequestId;
    searchRequestId += 1;
    searchAroundRequestId += 1;
    graphVersion += 1;
    set({
      loading: true,
      error: null,
      searchResults: [],
      ...EMPTY_GRAPH_STATE,
    });
    try {
      const { nodes, edges } = usePipelineStore.getState();
      const ontologyService = getOntologyService();
      const actionService = getActionService();
      const { objectTypes } = await ontologyService.build(nodes, edges);
      if (reqId !== ontologyRequestId) {
        return;
      }
      const auditLog = await actionService.getAuditLog();
      if (reqId !== ontologyRequestId) {
        return;
      }

      set({
        objectTypes,
        auditLog,
        loading: false,
      });

      if (objectTypes.length > 0) {
        await get().search(objectTypes[0].name, "");
      } else {
        set({ searchResults: [] });
      }
    } catch (error) {
      if (reqId !== ontologyRequestId) {
        return;
      }
      set({
        objectTypes: [],
        searchResults: [],
        nodes: [],
        edges: [],
        selectedObject: null,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  search: async (typeName, query) => {
    const reqId = ++searchRequestId;
    if (!typeName) {
      set({ searchResults: [], loading: false });
      return;
    }
    set({ loading: true, error: null });
    try {
      const searchResults = await getOntologyService().searchObjects(
        typeName,
        query,
        50,
      );
      if (reqId !== searchRequestId) {
        return;
      }
      set({ searchResults, loading: false });
    } catch (error) {
      if (reqId !== searchRequestId) {
        return;
      }
      set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  focusObject: async (instance) => {
    searchAroundRequestId += 1;
    const id = instanceNodeId(instance.typeName, instance.primaryKey);
    const existing = get().nodes.find((n) => n.id === id);

    const resetPreview = {
      searchAroundPreview: [] as SearchAroundGroup[],
      searchAroundLoading: false,
      searchAroundSearched: false,
      searchAroundError: null as string | null,
    };

    if (!existing) {
      const nextNode: OntologyFlowNode = {
        id,
        type: "objectInstance",
        position: { x: 320, y: 220 },
        data: { instance },
      };
      set({
        nodes: [...get().nodes, nextNode],
        selectedObject: instance,
        ...resetPreview,
      });
    } else {
      set({
        nodes: get().nodes.map((n) =>
          n.id === id ? { ...n, data: { instance } } : n,
        ),
        selectedObject: instance,
        ...resetPreview,
      });
    }
  },

  previewSearchAround: async (typeName, primaryKey, query = "", limit = 10) => {
    const reqId = ++searchAroundRequestId;
    set({
      searchAroundLoading: true,
      searchAroundError: null,
      searchAroundSearched: false,
      error: null,
    });
    try {
      const groups = await getOntologyService().searchAround(
        typeName,
        primaryKey,
        { query, limit },
      );
      if (reqId !== searchAroundRequestId) {
        return;
      }
      const current = get().selectedObject;
      if (
        !current ||
        current.typeName !== typeName ||
        current.primaryKey !== primaryKey
      ) {
        return;
      }
      set({
        searchAroundPreview: groups,
        searchAroundLoading: false,
        searchAroundSearched: true,
        searchAroundError: null,
      });
    } catch (error) {
      if (reqId !== searchAroundRequestId) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      set({
        searchAroundPreview: [],
        searchAroundLoading: false,
        searchAroundSearched: false,
        searchAroundError: message,
        error: message,
      });
    }
  },

  addNeighboursToGraph: (centerType, centerPk, linkName, objects) => {
    if (objects.length === 0) {
      return;
    }
    const centerId = instanceNodeId(centerType, centerPk);
    const merged = mergeNeighboursIntoGraph(
      get().nodes,
      get().edges,
      centerId,
      objects.map((instance) => ({ linkName, instance })),
    );
    if (!merged.topologyChanged && !merged.dataChanged) {
      return;
    }
    set({
      nodes: merged.nodes,
      edges: merged.edges,
      ...(merged.topologyChanged
        ? { layoutVersion: get().layoutVersion + 1 }
        : {}),
    });
  },

  expandObject: async (typeName, primaryKey) => {
    const reqId = ontologyRequestId;
    const currentGraphVersion = graphVersion;
    set({ loading: true, error: null });
    try {
      const ontologyService = getOntologyService();
      const groups = await ontologyService.searchAround(typeName, primaryKey);
      if (reqId !== ontologyRequestId) {
        return;
      }
      if (currentGraphVersion !== graphVersion) {
        set({ loading: false });
        return;
      }
      const centerId = instanceNodeId(typeName, primaryKey);
      let baseNodes = get().nodes;
      let centerAdded = false;

      if (!baseNodes.some((n) => n.id === centerId)) {
        const inst = await ontologyService.getObject(typeName, primaryKey);
        if (reqId !== ontologyRequestId) {
          return;
        }
        if (currentGraphVersion !== graphVersion) {
          set({ loading: false });
          return;
        }
        if (inst) {
          baseNodes = [
            ...baseNodes,
            {
              id: centerId,
              type: "objectInstance",
              position: { x: 320, y: 220 },
              data: { instance: inst },
            },
          ];
          centerAdded = true;
        }
      }

      const flatNeighbours: { linkName: string; instance: ObjectInstance }[] =
        [];
      for (const group of groups) {
        for (const obj of group.objects) {
          flatNeighbours.push({ linkName: group.linkName, instance: obj });
        }
      }

      const merged = mergeNeighboursIntoGraph(
        baseNodes,
        get().edges,
        centerId,
        flatNeighbours,
      );

      set({
        nodes: merged.nodes,
        edges: merged.edges,
        ...(merged.topologyChanged || centerAdded
          ? { layoutVersion: get().layoutVersion + 1 }
          : {}),
        loading: false,
      });
    } catch (error) {
      if (reqId !== ontologyRequestId) {
        return;
      }
      if (currentGraphVersion !== graphVersion) {
        set({ loading: false });
        return;
      }
      set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  editProperty: async (typeName, primaryKey, property, newValue) => {
    const currentGraphVersion = graphVersion;
    set({ error: null });
    try {
      const actionService = getActionService();
      const ontologyService = getOntologyService();
      await actionService.editProperty({
        typeName,
        primaryKey,
        property,
        newValue,
      });

      const refreshed = await ontologyService.getObject(typeName, primaryKey);
      const auditLog = await actionService.getAuditLog();

      if (refreshed) {
        const nid = instanceNodeId(typeName, primaryKey);
        const stillSameGraph = currentGraphVersion === graphVersion;
        const currentSelected = get().selectedObject;
        const shouldUpdateSelected =
          stillSameGraph &&
          currentSelected !== null &&
          currentSelected.typeName === typeName &&
          currentSelected.primaryKey === primaryKey;
        set({
          ...(shouldUpdateSelected ? { selectedObject: refreshed } : {}),
          auditLog,
          ...(stillSameGraph
            ? {
                nodes: get().nodes.map((n) =>
                  n.id === nid ? { ...n, data: { instance: refreshed } } : n,
                ),
              }
            : {}),
          searchResults: get().searchResults.map((r) =>
            r.typeName === typeName && r.primaryKey === primaryKey
              ? refreshed
              : r,
          ),
        });
      } else {
        set({ auditLog });
      }
      return true;
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  },

  createLink: async (input) => {
    set({ error: null });
    try {
      const actionService = getActionService();
      await actionService.createLink(input);
      const auditLog = await actionService.getAuditLog();
      searchAroundRequestId += 1;
      set({
        auditLog,
        searchAroundPreview: [],
        searchAroundLoading: false,
        searchAroundSearched: false,
        searchAroundError: null,
      });
      await get().expandObject(input.sourceType, input.sourcePk);
      return true;
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  },

  loadAuditLog: async () => {
    const auditLog = await getActionService().getAuditLog();
    set({ auditLog });
  },

  exportOntologyModel: async () => {
    set({ loading: true, error: null });
    try {
      const { nodes, edges } = usePipelineStore.getState();
      const { fileName, blob } = await getOntologyService().exportOntologyDuckDb(
        nodes,
        edges,
      );
      downloadBlob(blob, fileName);
      set({ loading: false });
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
  autoLayout: () => {
    const { nodes, edges, layoutVersion } = get();
    if (nodes.length === 0) {
      return;
    }
    const nextNodes = computeLayeredLayout(
      nodes,
      edges,
      ONTOLOGY_LAYOUT_OPTIONS,
    );
    if (nextNodes === nodes) {
      set({ layoutVersion: layoutVersion + 1 });
      return;
    }
    set({ nodes: nextNodes, layoutVersion: layoutVersion + 1 });
  },

  clearGraph: () => {
    graphVersion += 1;
    searchAroundRequestId += 1;
    const state = get();
    if (
      state.nodes.length === 0 &&
      state.edges.length === 0 &&
      state.selectedObject === null &&
      state.searchAroundPreview.length === 0 &&
      !state.searchAroundLoading &&
      !state.searchAroundSearched &&
      state.searchAroundError === null
    ) {
      return;
    }
    set({ ...EMPTY_GRAPH_STATE });
  },
}));

export default useOntologyStore;
