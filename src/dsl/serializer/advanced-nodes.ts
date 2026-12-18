import type {
  CustomJsNodeData,
  CustomSqlNodeData,
  GeoNodeData,
  HealthCheckNodeData,
  JsonNodeData,
  PivotNodeData,
  TimeSeriesNodeData,
  UnpivotNodeData,
  WindowNodeData,
} from "@/engine/types";
import { escapeDslString, formatColName } from "../id";
import {
  formatBlock,
  formatNodeRef,
  formatTripleString,
  getNodeColor,
} from "./formatters";

export function serializeWindowNode(
  data: WindowNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  const partCols = data.partitionBy.filter((c) => c.trim().length > 0);
  if (partCols.length > 0) {
    lines.push(`partition: ${partCols.map((c) => formatColName(c)).join(", ")}`);
  }
  const orderItems = data.orderBy.filter((o) => o.column.trim().length > 0);
  if (orderItems.length > 0) {
    lines.push(
      `order: ${orderItems.map((o) => `${formatColName(o.column)} ${o.dir}`).join(", ")}`,
    );
  }
  for (const spec of data.functions) {
    const alias =
      spec.alias.trim() || `${spec.fn.toLowerCase()}_${spec.column || "row"}`;
    if (
      spec.fn === "ROW_NUMBER" ||
      spec.fn === "RANK" ||
      spec.fn === "DENSE_RANK"
    ) {
      lines.push(`${formatColName(alias)}: ${spec.fn}()`);
    } else if (spec.fn === "CUMULATIVE_SUM") {
      lines.push(
        `${formatColName(alias)}: ${spec.fn}(${formatColName(spec.column)})`,
      );
    } else {
      lines.push(
        `${formatColName(alias)}: ${spec.fn}(${formatColName(spec.column)}, ${spec.offset})`,
      );
    }
  }
  return formatBlock("window", refName, lines, getNodeColor(data));
}

export function serializePivotNode(
  data: PivotNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  if (data.onColumn.trim()) {
    lines.push(`on: ${formatColName(data.onColumn)}`);
  }
  if (data.valueColumn.trim()) {
    lines.push(`value: ${formatColName(data.valueColumn)}`);
  }
  lines.push(`agg: ${data.aggregate}`);
  const groups = data.groupBy.filter((c) => c.trim().length > 0);
  if (groups.length > 0) {
    lines.push(`by: ${groups.map((c) => formatColName(c)).join(", ")}`);
  }
  return formatBlock("pivot", refName, lines, getNodeColor(data));
}

export function serializeUnpivotNode(
  data: UnpivotNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  const cols = data.columns.filter((c) => c.trim().length > 0);
  if (cols.length > 0) {
    lines.push(`columns: ${cols.map((c) => formatColName(c)).join(", ")}`);
  }
  lines.push(`name: ${escapeDslString(data.nameColumn)}`);
  lines.push(`value: ${escapeDslString(data.valueColumn)}`);
  lines.push(`cast_varchar: ${data.castToVarchar}`);
  return formatBlock("unpivot", refName, lines, getNodeColor(data));
}

export function serializeJsonNode(data: JsonNodeData, refName: string): string {
  const lines: string[] = [];
  for (const op of data.operations) {
    if (!op.column.trim()) continue;
    if (op.op === "json_extract") {
      const alias = op.alias.trim() || `${op.column}_extracted`;
      lines.push(
        `${formatColName(alias)}: extract(${formatColName(op.column)}, ${escapeDslString(op.path)})`,
      );
    } else if (op.op === "unnest") {
      if (op.alias.trim()) {
        lines.push(
          `${formatColName(op.alias)}: unnest(${formatColName(op.column)})`,
        );
      } else {
        lines.push(`unnest(${formatColName(op.column)})`);
      }
    } else {
      lines.push(`flatten(${formatColName(op.column)})`);
    }
  }
  return formatBlock("json", refName, lines, getNodeColor(data));
}

