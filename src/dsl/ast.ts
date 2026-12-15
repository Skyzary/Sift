import type {
  AggregateFn,
  CastTargetType,
  FilterOperator,
  FuzzyAlgorithm,
  GeoOperation,
  JoinType,
  PivotAggregate,
  TimeInterval,
  TimeSeriesOp,
  WindowFn,
} from "@/engine/types";

export interface SourcePosition {
  line: number;
  column: number;
  offset: number;
}

export interface SourceLocation {
  start: SourcePosition;
  end: SourcePosition;
}

export interface DslDiagnostic {
  message: string;
  line: number;
  column: number;
  offset?: number;
  endLine?: number;
  endColumn?: number;
  endOffset?: number;
}

export interface NodeRefAst {
  type: "NodeRef";
  name: string;
  quoted: boolean;
  loc: SourceLocation;
}

export interface ColorAttrAst {
  value: string;
  loc: SourceLocation;
}

export interface EdgeEndpointAst {
  type: "EdgeEndpoint";
  ref: NodeRefAst;
  port: string | null;
  portLoc: SourceLocation | null;
  loc: SourceLocation;
}

export interface EdgeChainStmtAst {
  type: "EdgeChain";
  endpoints: EdgeEndpointAst[];
  loc: SourceLocation;
}

// 1. source
export interface SourceNodeDeclAst {
  type: "NodeDecl";
  kind: "source";
  ref: NodeRefAst;
  fileName: string;
  loc: SourceLocation;
}

// 2. select
export interface SelectRenameAst {
  from: string;
  to: string;
  loc: SourceLocation;
}

export type SelectEntryAst =
  | { kind: "keep"; columns: string[]; loc: SourceLocation }
  | { kind: "drop"; columns: string[]; loc: SourceLocation }
  | { kind: "rename"; renames: SelectRenameAst[]; loc: SourceLocation };

export interface SelectNodeDeclAst {
  type: "NodeDecl";
  kind: "select";
  ref: NodeRefAst;
  entries: SelectEntryAst[];
  loc: SourceLocation;
}

// 3. cast
export interface CastEntryAst {
  column: string;
  targetType: CastTargetType | string;
  tryCast: boolean;
  loc: SourceLocation;
}

export interface CastNodeDeclAst {
  type: "NodeDecl";
  kind: "cast";
  ref: NodeRefAst;
  entries: CastEntryAst[];
  loc: SourceLocation;
}

// 4. filter
export interface FilterConditionAst {
  combinator: "AND" | "OR" | null;
  column: string;
  operator: FilterOperator;
  value: string;
  loc: SourceLocation;
}

export interface FilterNodeDeclAst {
  type: "NodeDecl";
  kind: "filter";
  ref: NodeRefAst;
  conditions: FilterConditionAst[];
  loc: SourceLocation;
}

// 5. formula
export interface FormulaEntryAst {
  name: string;
  expression: string;
  loc: SourceLocation;
}

export interface FormulaNodeDeclAst {
  type: "NodeDecl";
  kind: "formula";
  ref: NodeRefAst;
  entries: FormulaEntryAst[];
  loc: SourceLocation;
}

// 6. clean
export type CleanActionAst =
  | { kind: "trim"; loc: SourceLocation }
  | { kind: "collapse_spaces"; loc: SourceLocation }
  | { kind: "lower"; loc: SourceLocation }
  | { kind: "upper"; loc: SourceLocation }
  | { kind: "title"; loc: SourceLocation }
  | { kind: "coalesce"; value: string; loc: SourceLocation };

export interface CleanEntryAst {
  column: string;
  actions: CleanActionAst[];
  loc: SourceLocation;
}

export interface CleanNodeDeclAst {
  type: "NodeDecl";
  kind: "clean";
  ref: NodeRefAst;
  entries: CleanEntryAst[];
  loc: SourceLocation;
}

// 7. deduplicate
export type DeduplicateEntryAst =
  | { kind: "by"; keys: string[]; loc: SourceLocation }
  | { kind: "order"; column: string; dir: "ASC" | "DESC"; loc: SourceLocation };

export interface DeduplicateNodeDeclAst {
  type: "NodeDecl";
  kind: "deduplicate";
  ref: NodeRefAst;
  entries: DeduplicateEntryAst[];
  loc: SourceLocation;
}

// 8. aggregate
export type AggregateEntryAst =
  | { kind: "by"; columns: string[]; loc: SourceLocation }
  | {
      kind: "agg";
      alias: string;
      fn: AggregateFn | string;
      column: string;
      loc: SourceLocation;
    };

export interface AggregateNodeDeclAst {
  type: "NodeDecl";
  kind: "aggregate";
  ref: NodeRefAst;
  entries: AggregateEntryAst[];
  loc: SourceLocation;
}

