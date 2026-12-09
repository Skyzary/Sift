export type NodeKind =
  | "source"
  | "filter"
  | "clean"
  | "select"
  | "cast"
  | "formula"
  | "deduplicate"
  | "aggregate"
  | "join"
  | "union"
  | "window"
  | "pivot"
  | "unpivot"
  | "json"
  | "timeseries"
  | "fuzzy"
  | "geo"
  | "customSql"
  | "customJs"
  | "healthCheck"
  | "objectType"
  | "linkType";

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
  caseTransform: "none" | "lower" | "upper";
  coalesceValue: string;
}

export interface CleanNodeData extends Record<string, unknown> {
  kind: "clean";
  label: string;
  rules: CleanRule[];
}

export type PipelineNodeData = SourceNodeData | FilterNodeData | CleanNodeData;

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
