import type { PipelineNodeData } from "@/engine/types";
import {
  serializeCustomJsNode,
  serializeCustomSqlNode,
  serializeGeoNode,
  serializeHealthCheckNode,
  serializeJsonNode,
  serializePivotNode,
  serializeTimeSeriesNode,
  serializeUnpivotNode,
  serializeWindowNode,
} from "./advanced-nodes";
import {
  serializeAggregateNode,
  serializeCastNode,
  serializeCleanNode,
  serializeDeduplicateNode,
  serializeFilterNode,
  serializeFormulaNode,
  serializeSelectNode,
  serializeSourceNode,
} from "./basic-nodes";
import {
  serializeFuzzyNode,
  serializeJoinNode,
  serializeUnionNode,
} from "./combine-nodes";
import { serializeUseNode } from "./custom-nodes";
import {
  serializeLinkTypeNode,
  serializeObjectTypeNode,
} from "./ontology-nodes";

export function serializeNode(data: PipelineNodeData, refName: string): string {
  switch (data.kind) {
    case "source":
      return serializeSourceNode(data, refName);
    case "select":
      return serializeSelectNode(data, refName);
    case "cast":
      return serializeCastNode(data, refName);
    case "filter":
      return serializeFilterNode(data, refName);
    case "formula":
      return serializeFormulaNode(data, refName);
    case "clean":
      return serializeCleanNode(data, refName);
    case "deduplicate":
      return serializeDeduplicateNode(data, refName);
    case "aggregate":
      return serializeAggregateNode(data, refName);
    case "join":
      return serializeJoinNode(data, refName);
    case "union":
      return serializeUnionNode(data, refName);
    case "fuzzy":
      return serializeFuzzyNode(data, refName);
    case "window":
      return serializeWindowNode(data, refName);
    case "pivot":
      return serializePivotNode(data, refName);
    case "unpivot":
      return serializeUnpivotNode(data, refName);
    case "json":
      return serializeJsonNode(data, refName);
    case "timeseries":
      return serializeTimeSeriesNode(data, refName);
    case "geo":
      return serializeGeoNode(data, refName);
    case "healthCheck":
      return serializeHealthCheckNode(data, refName);
    case "customSql":
      return serializeCustomSqlNode(data, refName);
    case "customJs":
      return serializeCustomJsNode(data, refName);
    case "objectType":
      return serializeObjectTypeNode(data, refName);
    case "linkType":
      return serializeLinkTypeNode(data, refName);
    case "customNode":
      return serializeUseNode(data, refName);
  }
}
