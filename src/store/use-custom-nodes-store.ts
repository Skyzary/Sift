import type { Edge, Node } from "@xyflow/react";
import { create } from "zustand";
import { resolveExecutionOrder } from "@/engine/dag";
import { extractParamNamesFromNodes } from "@/engine/nodes/custom-node";
import type {
  CustomNodeData,
  CustomNodeParam,
  CustomNodeSubgraphEdge,
  CustomNodeSubgraphNode,
  PipelineNodeData,
} from "@/engine/types";
import {
  projectDb,
  type CustomNodeTemplateRecord,
} from "@/storage/project-db";

export type CustomNodeTemplate = CustomNodeTemplateRecord;

export interface CreateTemplateOptions {
  name: string;
  description?: string;
  params?: CustomNodeParam[];
}

export function buildCustomNodeDataFromTemplate(
  template: CustomNodeTemplate,
  label?: string,
  paramOverrides?: Record<string, string>,
): CustomNodeData {
  const paramValues: Record<string, string> = {};
  for (const p of template.params) {
    paramValues[p.name] = p.defaultValue;
  }
  if (paramOverrides) {
    for (const [k, v] of Object.entries(paramOverrides)) {
      paramValues[k] = v;
    }
  }

  return {
    kind: "customNode",
    label: label?.trim() || template.name,
    templateName: template.name,
    description: template.description,
    params: template.params.map((p) => ({ ...p })),
    paramValues,
    nodes: structuredClone(template.nodes),
    edges: structuredClone(template.edges),
    entryNodeId: template.entryNodeId,
    exitNodeId: template.exitNodeId,
    ...(template.exitOutputHandle
      ? { exitOutputHandle: template.exitOutputHandle }
      : {}),
  };
}

export function buildTemplateFromNodes(
  selectedNodes: readonly Node<PipelineNodeData>[],
  allEdges: readonly Edge[],
  opts: CreateTemplateOptions,
): CustomNodeTemplate {
  const name = opts.name.trim();
  if (!name) {
    throw new Error("Укажите название кастомной ноды");
  }
  if (selectedNodes.length === 0) {
    throw new Error("Выберите хотя бы одну ноду для создания шаблона");
  }
  if (selectedNodes.some((n) => n.data.kind === "source")) {
    throw new Error("Нода Source не может входить в состав кастомной ноды");
  }

  const idSet = new Set(selectedNodes.map((n) => n.id));
  const internalEdges: CustomNodeSubgraphEdge[] = allEdges
    .filter((e) => idSet.has(e.source) && idSet.has(e.target))
    .map((e) => ({
      source: e.source,
      target: e.target,
      ...(e.sourceHandle !== undefined ? { sourceHandle: e.sourceHandle } : {}),
      ...(e.targetHandle !== undefined ? { targetHandle: e.targetHandle } : {}),
    }));

  const inDegree = new Map<string, number>();
  const outDegree = new Map<string, number>();
  for (const n of selectedNodes) {
    inDegree.set(n.id, 0);
    outDegree.set(n.id, 0);
  }
  for (const e of internalEdges) {
    outDegree.set(e.source, (outDegree.get(e.source) ?? 0) + 1);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  const entries = selectedNodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0);
  const exits = selectedNodes.filter((n) => (outDegree.get(n.id) ?? 0) === 0);

  const entryNode = entries[0] ?? selectedNodes[0];
  const exitNode = exits[exits.length - 1] ?? selectedNodes[selectedNodes.length - 1];

  // Normalize internal IDs deterministically (step_0, step_1, ...) in topological order
  const graphNodes = selectedNodes.map((n) => ({ id: n.id, data: n.data }));
  const ordered = resolveExecutionOrder(graphNodes, internalEdges, exitNode.id);
  const includedIds = new Set(ordered.map((n) => n.id));
  const allOrdered = [
    ...ordered,
    ...graphNodes.filter((n) => !includedIds.has(n.id)),
  ];

  const idMap = new Map<string, string>();
  allOrdered.forEach((n, idx) => {
    idMap.set(n.id, `step_${idx}`);
  });

  const subNodes: CustomNodeSubgraphNode[] = allOrdered.map((n) => ({
    id: idMap.get(n.id)!,
    data: structuredClone(n.data),
  }));

  const subEdges: CustomNodeSubgraphEdge[] = internalEdges.map((e) => ({
    source: idMap.get(e.source)!,
    target: idMap.get(e.target)!,
    ...(e.sourceHandle !== undefined ? { sourceHandle: e.sourceHandle } : {}),
    ...(e.targetHandle !== undefined ? { targetHandle: e.targetHandle } : {}),
  }));

  // Merge user-defined params + auto-detected $param tokens
  const paramMap = new Map<string, CustomNodeParam>();
  for (const p of opts.params ?? []) {
    const cleanName = p.name.trim();
    if (cleanName) {
      paramMap.set(cleanName, { name: cleanName, defaultValue: p.defaultValue });
    }
  }
  for (const detected of extractParamNamesFromNodes(subNodes)) {
    if (!paramMap.has(detected)) {
      paramMap.set(detected, { name: detected, defaultValue: "" });
    }
  }

  return {
    id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    description: opts.description?.trim() ?? "",
    params: Array.from(paramMap.values()),
    nodes: subNodes,
    edges: subEdges,
    entryNodeId: idMap.get(entryNode.id) ?? subNodes[0].id,
    exitNodeId: idMap.get(exitNode.id) ?? subNodes[subNodes.length - 1].id,
    updatedAt: Date.now(),
  };
}

interface CustomNodesStore {
  templates: CustomNodeTemplate[];
  loaded: boolean;
  loadTemplates: () => Promise<void>;
  saveTemplate: (template: CustomNodeTemplate) => Promise<CustomNodeTemplate>;
  removeTemplate: (id: string) => Promise<void>;
}

export const useCustomNodesStore = create<CustomNodesStore>((set, get) => ({
  templates: [],
  loaded: false,

  loadTemplates: async () => {
    try {
      const records = await projectDb.customNodeTemplates
        .orderBy("updatedAt")
        .reverse()
        .toArray();
      set({ templates: records, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },

  saveTemplate: async (template) => {
    const existingByName = get().templates.find(
      (t) => t.name === template.name,
    );
    const record: CustomNodeTemplate = existingByName
      ? { ...template, id: existingByName.id, updatedAt: Date.now() }
      : { ...template, updatedAt: Date.now() };

    set((state) => ({
      templates: [
        record,
        ...state.templates.filter(
          (t) => t.id !== record.id && t.name !== record.name,
        ),
      ],
    }));

    try {
      await projectDb.customNodeTemplates.put(record);
    } catch {
      // IndexedDB may be unavailable in non-browser environments
    }

    return record;
  },

  removeTemplate: async (id) => {
    set((state) => ({
      templates: state.templates.filter((t) => t.id !== id),
    }));
    try {
      await projectDb.customNodeTemplates.delete(id);
    } catch {
      // Ignore storage errors
    }
  },
}));
