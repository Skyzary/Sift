import { getNodeDefinition } from "@/engine/nodes";
import type {
  CustomJsNodeData,
  CustomSqlNodeData,
  GeoNodeData,
  GeoOperation,
  HealthCheckNodeData,
  HealthRule,
  JsonNodeData,
  JsonOperation,
  PivotAggregate,
  PivotNodeData,
  TimeInterval,
  TimeSeriesNodeData,
  TimeSeriesOp,
  UnpivotNodeData,
  WindowFn,
  WindowNodeData,
} from "@/engine/types";
import type {
  CustomJsNodeDeclAst,
  CustomSqlNodeDeclAst,
  DslDiagnostic,
  GeoNodeDeclAst,
  HealthCheckNodeDeclAst,
  JsonNodeDeclAst,
  PivotNodeDeclAst,
  TimeSeriesNodeDeclAst,
  UnpivotNodeDeclAst,
  WindowNodeDeclAst,
} from "../ast";
import { diagAt } from "./diagnostics";

const VALID_WINDOW_FNS = new Set<WindowFn>([
  "ROW_NUMBER",
  "RANK",
  "DENSE_RANK",
  "LAG",
  "LEAD",
  "CUMULATIVE_SUM",
  "MOVING_AVG",
]);

const VALID_PIVOT_AGGS = new Set<PivotAggregate>([
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
]);

const VALID_TS_OPS = new Set<TimeSeriesOp>([
  "resample",
  "moving_average",
  "delta",
  "fill_forward",
]);

const VALID_TS_INTERVALS = new Set<TimeInterval>([
  "1 minute",
  "5 minutes",
  "15 minutes",
  "1 hour",
  "1 day",
  "1 week",
  "1 month",
]);

const VALID_GEO_OPS = new Set<GeoOperation>([
  "distance",
  "radius_filter",
  "bbox_filter",
]);

export function buildWindowNodeData(
  decl: WindowNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): WindowNodeData {
  const base: WindowNodeData = getNodeDefinition("window").createData();
  const partitionBy: string[] = [];
  const orderBy: WindowNodeData["orderBy"] = [];
  const functions: WindowNodeData["functions"] = [];

  for (const entry of decl.entries) {
    if (entry.kind === "partition") {
      partitionBy.push(...entry.columns);
    } else if (entry.kind === "order") {
      for (const item of entry.items) {
        orderBy.push({
          id: `${nodeId}__ord_${orderBy.length}`,
          column: item.column,
          dir: item.dir,
        });
      }
    } else {
      if (!VALID_WINDOW_FNS.has(entry.fn as WindowFn)) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": неизвестная оконная функция "${entry.fn}" (доступны: ${Array.from(VALID_WINDOW_FNS).join(", ")})`,
            entry.loc,
          ),
        );
        continue;
      }
      const fn = entry.fn as WindowFn;
      const needsCol =
        fn !== "ROW_NUMBER" && fn !== "RANK" && fn !== "DENSE_RANK";
      if (needsCol && !entry.column.trim()) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": оконная функция ${fn} требует указания колонки`,
            entry.loc,
          ),
        );
        continue;
      }
      const defaultOffset = fn === "MOVING_AVG" ? 3 : 1;
      functions.push({
        id: `${nodeId}__win_${functions.length}`,
        fn,
        column: entry.column,
        offset: entry.offset ?? defaultOffset,
        alias: entry.alias,
      });
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    partitionBy,
    orderBy,
    functions,
  };
}

export function buildPivotNodeData(
  decl: PivotNodeDeclAst,
  errors: DslDiagnostic[],
): PivotNodeData {
  const base: PivotNodeData = getNodeDefinition("pivot").createData();
  let onColumn = base.onColumn;
  let valueColumn = base.valueColumn;
  let aggregate = base.aggregate;
  const groupBy: string[] = [];

  for (const entry of decl.entries) {
    switch (entry.kind) {
      case "on":
        onColumn = entry.column;
        break;
      case "value":
        valueColumn = entry.column;
        break;
      case "agg":
        if (!VALID_PIVOT_AGGS.has(entry.aggregate as PivotAggregate)) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": недопустимая функция агрегации pivot "${entry.aggregate}" (доступны: ${Array.from(VALID_PIVOT_AGGS).join(", ")})`,
              entry.loc,
            ),
          );
          continue;
        }
        aggregate = entry.aggregate as PivotAggregate;
        break;
      case "by":
        groupBy.push(...entry.columns);
        break;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    onColumn,
    valueColumn,
    aggregate,
    groupBy,
  };
}

