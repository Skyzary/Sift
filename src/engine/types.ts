export type NodeKind = PipelineNodeData["kind"];

export type FilterOperator =
  | "="
  | "!="
  | ">"
  | ">="
  | "<"
  | "<="
  | "LIKE"
  | "ILIKE"
  | "IS NULL"
  | "IS NOT NULL";

export interface FilterCondition {
  id: string;
  column: string;
  operator: FilterOperator;
  value: string;
  /** Логический оператор перед этим условием (для условий начиная со 2-го) */
  combinator?: "AND" | "OR";
}

export interface SourceNodeData extends Record<string, unknown> {
  kind: "source";
  label: string;
  fileName: string;
}

export interface FilterNodeData extends Record<string, unknown> {
  kind: "filter";
  label: string;
  combinator: "AND" | "OR";
  conditions: FilterCondition[];
}

export interface CleanRule {
  id: string;
  column: string;
  trim: boolean;
  collapseSpaces?: boolean;
  caseTransform: "none" | "lower" | "upper" | "title";
  coalesceValue: string;
}

export interface CleanNodeData extends Record<string, unknown> {
  kind: "clean";
  label: string;
  rules: CleanRule[];
}

export interface SelectRename {
  id: string;
  from: string;
  to: string;
}

export interface SelectNodeData extends Record<string, unknown> {
  kind: "select";
  label: string;
  mode: "keep" | "drop";
  columns: string[];
  renames: SelectRename[];
}

export type CastTargetType =
  | "VARCHAR"
  | "BIGINT"
  | "DOUBLE"
  | "DATE"
  | "TIMESTAMP"
  | "BOOLEAN";

export interface CastRule {
  id: string;
  column: string;
  type: CastTargetType;
  tryCast: boolean;
}

export interface CastNodeData extends Record<string, unknown> {
  kind: "cast";
  label: string;
  casts: CastRule[];
}

export interface FormulaField {
  id: string;
  name: string;
  expression: string;
}

export interface FormulaNodeData extends Record<string, unknown> {
  kind: "formula";
  label: string;
  fields: FormulaField[];
}

export interface DeduplicateNodeData extends Record<string, unknown> {
  kind: "deduplicate";
  label: string;
  keys: string[];
  orderBy: string;
  orderDir: "ASC" | "DESC";
}

export type AggregateFn =
  | "SUM"
  | "AVG"
  | "MIN"
  | "MAX"
  | "COUNT"
  | "COUNT_DISTINCT"
  | "LIST";

export interface AggregationSpec {
  id: string;
  column: string;
  fn: AggregateFn;
  alias: string;
}

export interface AggregateNodeData extends Record<string, unknown> {
  kind: "aggregate";
  label: string;
  groupBy: string[];
  aggregations: AggregationSpec[];
}

export type JoinType = "INNER" | "LEFT" | "RIGHT" | "FULL" | "SEMI" | "ANTI";

export interface JoinKeyPair {
  id: string;
  left: string;
  right: string;
}

export interface JoinNodeData extends Record<string, unknown> {
  kind: "join";
  label: string;
  joinType: JoinType;
  keys: JoinKeyPair[];
  rightSuffix: string;
}

export interface UnionNodeData extends Record<string, unknown> {
  kind: "union";
  label: string;
  distinct: boolean;
}

export type WindowFn =
  | "ROW_NUMBER"
  | "RANK"
  | "DENSE_RANK"
  | "LAG"
  | "LEAD"
  | "CUMULATIVE_SUM"
  | "MOVING_AVG";

export interface WindowOrderSpec {
  id: string;
  column: string;
  dir: "ASC" | "DESC";
}

export interface WindowFunctionSpec {
  id: string;
  fn: WindowFn;
  column: string;
  offset: number;
  alias: string;
}

export interface WindowNodeData extends Record<string, unknown> {
  kind: "window";
  label: string;
  partitionBy: string[];
  orderBy: WindowOrderSpec[];
  functions: WindowFunctionSpec[];
}

export type PivotAggregate = "SUM" | "AVG" | "MIN" | "MAX" | "COUNT";

export interface PivotNodeData extends Record<string, unknown> {
  kind: "pivot";
  label: string;
  onColumn: string;
  valueColumn: string;
  aggregate: PivotAggregate;
  groupBy: string[];
}

export interface UnpivotNodeData extends Record<string, unknown> {
  kind: "unpivot";
  label: string;
  columns: string[];
  nameColumn: string;
  valueColumn: string;
  castToVarchar: boolean;
}