export function serializeTimeSeriesNode(
  data: TimeSeriesNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  lines.push(`op: ${data.operation}`);
  if (data.timeColumn.trim()) {
    lines.push(`time: ${formatColName(data.timeColumn)}`);
  }
  const vals = data.valueColumns.filter((c) => c.trim().length > 0);
  if (vals.length > 0) {
    lines.push(`values: ${vals.map((c) => formatColName(c)).join(", ")}`);
  }
  const parts = data.partitionBy.filter((c) => c.trim().length > 0);
  if (parts.length > 0) {
    lines.push(`partition: ${parts.map((c) => formatColName(c)).join(", ")}`);
  }
  lines.push(`interval: ${escapeDslString(data.interval)}`);
  lines.push(`agg: ${data.aggregate}`);
  lines.push(`window: ${data.windowSize}`);
  return formatBlock("timeseries", refName, lines, getNodeColor(data));
}

export function serializeGeoNode(data: GeoNodeData, refName: string): string {
  const lines: string[] = [];
  lines.push(`op: ${data.operation}`);
  if (data.latColumn.trim()) {
    lines.push(`lat: ${formatColName(data.latColumn)}`);
  }
  if (data.lonColumn.trim()) {
    lines.push(`lon: ${formatColName(data.lonColumn)}`);
  }
  if (data.operation === "bbox_filter") {
    lines.push(
      `bbox: (${data.minLat}..${data.maxLat}, ${data.minLon}..${data.maxLon})`,
    );
  } else {
    lines.push(`ref: (${data.refLat}, ${data.refLon})`);
    if (data.operation === "radius_filter") {
      lines.push(`radius: ${data.radiusKm}`);
    }
    lines.push(`alias: ${escapeDslString(data.alias)}`);
  }
  return formatBlock("geo", refName, lines, getNodeColor(data));
}

export function serializeHealthCheckNode(
  data: HealthCheckNodeData,
  refName: string,
): string {
  const lines: string[] = [];
  for (const r of data.rules) {
    if (!r.column.trim()) continue;
    const col = formatColName(r.column);
    switch (r.rule) {
      case "not_null":
        lines.push(`${col} is not null`);
        break;
      case "unique":
        lines.push(`${col} is unique`);
        break;
      case "regex":
        lines.push(`${col} matches ${escapeDslString(r.pattern)}`);
        break;
      case "range": {
        const hasMin = r.min.trim() !== "";
        const hasMax = r.max.trim() !== "";
        if (hasMin && hasMax) {
          lines.push(`${col} is between ${r.min.trim()} and ${r.max.trim()}`);
        } else if (hasMin) {
          lines.push(`${col} is at least ${r.min.trim()}`);
        } else if (hasMax) {
          lines.push(`${col} is at most ${r.max.trim()}`);
        }
        break;
      }
      case "one_of": {
        const items = r.values
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
          .map((v) => escapeDslString(v));
        lines.push(`${col} is one of [${items.join(", ")}]`);
        break;
      }
    }
  }
  return formatBlock("health_check", refName, lines, getNodeColor(data));
}

export function serializeCustomSqlNode(
  data: CustomSqlNodeData,
  refName: string,
): string {
  const color = getNodeColor(data);
  const parts: string[] = [];
  if (color) {
    parts.push(`  color: ${escapeDslString(color)}`);
  }
  if (data.sql) {
    parts.push(formatTripleString(data.sql, "  "));
  }
  if (parts.length === 0) {
    return `custom_sql ${formatNodeRef(refName)} {}`;
  }
  return `custom_sql ${formatNodeRef(refName)} {\n${parts.join("\n")}\n}`;
}

export function serializeCustomJsNode(
  data: CustomJsNodeData,
  refName: string,
): string {
  const color = getNodeColor(data);
  const parts: string[] = [];
  if (color) {
    parts.push(`  color: ${escapeDslString(color)}`);
  }
  if (data.code) {
    parts.push(formatTripleString(data.code, "  "));
  }
  if (parts.length === 0) {
    return `custom_js ${formatNodeRef(refName)} {}`;
  }
  return `custom_js ${formatNodeRef(refName)} {\n${parts.join("\n")}\n}`;
}
