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

const WindowFnSchema = z.enum([
  "ROW_NUMBER",
  "RANK",
  "DENSE_RANK",
  "LAG",
  "LEAD",
  "CUMULATIVE_SUM",
  "MOVING_AVG",
]);

const WindowOrderSpecSchema = z.object({
  id: z.string(),
  column: z.string(),
  dir: z.enum(["ASC", "DESC"]),
});

const WindowFunctionSpecSchema = z.object({
  id: z.string(),
  fn: WindowFnSchema,
  column: z.string(),
  offset: z.number(),
  alias: z.string(),
});

const PivotAggregateSchema = z.enum(["SUM", "AVG", "MIN", "MAX", "COUNT"]);

const JsonOperationSchema = z.object({
  id: z.string(),
  op: z.enum(["json_extract", "unnest", "struct_flatten"]),
  column: z.string(),
  path: z.string(),
  alias: z.string(),
});

const TimeSeriesOpSchema = z.enum([
  "resample",
  "moving_average",
  "delta",
  "fill_forward",
]);

const TimeIntervalSchema = z.enum([
  "1 minute",
  "5 minutes",
  "15 minutes",
  "1 hour",
  "1 day",
  "1 week",
  "1 month",
]);

const FuzzyAlgorithmSchema = z.enum(["jaro_winkler", "levenshtein"]);

const GeoOperationSchema = z.enum([
  "distance",
  "radius_filter",
  "bbox_filter",
]);

const HealthRuleSchema = z.object({
  id: z.string(),
  column: z.string(),
  rule: z.enum(["not_null", "unique", "regex", "range", "one_of"]),
  pattern: z.string(),
  min: z.string(),
  max: z.string(),
  values: z.string(),
});

const CustomNodeParamSchema = z.object({
  name: z.string(),
  defaultValue: z.string(),
});

const CustomNodeSubgraphEdgeSchema = z.object({
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().nullable().optional(),
  targetHandle: z.string().nullable().optional(),
});

const NodeBaseFields = {
  label: z.string(),
  color: z.string().optional(),
};

export const PipelineNodeDataSchema: z.ZodType<PipelineNodeData> = z.lazy(() =>
  z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("source"),
    ...NodeBaseFields,
    fileName: z.string().min(1),
  }),
  z.object({
    kind: z.literal("filter"),
    ...NodeBaseFields,
    combinator: z.enum(["AND", "OR"]),
    conditions: z.array(FilterConditionSchema),
  }),
  z.object({
    kind: z.literal("clean"),
    ...NodeBaseFields,
    rules: z.array(CleanRuleSchema),
  }),
  z.object({
    kind: z.literal("select"),
    ...NodeBaseFields,
    mode: z.enum(["keep", "drop"]),
    columns: z.array(z.string()),
    renames: z.array(SelectRenameSchema),
  }),
  z.object({
    kind: z.literal("cast"),
    ...NodeBaseFields,
    casts: z.array(CastRuleSchema),
  }),
  z.object({
    kind: z.literal("formula"),
    ...NodeBaseFields,
    fields: z.array(FormulaFieldSchema),
  }),
  z.object({
    kind: z.literal("deduplicate"),
    ...NodeBaseFields,
    keys: z.array(z.string()),
    orderBy: z.string(),
    orderDir: z.enum(["ASC", "DESC"]),
  }),
  z.object({
    kind: z.literal("aggregate"),
    ...NodeBaseFields,
    groupBy: z.array(z.string()),
    aggregations: z.array(AggregationSpecSchema),
  }),
  z.object({
    kind: z.literal("join"),
    ...NodeBaseFields,
    joinType: JoinTypeSchema,
    keys: z.array(JoinKeyPairSchema),
    rightSuffix: z.string(),
  }),
  z.object({
    kind: z.literal("union"),
    ...NodeBaseFields,
    distinct: z.boolean(),
  }),
  z.object({
    kind: z.literal("fuzzy"),
    ...NodeBaseFields,
    leftColumn: z.string(),
    rightColumn: z.string(),
    algorithm: FuzzyAlgorithmSchema,
    threshold: z.number(),
    keepBestOnly: z.boolean(),
    rightSuffix: z.string(),
  }),
  z.object({
    kind: z.literal("window"),
    ...NodeBaseFields,
    partitionBy: z.array(z.string()),
    orderBy: z.array(WindowOrderSpecSchema),
    functions: z.array(WindowFunctionSpecSchema),
  }),
  z.object({
    kind: z.literal("pivot"),
    ...NodeBaseFields,
    onColumn: z.string(),
    valueColumn: z.string(),
    aggregate: PivotAggregateSchema,
    groupBy: z.array(z.string()),
  }),
  z.object({
    kind: z.literal("unpivot"),
    ...NodeBaseFields,
    columns: z.array(z.string()),
    nameColumn: z.string(),
    valueColumn: z.string(),
    castToVarchar: z.boolean(),
  }),
  z.object({
    kind: z.literal("json"),
    ...NodeBaseFields,
    operations: z.array(JsonOperationSchema),
  }),
  z.object({
    kind: z.literal("timeseries"),
    ...NodeBaseFields,
    operation: TimeSeriesOpSchema,
    timeColumn: z.string(),
    valueColumns: z.array(z.string()),
    partitionBy: z.array(z.string()),
    interval: TimeIntervalSchema,
    aggregate: PivotAggregateSchema,
    windowSize: z.number(),
  }),
  z.object({
    kind: z.literal("geo"),
    ...NodeBaseFields,
    operation: GeoOperationSchema,
    latColumn: z.string(),
    lonColumn: z.string(),
    refLat: z.number(),
    refLon: z.number(),
    radiusKm: z.number(),
    minLat: z.number(),
    maxLat: z.number(),
    minLon: z.number(),
    maxLon: z.number(),
    alias: z.string(),
  }),
  z.object({
    kind: z.literal("customSql"),
    ...NodeBaseFields,
    sql: z.string(),
  }),
  z.object({
    kind: z.literal("customJs"),
    ...NodeBaseFields,
    code: z.string(),
  }),
  z.object({
    kind: z.literal("healthCheck"),
    ...NodeBaseFields,
    rules: z.array(HealthRuleSchema),
  }),
  z.object({
    kind: z.literal("objectType"),
    ...NodeBaseFields,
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
    ...NodeBaseFields,
    name: z.string(),
    sourceObjectType: z.string(),
    sourceKey: z.string(),
    targetObjectType: z.string(),
    targetKey: z.string(),
  }),
  z.object({
    kind: z.literal("customNode"),
    ...NodeBaseFields,
    templateName: z.string(),
    description: z.string(),
    params: z.array(CustomNodeParamSchema),
    paramValues: z.record(z.string(), z.string()),
    nodes: z.array(
      z.object({
        id: z.string(),
        data: PipelineNodeDataSchema,
      }),
    ),
    edges: z.array(CustomNodeSubgraphEdgeSchema),
    entryNodeId: z.string(),
    exitNodeId: z.string(),
    exitOutputHandle: z.string().optional(),
  }),
]),
);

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
