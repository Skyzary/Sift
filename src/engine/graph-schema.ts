import { z } from "zod";
import type { PipelineNodeData } from "./types";

const FilterOperatorSchema = z.enum([
  "=",
  "!=",
  ">",
  ">=",
  "<",
  "<=",
  "LIKE",
  "ILIKE",
  "IS NULL",
  "IS NOT NULL",
]);

const FilterConditionSchema = z.object({
  id: z.string(),
  column: z.string(),
  operator: FilterOperatorSchema,
  value: z.string(),
  combinator: z.enum(["AND", "OR"]).optional(),
});

const CleanRuleSchema = z.object({
  id: z.string(),
  column: z.string(),
  trim: z.boolean(),
  collapseSpaces: z.boolean().optional(),
  caseTransform: z.enum(["none", "lower", "upper", "title"]),
  coalesceValue: z.string(),
});

const SelectRenameSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
});

const CastTargetTypeSchema = z.enum([
  "VARCHAR",
  "BIGINT",
  "DOUBLE",
  "DATE",
  "TIMESTAMP",
  "BOOLEAN",
]);

const CastRuleSchema = z.object({
  id: z.string(),
  column: z.string(),
  type: CastTargetTypeSchema,
  tryCast: z.boolean(),
});

const FormulaFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  expression: z.string(),
});

const AggregateFnSchema = z.enum([
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
  "COUNT_DISTINCT",
  "LIST",
]);

const AggregationSpecSchema = z.object({
  id: z.string(),
  column: z.string(),
  fn: AggregateFnSchema,
  alias: z.string(),
});

const JoinTypeSchema = z.enum([
  "INNER",
  "LEFT",
  "RIGHT",
  "FULL",
  "SEMI",
  "ANTI",
]);

const JoinKeyPairSchema = z.object({
  id: z.string(),
  left: z.string(),
  right: z.string(),
});

export const PipelineNodeDataSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("source"),
    label: z.string(),
    fileName: z.string().min(1),
  }),
  z.object({
    kind: z.literal("filter"),
    label: z.string(),
    combinator: z.enum(["AND", "OR"]),
    conditions: z.array(FilterConditionSchema),
  }),
  z.object({
    kind: z.literal("clean"),
    label: z.string(),
    rules: z.array(CleanRuleSchema),
  }),
  z.object({
    kind: z.literal("select"),
    label: z.string(),
    mode: z.enum(["keep", "drop"]),
    columns: z.array(z.string()),
    renames: z.array(SelectRenameSchema),
  }),
  z.object({
    kind: z.literal("cast"),
    label: z.string(),
    casts: z.array(CastRuleSchema),
  }),
  z.object({
    kind: z.literal("formula"),
    label: z.string(),
    fields: z.array(FormulaFieldSchema),
  }),
  z.object({
    kind: z.literal("deduplicate"),
    label: z.string(),
    keys: z.array(z.string()),
    orderBy: z.string(),
    orderDir: z.enum(["ASC", "DESC"]),
  }),
  z.object({
    kind: z.literal("aggregate"),
    label: z.string(),
    groupBy: z.array(z.string()),
    aggregations: z.array(AggregationSpecSchema),
  }),
  z.object({
    kind: z.literal("join"),
    label: z.string(),
    joinType: JoinTypeSchema,
    keys: z.array(JoinKeyPairSchema),
    rightSuffix: z.string(),
  }),
  z.object({
    kind: z.literal("union"),
    label: z.string(),
    distinct: z.boolean(),
  }),
  z.object({
    kind: z.literal("objectType"),
    label: z.string(),
    name: z.string(),
    primaryKey: z.string(),
    titleColumn: z.string(),
    properties: z.array(z.string()),
    links: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        foreignKey: z.string(),
        targetObjectType: z.string(),
      }),
    ),
  }),
  z.object({
    kind: z.literal("linkType"),
    label: z.string(),
    name: z.string(),
    sourceObjectType: z.string(),
    sourceKey: z.string(),
    targetObjectType: z.string(),
    targetKey: z.string(),
  }),
]);

export const SerializedNodeSchema = z
  .object({
    id: z.string().min(1),
    type: z.string(),
    position: z.object({
      x: z.number(),
      y: z.number(),
    }),
    data: PipelineNodeDataSchema,
  })
  .refine((node) => node.type === node.data.kind, {
    message: "Node type must match data.kind",
    path: ["type"],
  });

export const SerializedEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().nullable().optional(),
  targetHandle: z.string().nullable().optional(),
});

export const SerializedGraphSchema = z.object({
  version: z.literal(1),
  nodes: z.array(SerializedNodeSchema),
  edges: z.array(SerializedEdgeSchema),
});

export type SerializedNode = z.infer<typeof SerializedNodeSchema>;
export type SerializedEdge = z.infer<typeof SerializedEdgeSchema>;
export type SerializedGraph = z.infer<typeof SerializedGraphSchema>;

export function serializeGraph(
  nodes: {
    id: string;
    type?: string;
    position: { x: number; y: number };
    data: PipelineNodeData;
  }[],
  edges: {
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }[],
): SerializedGraph {
  return {
    version: 1,
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.data.kind,
      position: { x: n.position.x, y: n.position.y },
      data: n.data as SerializedNode["data"],
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      ...(e.sourceHandle !== undefined ? { sourceHandle: e.sourceHandle } : {}),
      ...(e.targetHandle !== undefined ? { targetHandle: e.targetHandle } : {}),
    })),
  };
}