// 9. join
export interface JoinKeyPairAst {
  left: string;
  right: string;
  loc: SourceLocation;
}

export type JoinEntryAst =
  | { kind: "type"; joinType: JoinType | string; loc: SourceLocation }
  | { kind: "on"; keys: JoinKeyPairAst[]; loc: SourceLocation }
  | { kind: "suffix"; value: string; loc: SourceLocation };

export interface JoinNodeDeclAst {
  type: "NodeDecl";
  kind: "join";
  ref: NodeRefAst;
  entries: JoinEntryAst[];
  loc: SourceLocation;
}

// 10. union
export interface UnionEntryAst {
  kind: "distinct";
  value: boolean;
  loc: SourceLocation;
}

export interface UnionNodeDeclAst {
  type: "NodeDecl";
  kind: "union";
  ref: NodeRefAst;
  entries: UnionEntryAst[];
  loc: SourceLocation;
}

// 11. fuzzy
export type FuzzyEntryAst =
  | { kind: "on"; left: string; right: string; loc: SourceLocation }
  | { kind: "algo"; algorithm: FuzzyAlgorithm | string; loc: SourceLocation }
  | { kind: "threshold"; value: number; loc: SourceLocation }
  | { kind: "best_only"; value: boolean; loc: SourceLocation }
  | { kind: "suffix"; value: string; loc: SourceLocation };

export interface FuzzyNodeDeclAst {
  type: "NodeDecl";
  kind: "fuzzy";
  ref: NodeRefAst;
  entries: FuzzyEntryAst[];
  loc: SourceLocation;
}

// 12. window
export interface WindowOrderItemAst {
  column: string;
  dir: "ASC" | "DESC";
  loc: SourceLocation;
}

export type WindowEntryAst =
  | { kind: "partition"; columns: string[]; loc: SourceLocation }
  | { kind: "order"; items: WindowOrderItemAst[]; loc: SourceLocation }
  | {
      kind: "fn";
      alias: string;
      fn: WindowFn | string;
      column: string;
      offset: number | null;
      loc: SourceLocation;
    };

export interface WindowNodeDeclAst {
  type: "NodeDecl";
  kind: "window";
  ref: NodeRefAst;
  entries: WindowEntryAst[];
  loc: SourceLocation;
}

// 13. pivot
export type PivotEntryAst =
  | { kind: "on"; column: string; loc: SourceLocation }
  | { kind: "value"; column: string; loc: SourceLocation }
  | { kind: "agg"; aggregate: PivotAggregate | string; loc: SourceLocation }
  | { kind: "by"; columns: string[]; loc: SourceLocation };

export interface PivotNodeDeclAst {
  type: "NodeDecl";
  kind: "pivot";
  ref: NodeRefAst;
  entries: PivotEntryAst[];
  loc: SourceLocation;
}

// 14. unpivot
export type UnpivotEntryAst =
  | { kind: "columns"; columns: string[]; loc: SourceLocation }
  | { kind: "name"; value: string; loc: SourceLocation }
  | { kind: "value"; value: string; loc: SourceLocation }
  | { kind: "cast_varchar"; value: boolean; loc: SourceLocation };

export interface UnpivotNodeDeclAst {
  type: "NodeDecl";
  kind: "unpivot";
  ref: NodeRefAst;
  entries: UnpivotEntryAst[];
  loc: SourceLocation;
}

// 15. json
export type JsonEntryAst =
  | {
      kind: "extract";
      alias: string;
      column: string;
      path: string;
      loc: SourceLocation;
    }
  | { kind: "unnest"; alias: string; column: string; loc: SourceLocation }
  | { kind: "flatten"; column: string; loc: SourceLocation };

export interface JsonNodeDeclAst {
  type: "NodeDecl";
  kind: "json";
  ref: NodeRefAst;
  entries: JsonEntryAst[];
  loc: SourceLocation;
}

// 16. timeseries
export type TimeSeriesEntryAst =
  | { kind: "op"; operation: TimeSeriesOp | string; loc: SourceLocation }
  | { kind: "time"; column: string; loc: SourceLocation }
  | { kind: "values"; columns: string[]; loc: SourceLocation }
  | { kind: "partition"; columns: string[]; loc: SourceLocation }
  | { kind: "interval"; value: TimeInterval | string; loc: SourceLocation }
  | { kind: "agg"; aggregate: PivotAggregate | string; loc: SourceLocation }
  | { kind: "window"; value: number; loc: SourceLocation };

export interface TimeSeriesNodeDeclAst {
  type: "NodeDecl";
  kind: "timeseries";
  ref: NodeRefAst;
  entries: TimeSeriesEntryAst[];
  loc: SourceLocation;
}

