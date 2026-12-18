import { getNodeDefinition } from "@/engine/nodes";
import type {
  FuzzyAlgorithm,
  FuzzyNodeData,
  JoinNodeData,
  JoinType,
  UnionNodeData,
} from "@/engine/types";
import type {
  DslDiagnostic,
  FuzzyNodeDeclAst,
  JoinNodeDeclAst,
  UnionNodeDeclAst,
} from "../ast";
import { diagAt } from "./diagnostics";

const VALID_JOIN_TYPES = new Set<JoinType>([
  "INNER",
  "LEFT",
  "RIGHT",
  "FULL",
  "SEMI",
  "ANTI",
]);

const VALID_FUZZY_ALGOS = new Set<FuzzyAlgorithm>([
  "jaro_winkler",
  "levenshtein",
]);

export function buildJoinNodeData(
  decl: JoinNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): JoinNodeData {
  const base: JoinNodeData = getNodeDefinition("join").createData();
  let joinType = base.joinType;
  const keys: JoinNodeData["keys"] = [];
  let rightSuffix = base.rightSuffix;

  for (const entry of decl.entries) {
    if (entry.kind === "type") {
      if (!VALID_JOIN_TYPES.has(entry.joinType as JoinType)) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": неизвестный тип Join "${entry.joinType}" (доступны: ${Array.from(VALID_JOIN_TYPES).join(", ")})`,
            entry.loc,
          ),
        );
        continue;
      }
      joinType = entry.joinType as JoinType;
    } else if (entry.kind === "on") {
      for (const pair of entry.keys) {
        keys.push({
          id: `${nodeId}__key_${keys.length}`,
          left: pair.left,
          right: pair.right,
        });
      }
    } else {
      rightSuffix = entry.value;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    joinType,
    keys,
    rightSuffix,
  };
}

export function buildUnionNodeData(decl: UnionNodeDeclAst): UnionNodeData {
  const base: UnionNodeData = getNodeDefinition("union").createData();
  let distinct = base.distinct;
  for (const entry of decl.entries) {
    distinct = entry.value;
  }
  return {
    ...base,
    label: decl.ref.name,
    distinct,
  };
}

export function buildFuzzyNodeData(
  decl: FuzzyNodeDeclAst,
  errors: DslDiagnostic[],
): FuzzyNodeData {
  const base: FuzzyNodeData = getNodeDefinition("fuzzy").createData();
  let leftColumn = base.leftColumn;
  let rightColumn = base.rightColumn;
  let algorithm = base.algorithm;
  let threshold = base.threshold;
  let keepBestOnly = base.keepBestOnly;
  let rightSuffix = base.rightSuffix;

  for (const entry of decl.entries) {
    switch (entry.kind) {
      case "on":
        leftColumn = entry.left;
        rightColumn = entry.right;
        break;
      case "algo":
        if (!VALID_FUZZY_ALGOS.has(entry.algorithm as FuzzyAlgorithm)) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": неизвестный алгоритм fuzzy "${entry.algorithm}" (доступны: jaro_winkler, levenshtein)`,
              entry.loc,
            ),
          );
          continue;
        }
        algorithm = entry.algorithm as FuzzyAlgorithm;
        break;
      case "threshold":
        if (entry.value < 0 || entry.value > 1) {
          errors.push(
            diagAt(
              `Нода "${decl.ref.name}": threshold должен быть в диапазоне от 0 до 1`,
              entry.loc,
            ),
          );
          continue;
        }
        threshold = entry.value;
        break;
      case "best_only":
        keepBestOnly = entry.value;
        break;
      case "suffix":
        rightSuffix = entry.value;
        break;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    leftColumn,
    rightColumn,
    algorithm,
    threshold,
    keepBestOnly,
    rightSuffix,
  };
}
