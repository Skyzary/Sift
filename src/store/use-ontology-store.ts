import {
  addEdge,
  type Edge,
  type Node,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { create } from "zustand";
import { actionService, ontologyService } from "@/services";
import type {
  ObjectInstance,
  ObjectTypeMeta,
} from "@/services/ontology-service";
import type { AuditLogEntry } from "@/storage/project-db";
import { downloadBlob } from "@/utils/download";
import { usePipelineStore } from "./use-pipline-store";

export interface ObjectInstanceNodeData extends Record<string, unknown> {
  instance: ObjectInstance;
}

export type OntologyFlowNode = Node<ObjectInstanceNodeData>;

function instanceNodeId(typeName: string, primaryKey: string): string {
  return `${typeName}:${primaryKey}`;
}

interface OntologyStore {
  objectTypes: ObjectTypeMeta[];
  searchResults: ObjectInstance[];
  nodes: OntologyFlowNode[];
  edges: Edge[];
  selectedObject: ObjectInstance | null;
  auditLog: AuditLogEntry[];
  loading: boolean;
  error: string | null;

  onNodesChange: OnNodesChange<OntologyFlowNode>;
  onEdgesChange: OnEdgesChange<Edge>;

  loadOntology: () => Promise<void>;
  search: (typeName: string, query: string) => Promise<void>;
  focusObject: (instance: ObjectInstance) => Promise<void>;
  expandObject: (typeName: string, primaryKey: string) => Promise<void>;
  editProperty: (
    typeName: string,
    primaryKey: string,
    property: string,
    newValue: string,
  ) => Promise<void>;
  createLink: (input: {
    linkName: string;
    sourceType: string;
    sourcePk: string;
    targetType: string;
    targetPk: string;
  }) => Promise<void>;
  loadAuditLog: () => Promise<void>;
  exportOntologyModel: () => Promise<void>;
}

export const useOntologyStore = create<OntologyStore>((set, get) => ({
  objectTypes: [],
  searchResults: [],
  nodes: [],
  edges: [],
  selectedObject: null,
  auditLog: [],
  loading: false,
  error: null,

  onNodesChange: (changes) => {
    set({ nodes: changes.applyTo(get().nodes) });
  },

  onEdgesChange: (changes) => {
    set({ edges: changes.applyTo(get().edges) });
  },

  loadOntology: async () => {
    set({ loading: true, error: null });
    try {
      const { nodes, edges } = usePipelineStore.getState();
      const { objectTypes } = await ontologyService.build(nodes, edges);
      const auditLog = await actionService.getAuditLog();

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
      set({
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  search: async (typeName, query) => {
    if (!typeName) {
      set({ searchResults: [] });
      return;
    }
    set({ loading: true, error: null });
    try {
      const searchResults = await ontologyService.searchObjects(
        typeName,
        query,
        50,
      );
      set({ searchResults, loading: false });
    } catch (error) {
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
      set({ nodes: [...get().nodes, nextNode], selectedObject: instance });
    } else {
      set({
        nodes: get().nodes.map((n) =>
          n.id === id ? { ...n, data: { instance } } : n,
        ),
        selectedObject: instance,
      });
    }
  },

  expandObject: async (typeName, primaryKey) => {
    set({ loading: true, error: null });
    try {
      const groups = await ontologyService.searchAround(typeName, primaryKey);
      const centerId = instanceNodeId(typeName, primaryKey);
      let nextNodes = [...get().nodes];
      let nextEdges = [...get().edges];

      let centerNode = nextNodes.find((n) => n.id === centerId);
      if (!centerNode) {
        const inst = await ontologyService.getObject(typeName, primaryKey);
        if (inst) {
          centerNode = {
            id: centerId,
            type: "objectInstance",
            position: { x: 320, y: 220 },
            data: { instance: inst },
          };
          nextNodes.push(centerNode);
        }
      }

      const cx = centerNode?.position.x ?? 320;
      const cy = centerNode?.position.y ?? 220;

      const flatNeighbours: { linkName: string; instance: ObjectInstance }[] =
        [];
      for (const group of groups) {
        for (const obj of group.objects) {
          flatNeighbours.push({ linkName: group.linkName, instance: obj });
        }
      }

      const radius = 260;
      flatNeighbours.forEach((item, index) => {
        const nid = instanceNodeId(
          item.instance.typeName,
          item.instance.primaryKey,
        );
        if (!nextNodes.some((n) => n.id === nid)) {
          const angle =
            (2 * Math.PI * index) / Math.max(1, flatNeighbours.length);
          nextNodes = [
            ...nextNodes,
            {
              id: nid,
              type: "objectInstance",
              position: {
                x: Math.round(cx + radius * Math.cos(angle)),
                y: Math.round(cy + radius * Math.sin(angle)),
              },
              data: { instance: item.instance },
            },
          ];
        } else {
          nextNodes = nextNodes.map((n) =>
            n.id === nid ? { ...n, data: { instance: item.instance } } : n,
          );
        }

        const edgeId = `${centerId}->${nid}:${item.linkName}`;
        if (!nextEdges.some((e) => e.id === edgeId)) {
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
      });

      set({ nodes: nextNodes, edges: nextEdges, loading: false });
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
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  createLink: async (input) => {
    set({ error: null });
    try {
      await actionService.createLink(input);
      const auditLog = await actionService.getAuditLog();
      set({ auditLog });
      await get().expandObject(input.sourceType, input.sourcePk);
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  loadAuditLog: async () => {
    const auditLog = await actionService.getAuditLog();
    set({ auditLog });
  },

  exportOntologyModel: async () => {
    set({ loading: true, error: null });
    try {
      const { nodes, edges } = usePipelineStore.getState();
      const { fileName, blob } = await ontologyService.exportOntologyDuckDb(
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
}));

export default useOntologyStore;