// 17. geo
export type GeoEntryAst =
  | { kind: "op"; operation: GeoOperation | string; loc: SourceLocation }
  | { kind: "lat"; column: string; loc: SourceLocation }
  | { kind: "lon"; column: string; loc: SourceLocation }
  | { kind: "ref"; lat: number; lon: number; loc: SourceLocation }
  | { kind: "radius"; value: number; loc: SourceLocation }
  | { kind: "alias"; value: string; loc: SourceLocation }
  | {
      kind: "bbox";
      minLat: number;
      maxLat: number;
      minLon: number;
      maxLon: number;
      loc: SourceLocation;
    };

export interface GeoNodeDeclAst {
  type: "NodeDecl";
  kind: "geo";
  ref: NodeRefAst;
  entries: GeoEntryAst[];
  loc: SourceLocation;
}

// 18. health_check
export type HealthRuleAst =
  | { kind: "not_null"; column: string; loc: SourceLocation }
  | { kind: "unique"; column: string; loc: SourceLocation }
  | { kind: "regex"; column: string; pattern: string; loc: SourceLocation }
  | {
      kind: "range";
      column: string;
      min: string;
      max: string;
      loc: SourceLocation;
    }
  | { kind: "one_of"; column: string; values: string[]; loc: SourceLocation };

export interface HealthCheckNodeDeclAst {
  type: "NodeDecl";
  kind: "healthCheck";
  ref: NodeRefAst;
  rules: HealthRuleAst[];
  loc: SourceLocation;
}

// 19. custom_sql
export interface CustomSqlNodeDeclAst {
  type: "NodeDecl";
  kind: "customSql";
  ref: NodeRefAst;
  sql: string;
  loc: SourceLocation;
}

// 20. custom_js
export interface CustomJsNodeDeclAst {
  type: "NodeDecl";
  kind: "customJs";
  ref: NodeRefAst;
  code: string;
  loc: SourceLocation;
}

// 21. object_type
export type ObjectTypeEntryAst =
  | { kind: "name"; value: string; loc: SourceLocation }
  | { kind: "pk"; column: string; loc: SourceLocation }
  | { kind: "title"; column: string; loc: SourceLocation }
  | { kind: "properties"; columns: string[]; loc: SourceLocation }
  | {
      kind: "link";
      name: string;
      foreignKey: string;
      targetObjectType: string;
      loc: SourceLocation;
    };

export interface ObjectTypeNodeDeclAst {
  type: "NodeDecl";
  kind: "objectType";
  ref: NodeRefAst;
  entries: ObjectTypeEntryAst[];
  loc: SourceLocation;
}

// 22. link_type
export type LinkTypeEntryAst =
  | { kind: "name"; value: string; loc: SourceLocation }
  | {
      kind: "from";
      objectType: string;
      key: string;
      loc: SourceLocation;
    }
  | {
      kind: "to";
      objectType: string;
      key: string;
      loc: SourceLocation;
    };

export interface LinkTypeNodeDeclAst {
  type: "NodeDecl";
  kind: "linkType";
  ref: NodeRefAst;
  entries: LinkTypeEntryAst[];
  loc: SourceLocation;
}

// 23. Custom Node: define & use
export interface DefineParamAst {
  name: string;
  defaultValue: string;
  loc: SourceLocation;
}

export interface DefineTemplateStmtAst {
  type: "DefineTemplate";
  ref: NodeRefAst;
  params: DefineParamAst[];
  statements: StatementAst[];
  loc: SourceLocation;
}

export interface UseArgAst {
  name: string | null;
  value: string;
  loc: SourceLocation;
}

export interface UseNodeDeclAst {
  type: "NodeDecl";
  kind: "customNode";
  templateRef: NodeRefAst;
  ref: NodeRefAst;
  args: UseArgAst[];
  loc: SourceLocation;
}

export type NodeDeclStmtAst = (
  | SourceNodeDeclAst
  | SelectNodeDeclAst
  | CastNodeDeclAst
  | FilterNodeDeclAst
  | FormulaNodeDeclAst
  | CleanNodeDeclAst
  | DeduplicateNodeDeclAst
  | AggregateNodeDeclAst
  | JoinNodeDeclAst
  | UnionNodeDeclAst
  | FuzzyNodeDeclAst
  | WindowNodeDeclAst
  | PivotNodeDeclAst
  | UnpivotNodeDeclAst
  | JsonNodeDeclAst
  | TimeSeriesNodeDeclAst
  | GeoNodeDeclAst
  | HealthCheckNodeDeclAst
  | CustomSqlNodeDeclAst
  | CustomJsNodeDeclAst
  | ObjectTypeNodeDeclAst
  | LinkTypeNodeDeclAst
  | UseNodeDeclAst
) & {
  color?: ColorAttrAst | null;
};

export type StatementAst =
  | DefineTemplateStmtAst
  | NodeDeclStmtAst
  | EdgeChainStmtAst;

export interface ProgramAst {
  type: "Program";
  statements: StatementAst[];
  loc: SourceLocation;
}