export function buildUnpivotNodeData(decl: UnpivotNodeDeclAst): UnpivotNodeData {
  const base: UnpivotNodeData = getNodeDefinition("unpivot").createData();
  const columns: string[] = [];
  let nameColumn = base.nameColumn;
  let valueColumn = base.valueColumn;
  let castToVarchar = base.castToVarchar;

  for (const entry of decl.entries) {
    switch (entry.kind) {
      case "columns":
        columns.push(...entry.columns);
        break;
      case "name":
        nameColumn = entry.value;
        break;
      case "value":
        valueColumn = entry.value;
        break;
      case "cast_varchar":
        castToVarchar = entry.value;
        break;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    columns,
    nameColumn,
    valueColumn,
    castToVarchar,
  };
}

export function buildJsonNodeData(
  decl: JsonNodeDeclAst,
  nodeId: string,
): JsonNodeData {
  const base: JsonNodeData = getNodeDefinition("json").createData();
  const operations: JsonOperation[] = decl.entries.map((entry, idx) => {
    if (entry.kind === "extract") {
      return {
        id: `${nodeId}__json_${idx}`,
        op: "json_extract",
        column: entry.column,
        path: entry.path,
        alias: entry.alias,
      };
    }
    if (entry.kind === "unnest") {
      return {
        id: `${nodeId}__json_${idx}`,
        op: "unnest",
        column: entry.column,
        path: "",
        alias: entry.alias,
      };
    }
    return {
      id: `${nodeId}__json_${idx}`,
      op: "struct_flatten",
      column: entry.column,
      path: "",
      alias: "",
    };
  });

  return {
    ...base,
    label: decl.ref.name,
    operations,
  };
}

export function buildTimeSeriesNodeData(
  decl: TimeSeriesNodeDeclAst,
  errors: DslDiagnostic[],
): TimeSeriesNodeData {
  const base: TimeSeriesNodeData = getNodeDefinition("timeseries").createData();
  let operation = base.operation;
  let timeColumn = base.timeColumn;
  const valueColumns: string[] = [];
  const partitionBy: string[] = [];
  let interval = base.interval;
  let aggregate = base.aggregate;
  let windowSize = base.windowSize;

  for (const entry of decl.entries) {
    switch (entry.kind) {
      case "op":
        if (!VALID_TS_OPS.has(entry.operation as TimeSeriesOp)) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": недопустимая операция timeseries "${entry.operation}" (доступны: ${Array.from(VALID_TS_OPS).join(", ")})`,
              entry.loc,
            ),
          );
          continue;
        }
        operation = entry.operation as TimeSeriesOp;
        break;
      case "time":
        timeColumn = entry.column;
        break;
      case "values":
        valueColumns.push(...entry.columns);
        break;
      case "partition":
        partitionBy.push(...entry.columns);
        break;
      case "interval":
        if (!VALID_TS_INTERVALS.has(entry.value as TimeInterval)) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": недопустимый интервал "${entry.value}" (доступны: ${Array.from(VALID_TS_INTERVALS).join(", ")})`,
              entry.loc,
            ),
          );
          continue;
        }
        interval = entry.value as TimeInterval;
        break;
      case "agg":
        if (!VALID_PIVOT_AGGS.has(entry.aggregate as PivotAggregate)) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": недопустимая агрегация timeseries "${entry.aggregate}" (доступны: ${Array.from(VALID_PIVOT_AGGS).join(", ")})`,
              entry.loc,
            ),
          );
          continue;
        }
        aggregate = entry.aggregate as PivotAggregate;
        break;
      case "window":
        if (entry.value < 1 || !Number.isFinite(entry.value)) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": размер окна должен быть >= 1`,
              entry.loc,
            ),
          );
          continue;
        }
        windowSize = Math.floor(entry.value);
        break;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    operation,
    timeColumn,
    valueColumns,
    partitionBy,
    interval,
    aggregate,
    windowSize,
  };
}

