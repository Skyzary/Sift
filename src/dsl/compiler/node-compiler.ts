import type { PipelineNodeData } from "@/engine/types";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";
import type { DslDiagnostic, NodeDeclStmtAst } from "../ast";
import {
  buildCustomJsNodeData,
  buildCustomSqlNodeData,
  buildGeoNodeData,
  buildHealthCheckNodeData,
  buildJsonNodeData,
  buildPivotNodeData,
  buildTimeSeriesNodeData,
  buildUnpivotNodeData,
  buildWindowNodeData,
} from "./advanced-nodes";
import {
  buildAggregateNodeData,
  buildCastNodeData,
  buildCleanNodeData,
  buildDeduplicateNodeData,
  buildFilterNodeData,
  buildFormulaNodeData,
  buildSelectNodeData,
  buildSourceNodeData,
} from "./basic-nodes";
import {
  buildFuzzyNodeData,
  buildJoinNodeData,
  buildUnionNodeData,
} from "./combine-nodes";
import { buildCustomNodeData } from "./custom-nodes";
import {
  buildLinkTypeNodeData,
  buildObjectTypeNodeData,
} from "./ontology-nodes";

export function buildNodeData(
  decl: NodeDeclStmtAst,
  nodeId: string,
  errors: DslDiagnostic[],
  templateMap: ReadonlyMap<string, CustomNodeTemplate>,
): PipelineNodeData {
  switch (decl.kind) {
    case "source":
      return buildSourceNodeData(decl, errors);
    case "select":
      return buildSelectNodeData(decl, nodeId, errors);
    case "cast":
      return buildCastNodeData(decl, nodeId, errors);
    case "filter":
      return buildFilterNodeData(decl, nodeId);
    case "formula":
      return buildFormulaNodeData(decl, nodeId, errors);
    case "clean":
      return buildCleanNodeData(decl, nodeId, errors);
    case "deduplicate":
      return buildDeduplicateNodeData(decl);
    case "aggregate":
      return buildAggregateNodeData(decl, nodeId, errors);
    case "join":
      return buildJoinNodeData(decl, nodeId, errors);
    case "union":
      return buildUnionNodeData(decl);
    case "fuzzy":
      return buildFuzzyNodeData(decl, errors);
    case "window":
      return buildWindowNodeData(decl, nodeId, errors);
    case "pivot":
      return buildPivotNodeData(decl, errors);
    case "unpivot":
      return buildUnpivotNodeData(decl);
    case "json":
      return buildJsonNodeData(decl, nodeId);
    case "timeseries":
      return buildTimeSeriesNodeData(decl, errors);
    case "geo":
      return buildGeoNodeData(decl, errors);
    case "healthCheck":
      return buildHealthCheckNodeData(decl, nodeId, errors);
    case "customSql":
      return buildCustomSqlNodeData(decl);
    case "customJs":
      return buildCustomJsNodeData(decl);
    case "objectType":
      return buildObjectTypeNodeData(decl, nodeId);
    case "linkType":
      return buildLinkTypeNodeData(decl);
    case "customNode":
      return buildCustomNodeData(decl, errors, templateMap);
  }
}