export type JsonOpType = "json_extract" | "unnest" | "struct_flatten";

export interface JsonOperation {
  id: string;
  op: JsonOpType;
  column: string;
  path: string;
  alias: string;
}

export interface JsonNodeData extends Record<string, unknown> {
  kind: "json";
  label: string;
  operations: JsonOperation[];
}

export type TimeSeriesOp =
  | "resample"
  | "moving_average"
  | "delta"
  | "fill_forward";

export type TimeInterval =
  | "1 minute"
  | "5 minutes"
  | "15 minutes"
  | "1 hour"
  | "1 day"
  | "1 week"
  | "1 month";

export interface TimeSeriesNodeData extends Record<string, unknown> {
  kind: "timeseries";
  label: string;
  operation: TimeSeriesOp;
  timeColumn: string;
  valueColumns: string[];
  partitionBy: string[];
  interval: TimeInterval;
  aggregate: PivotAggregate;
  windowSize: number;
}

export type FuzzyAlgorithm = "jaro_winkler" | "levenshtein";

export interface FuzzyNodeData extends Record<string, unknown> {
  kind: "fuzzy";
  label: string;
  leftColumn: string;
  rightColumn: string;
  algorithm: FuzzyAlgorithm;
  threshold: number;
  keepBestOnly: boolean;
  rightSuffix: string;
}

export type GeoOperation = "distance" | "radius_filter" | "bbox_filter";

export interface GeoNodeData extends Record<string, unknown> {
  kind: "geo";
  label: string;
  operation: GeoOperation;
  latColumn: string;
  lonColumn: string;
  refLat: number;
  refLon: number;
  radiusKm: number;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  alias: string;
}

export interface CustomSqlNodeData extends Record<string, unknown> {
  kind: "customSql";
  label: string;
  sql: string;
}

export interface CustomJsNodeData extends Record<string, unknown> {
  kind: "customJs";
  label: string;
  code: string;
}

export type HealthRuleType =
  | "not_null"
  | "unique"
  | "regex"
  | "range"
  | "one_of";

export interface HealthRule {
  id: string;
  column: string;
  rule: HealthRuleType;
  pattern: string;
  min: string;
  max: string;
  values: string;
}

export interface HealthCheckNodeData extends Record<string, unknown> {
  kind: "healthCheck";
  label: string;
  rules: HealthRule[];
}

export interface ObjectFkLink {
  id: string;
  name: string;
  foreignKey: string;
  targetObjectType: string;
}

export interface ObjectTypeNodeData extends Record<string, unknown> {
  kind: "objectType";
  label: string;
  name: string;
  primaryKey: string;
  titleColumn: string;
  properties: string[];
  links: ObjectFkLink[];
}

export interface LinkTypeNodeData extends Record<string, unknown> {
  kind: "linkType";
  label: string;
  name: string;
  sourceObjectType: string;
  sourceKey: string;
  targetObjectType: string;
  targetKey: string;
}

export interface CustomNodeParam {
  name: string;
  defaultValue: string;
}

export interface CustomNodeSubgraphNode {
  id: string;
  data: PipelineNodeData;
}

export interface CustomNodeSubgraphEdge {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface CustomNodeData extends Record<string, unknown> {
  kind: "customNode";
  label: string;
  templateName: string;
  description: string;
  params: CustomNodeParam[];
  paramValues: Record<string, string>;
  nodes: CustomNodeSubgraphNode[];
  edges: CustomNodeSubgraphEdge[];
  entryNodeId: string;
  exitNodeId: string;
  exitOutputHandle?: string;
}

export type PipelineNodeData =
  | SourceNodeData
  | FilterNodeData
  | CleanNodeData
  | SelectNodeData
  | CastNodeData
  | FormulaNodeData
  | DeduplicateNodeData
  | AggregateNodeData
  | JoinNodeData
  | UnionNodeData
  | WindowNodeData
  | PivotNodeData
  | UnpivotNodeData
  | JsonNodeData
  | TimeSeriesNodeData
  | FuzzyNodeData
  | GeoNodeData
  | CustomSqlNodeData
  | CustomJsNodeData
  | HealthCheckNodeData
  | ObjectTypeNodeData
  | LinkTypeNodeData
  | CustomNodeData;

export interface GraphNode {
  id: string;
  data: PipelineNodeData;
}

export interface GraphEdge {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}
