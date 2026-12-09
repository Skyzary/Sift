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

interface OntologyStore {
  objectTypes: ObjectTypeMeta[];
  searchResults: ObjectInstance[];
  nodes: OntologyFlowNode[];
  edges: Edge[];
  selectedObject: ObjectInstance | null;
  searchAroundPreview: SearchAroundGroup[];
  searchAroundLoading: boolean;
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
}

const EMPTY_ONTOLOGY_STATE = {
  objectTypes: [] as ObjectTypeMeta[],
  searchResults: [] as ObjectInstance[],
  nodes: [] as OntologyFlowNode[],
  edges: [] as Edge[],
  selectedObject: null as ObjectInstance | null,
  searchAroundPreview: [] as SearchAroundGroup[],
  searchAroundLoading: false,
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
    set({ ...EMPTY_ONTOLOGY_STATE });
    await getOntologyService().reset();
  },

  loadOntology: async () => {
    const reqId = ++ontologyRequestId;
    searchRequestId += 1;
    set({
      loading: true,
      error: null,
      nodes: [],
      edges: [],
      selectedObject: null,
      searchResults: [],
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
    const id = instanceNodeId(instance.typeName, instance.primaryKey);
    const existing = get().nodes.find((n) => n.id === id);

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
        searchAroundPreview: [],
      });
    } else {
      set({
        nodes: get().nodes.map((n) =>
          n.id === id ? { ...n, data: { instance } } : n,
        ),
        selectedObject: instance,
        searchAroundPreview: [],
      });
    }
  },

  previewSearchAround: async (typeName, primaryKey, query = "", limit = 10) => {
    set({ searchAroundLoading: true, error: null });
    try {
      const groups = await getOntologyService().searchAround(typeName, primaryKey, {
        query,
        limit,
      });
      set({ searchAroundPreview: groups, searchAroundLoading: false });
    } catch (error) {
      set({
        searchAroundLoading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  addNeighboursToGraph: (centerType, centerPk, linkName, objects) => {
    const centerId = instanceNodeId(centerType, centerPk);
    let nextNodes = [...get().nodes];
    let nextEdges = [...get().edges];

    for (const obj of objects) {
      const nid = instanceNodeId(obj.typeName, obj.primaryKey);
      if (!nextNodes.some((n) => n.id === nid)) {
        nextNodes.push({
          id: nid,
          type: "objectInstance",
          position: { x: 0, y: 0 },
          data: { instance: obj },
        });
      } else {
        nextNodes = nextNodes.map((n) =>
          n.id === nid ? { ...n, data: { instance: obj } } : n,
        );
      }

      const edgeId = `${centerId}->${nid}:${linkName}`;
      if (!nextEdges.some((e) => e.id === edgeId)) {
        nextEdges = addEdge(
          {
            id: edgeId,
            source: centerId,
            target: nid,
            label: linkName,
          },
          nextEdges,
        );
      }
    }

    set({
      nodes: computeLayeredLayout(nextNodes, nextEdges, {
        horizontalGap: 320,
        verticalGap: 110,
      }),
      edges: nextEdges,
    });
  },

  expandObject: async (typeName, primaryKey) => {
    const reqId = ontologyRequestId;
    set({ loading: true, error: null });
    try {
      const ontologyService = getOntologyService();
      const groups = await ontologyService.searchAround(typeName, primaryKey);
      if (reqId !== ontologyRequestId) {
        return;
      }
      const centerId = instanceNodeId(typeName, primaryKey);

      const nodeMap = new Map<string, OntologyFlowNode>();
      for (const n of get().nodes) {
        nodeMap.set(n.id, n);
      }

      let centerNode = nodeMap.get(centerId);
      if (!centerNode) {
        const inst = await ontologyService.getObject(typeName, primaryKey);
        if (reqId !== ontologyRequestId) {
          return;
        }
        if (inst) {
          centerNode = {
            id: centerId,
            type: "objectInstance",
            position: { x: 320, y: 220 },
            data: { instance: inst },
          };
          nodeMap.set(centerId, centerNode);
        }
      }

      const flatNeighbours: { linkName: string; instance: ObjectInstance }[] =
        [];
      for (const group of groups) {
        for (const obj of group.objects) {
          flatNeighbours.push({ linkName: group.linkName, instance: obj });
        }
      }

      let nextEdges = [...get().edges];
      const existingEdgeIds = new Set(nextEdges.map((e) => e.id));

      for (const item of flatNeighbours) {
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
        } else {
          nodeMap.set(nid, {
            ...existingNode,
            data: { instance: item.instance },
          });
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
        }
      }

      set({
        nodes: computeLayeredLayout(
          Array.from(nodeMap.values()),
          nextEdges,
          ONTOLOGY_LAYOUT_OPTIONS,
        ),
        edges: nextEdges,
        layoutVersion: get().layoutVersion + 1,
        loading: false,
      });
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  editProperty: async (typeName, primaryKey, property, newValue) => {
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
        set({
          selectedObject: refreshed,
          auditLog,
          nodes: get().nodes.map((n) =>
            n.id === nid ? { ...n, data: { instance: refreshed } } : n,
          ),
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
      set({ auditLog });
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
<<<<<<< HEAD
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
=======
    const { nodes, edges } = get();
    set({ nodes: computeLayeredLayout(nodes, edges) });
  },

  reset: () => {
    set({
      objectTypes: [],
      searchResults: [],
      nodes: [],
      edges: [],
      selectedObject: null,
      searchAroundPreview: [],
      searchAroundLoading: false,
      auditLog: [],
      loading: false,
      error: null,
    });
>>>>>>> 81f5c02 (feat(ontology): add smart filtering, limit, and selective adding to Search Around)
  },
}));

export default useOntologyStore;
