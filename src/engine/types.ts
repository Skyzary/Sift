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
  | UnionNodeData;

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
