import { resolveExecutionOrder } from "../dag";
import type {
  CustomNodeData,
  CustomNodeSubgraphNode,
  GraphEdge,
  GraphNode,
  PipelineNodeData,
} from "../types";
import { compileNode, getNodeDefinition } from "./index";
import { defineNode } from "./types";

const MAX_NESTING_DEPTH = 8;
const PARAM_TOKEN_REGEX = /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g;

export function substituteParamsInString(
  input: string,
  params: Readonly<Record<string, string>>,
): string {
  if (!input.includes("$")) {
    return input;
  }
  return input.replace(PARAM_TOKEN_REGEX, (match, braced?: string, bare?: string) => {
    const key = braced ?? bare;
    if (key && Object.prototype.hasOwnProperty.call(params, key)) {
      return params[key];
    }
    return match;
  });
}

function substituteParamsDeep(
  value: unknown,
  params: Readonly<Record<string, string>>,
): unknown {
  if (typeof value === "string") {
    return substituteParamsInString(value, params);
  }
  if (Array.isArray(value)) {
    return value.map((item) => substituteParamsDeep(item, params));
  }
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      result[k] = substituteParamsDeep(v, params);
    }
    return result;
  }
  return value;
}

export function resolveCustomNodeParams(
  data: Pick<CustomNodeData, "params" | "paramValues">,
): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const param of data.params) {
    resolved[param.name] = param.defaultValue;
  }
  for (const [key, val] of Object.entries(data.paramValues)) {
    if (val !== undefined) {
      resolved[key] = val;
    }
  }
  return resolved;
}

export function applyParamsToNodeData(
  nodeData: PipelineNodeData,
  params: Readonly<Record<string, string>>,
): PipelineNodeData {
  if (Object.keys(params).length === 0) {
    return nodeData;
  }
  return substituteParamsDeep(nodeData, params) as PipelineNodeData;
}

export function extractParamNamesFromNodes(
  nodes: readonly CustomNodeSubgraphNode[],
): string[] {
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      PARAM_TOKEN_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null = PARAM_TOKEN_REGEX.exec(value);
      while (match !== null) {
        const name = match[1] ?? match[2];
        if (name) found.add(name);
        match = PARAM_TOKEN_REGEX.exec(value);
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (value !== null && typeof value === "object") {
      for (const v of Object.values(value as Record<string, unknown>)) {
        walk(v);
      }
    }
  };
  for (const node of nodes) {
    walk(node.data);
  }
  return Array.from(found);
}

let activeNestingDepth = 0;