export function buildGeoNodeData(
  decl: GeoNodeDeclAst,
  errors: DslDiagnostic[],
): GeoNodeData {
  const base: GeoNodeData = getNodeDefinition("geo").createData();
  let operation = base.operation;
  let latColumn = base.latColumn;
  let lonColumn = base.lonColumn;
  let refLat = base.refLat;
  let refLon = base.refLon;
  let radiusKm = base.radiusKm;
  let minLat = base.minLat;
  let maxLat = base.maxLat;
  let minLon = base.minLon;
  let maxLon = base.maxLon;
  let alias = base.alias;

  for (const entry of decl.entries) {
    switch (entry.kind) {
      case "op":
        if (!VALID_GEO_OPS.has(entry.operation as GeoOperation)) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": недопустимая geo-операция "${entry.operation}" (доступны: ${Array.from(VALID_GEO_OPS).join(", ")})`,
              entry.loc,
            ),
          );
          continue;
        }
        operation = entry.operation as GeoOperation;
        break;
      case "lat":
        latColumn = entry.column;
        break;
      case "lon":
        lonColumn = entry.column;
        break;
      case "ref":
        refLat = entry.lat;
        refLon = entry.lon;
        break;
      case "radius":
        radiusKm = entry.value;
        break;
      case "alias":
        alias = entry.value;
        break;
      case "bbox":
        minLat = entry.minLat;
        maxLat = entry.maxLat;
        minLon = entry.minLon;
        maxLon = entry.maxLon;
        break;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    operation,
    latColumn,
    lonColumn,
    refLat,
    refLon,
    radiusKm,
    minLat,
    maxLat,
    minLon,
    maxLon,
    alias,
  };
}

export function buildHealthCheckNodeData(
  decl: HealthCheckNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): HealthCheckNodeData {
  const base: HealthCheckNodeData =
    getNodeDefinition("healthCheck").createData();
  const rules: HealthRule[] = decl.rules.map((r, idx) => {
    switch (r.kind) {
      case "not_null":
        return {
          id: `${nodeId}__hc_${idx}`,
          column: r.column,
          rule: "not_null",
          pattern: "",
          min: "",
          max: "",
          values: "",
        };
      case "unique":
        return {
          id: `${nodeId}__hc_${idx}`,
          column: r.column,
          rule: "unique",
          pattern: "",
          min: "",
          max: "",
          values: "",
        };
      case "regex":
        if (!r.pattern.trim()) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": регулярное выражение для "${r.column}" не может быть пустым`,
              r.loc,
            ),
          );
        }
        return {
          id: `${nodeId}__hc_${idx}`,
          column: r.column,
          rule: "regex",
          pattern: r.pattern,
          min: "",
          max: "",
          values: "",
        };
      case "range":
        return {
          id: `${nodeId}__hc_${idx}`,
          column: r.column,
          rule: "range",
          pattern: "",
          min: r.min,
          max: r.max,
          values: "",
        };
      case "one_of":
        if (r.values.length === 0) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": список one of для "${r.column}" не может быть пустым`,
              r.loc,
            ),
          );
        }
        return {
          id: `${nodeId}__hc_${idx}`,
          column: r.column,
          rule: "one_of",
          pattern: "",
          min: "",
          max: "",
          values: r.values.join(", "),
        };
    }
  });

  return {
    ...base,
    label: decl.ref.name,
    rules,
  };
}

export function buildCustomSqlNodeData(
  decl: CustomSqlNodeDeclAst,
): CustomSqlNodeData {
  const base: CustomSqlNodeData = getNodeDefinition("customSql").createData();
  return {
    ...base,
    label: decl.ref.name,
    sql: decl.sql.length > 0 ? decl.sql : base.sql,
  };
}

export function buildCustomJsNodeData(
  decl: CustomJsNodeDeclAst,
): CustomJsNodeData {
  const base: CustomJsNodeData = getNodeDefinition("customJs").createData();
  return {
    ...base,
    label: decl.ref.name,
    code: decl.code.length > 0 ? decl.code : base.code,
  };
}