export const customNodeDef = defineNode<CustomNodeData>({
  kind: "customNode",
  title: "Custom Node",
  description: "Переиспользуемая составная нода с параметрами",
  category: "Кастомные",
  inputs: ["in"],
  outputs: ["out"],
  needsInputColumns: true,
  createData: () => ({
    kind: "customNode",
    label: "Custom Node",
    templateName: "",
    description: "",
    params: [],
    paramValues: {},
    nodes: [],
    edges: [],
    entryNodeId: "",
    exitNodeId: "",
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    if (data.nodes.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    if (activeNestingDepth >= MAX_NESTING_DEPTH) {
      throw new Error(
        `Нода "${data.label}": превышена максимальная глубина вложенности кастомных нод (${MAX_NESTING_DEPTH})`,
      );
    }

    const exitId = data.exitNodeId || data.nodes[data.nodes.length - 1].id;
    const entryId = data.entryNodeId || data.nodes[0].id;
    const innerNodes: GraphNode[] = data.nodes.map((n) => ({
      id: n.id,
      data: n.data,
    }));
    const innerEdges: GraphEdge[] = data.edges;

    const ordered = resolveExecutionOrder(innerNodes, innerEdges, exitId);
    const nodeMap = new Map(innerNodes.map((n) => [n.id, n]));
    const incomingMap = new Map<string, GraphEdge[]>();
    for (const edge of innerEdges) {
      const list = incomingMap.get(edge.target) ?? [];
      list.push(edge);
      incomingMap.set(edge.target, list);
    }

    const resolvedParams = resolveCustomNodeParams(data);
    const outputsByInner = new Map<string, Record<string, string>>();
    const allCtes: { name: string; sql: string }[] = [];

    activeNestingDepth += 1;
    try {
      ordered.forEach((innerNode, idx) => {
        if (innerNode.data.kind === "source") {
          throw new Error(
            `Кастомная нода "${data.label}" не может содержать ноду source`,
          );
        }

        const innerDef = getNodeDefinition(innerNode.data.kind);
        const incoming = incomingMap.get(innerNode.id) ?? [];
        const innerInputs: Record<string, string | undefined> = {};
        const innerInputCols: Record<string, string[] | undefined> = {};

        for (const edge of incoming) {
          const parentInner = nodeMap.get(edge.source);
          if (!parentInner) continue;
          const parentDef = getNodeDefinition(parentInner.data.kind);
          const parentOuts = outputsByInner.get(edge.source);
          if (!parentOuts) continue;
          const targetHandle = edge.targetHandle ?? innerDef.inputs[0] ?? "in";
          const sourceHandle =
            edge.sourceHandle ?? parentDef.outputs[0] ?? "out";
          const parentCte = parentOuts[sourceHandle];
          if (parentCte) {
            innerInputs[targetHandle] = parentCte;
          }
        }

        // Feed outer custom node input into entry node (or any unconnected first input)
        const primaryInput = innerDef.inputs[0];
        if (
          primaryInput &&
          !innerInputs[primaryInput] &&
          (innerNode.id === entryId || incoming.length === 0)
        ) {
          innerInputs[primaryInput] = parent;
          if (ctx.inputColumns.in) {
            innerInputCols[primaryInput] = ctx.inputColumns.in;
          }
        }

        for (const requiredHandle of innerDef.inputs) {
          if (!innerInputs[requiredHandle]) {
            throw new Error(
              `Кастомная нода "${data.label}" → "${innerNode.data.label}": не подключён вход "${requiredHandle}"`,
            );
          }
        }

        const substitutedData = applyParamsToNodeData(
          innerNode.data,
          resolvedParams,
        );
        const innerCteName =
          idx === ordered.length - 1 ? ctx.cteName : `${ctx.cteName}_sub_${idx}`;

        const compiled = compileNode(substitutedData, {
          cteName: innerCteName,
          inputs: innerInputs,
          inputColumns: innerInputCols,
          inputColumnTypes:
            innerNode.id === entryId ? ctx.inputColumnTypes : undefined,
        });

        allCtes.push(...compiled.ctes);
        outputsByInner.set(innerNode.id, compiled.outputs);
      });
    } finally {
      activeNestingDepth -= 1;
    }

    const exitNode = nodeMap.get(exitId);
    const exitDef = exitNode ? getNodeDefinition(exitNode.data.kind) : null;
    const exitHandle =
      data.exitOutputHandle ?? exitDef?.outputs[0] ?? "out";
    const finalCte = outputsByInner.get(exitId)?.[exitHandle];

    if (!finalCte) {
      throw new Error(
        `Кастомная нода "${data.label}": не удалось получить выход "${exitHandle}"`,
      );
    }

    return {
      ctes: allCtes,
      outputs: { out: finalCte },
    };
  },
  summary: (data) => {
    const name = data.templateName.trim();
    const stepsCount = data.nodes.length;
    if (name) {
      const paramCount = data.params.length;
      return paramCount > 0
        ? `${name} (${stepsCount} ш., ${paramCount} пар.)`
        : `${name} (${stepsCount} ш.)`;
    }
    return stepsCount > 0 ? `Шагов: ${stepsCount}` : "Пустой шаблон";
  },
});
