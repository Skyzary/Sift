import { getNodeDefinition } from "@/engine/nodes";
import type {
  AggregateFn,
  AggregateNodeData,
  CastNodeData,
  CastTargetType,
  CleanNodeData,
  CleanRule,
  DeduplicateNodeData,
  FilterCondition,
  FilterNodeData,
  FormulaNodeData,
  SelectNodeData,
  SourceNodeData,
} from "@/engine/types";
import type {
  AggregateNodeDeclAst,
  CastNodeDeclAst,
  CleanNodeDeclAst,
  DeduplicateNodeDeclAst,
  DslDiagnostic,
  FilterNodeDeclAst,
  FormulaNodeDeclAst,
  SelectNodeDeclAst,
  SourceNodeDeclAst,
} from "../ast";
import { diagAt } from "./diagnostics";

const VALID_CAST_TYPES = new Set<CastTargetType>([
  "VARCHAR",
  "BIGINT",
  "DOUBLE",
  "DATE",
  "TIMESTAMP",
  "BOOLEAN",
]);

const VALID_AGG_FNS = new Set<AggregateFn>([
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
  "COUNT_DISTINCT",
  "LIST",
]);

export function buildSourceNodeData(
  decl: SourceNodeDeclAst,
  errors: DslDiagnostic[],
): SourceNodeData {
  const base: SourceNodeData = getNodeDefinition("source").createData();
  if (!decl.fileName.trim()) {
    errors.push(
      diagAt(
        `Источник "${decl.ref.name}": имя файла не может быть пустым`,
        decl.loc,
      ),
    );
  }
  return {
    ...base,
    label: decl.ref.name,
    fileName: decl.fileName,
  };
}

export function buildSelectNodeData(
  decl: SelectNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): SelectNodeData {
  const base: SelectNodeData = getNodeDefinition("select").createData();
  let mode: "keep" | "drop" | null = null;
  const columns: string[] = [];
  const renames: SelectNodeData["renames"] = [];

  for (const entry of decl.entries) {
    if (entry.kind === "keep" || entry.kind === "drop") {
      if (mode !== null && mode !== entry.kind) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": нельзя одновременно указывать keep и drop в одном блоке select`,
            entry.loc,
          ),
        );
        continue;
      }
      mode = entry.kind;
      columns.push(...entry.columns);
    } else {
      for (const item of entry.renames) {
        renames.push({
          id: `${nodeId}__rename_${renames.length}`,
          from: item.from,
          to: item.to,
        });
      }
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    mode: mode ?? base.mode,
    columns,
    renames,
  };
}

export function buildCastNodeData(
  decl: CastNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): CastNodeData {
  const base: CastNodeData = getNodeDefinition("cast").createData();
  const casts: CastNodeData["casts"] = [];

  decl.entries.forEach((entry, idx) => {
    if (!VALID_CAST_TYPES.has(entry.targetType as CastTargetType)) {
      errors.push(
        diagAt(
          `Нода "${decl.ref.name}": недопустимый тип Cast "${entry.targetType}" (доступны: ${Array.from(VALID_CAST_TYPES).join(", ")})`,
          entry.loc,
        ),
      );
      return;
    }
    casts.push({
      id: `${nodeId}__cast_${idx}`,
      column: entry.column,
      type: entry.targetType as CastTargetType,
      tryCast: entry.tryCast,
    });
  });

  return {
    ...base,
    label: decl.ref.name,
    casts,
  };
}

export function buildFilterNodeData(
  decl: FilterNodeDeclAst,
  nodeId: string,
): FilterNodeData {
  const base: FilterNodeData = getNodeDefinition("filter").createData();
  const conditions: FilterCondition[] = decl.conditions.map((cond, idx) => {
    const baseCond: FilterCondition = {
      id: `${nodeId}__cond_${idx}`,
      column: cond.column,
      operator: cond.operator,
      value: cond.value,
    };
    if (idx > 0) {
      baseCond.combinator = cond.combinator ?? "AND";
    }
    return baseCond;
  });

  const defaultCombinator: "AND" | "OR" =
    conditions.length > 1 && conditions[1].combinator
      ? conditions[1].combinator
      : base.combinator;

  return {
    ...base,
    label: decl.ref.name,
    combinator: defaultCombinator,
    conditions,
  };
}

export function buildFormulaNodeData(
  decl: FormulaNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): FormulaNodeData {
  const base: FormulaNodeData = getNodeDefinition("formula").createData();
  const fields: FormulaNodeData["fields"] = [];

  decl.entries.forEach((entry, idx) => {
    if (!entry.expression.trim()) {
      errors.push(
        diagAt(
          `Нода "${decl.ref.name}": пустое выражение для поля "${entry.name}"`,
          entry.loc,
        ),
      );
      return;
    }
    if (entry.expression.includes(";")) {
      errors.push(
        diagAt(
          `Нода "${decl.ref.name}": выражение для поля "${entry.name}" не может содержать ";"`,
          entry.loc,
        ),
      );
      return;
    }
    fields.push({
      id: `${nodeId}__field_${idx}`,
      name: entry.name,
      expression: entry.expression,
    });
  });

  return {
    ...base,
    label: decl.ref.name,
    fields,
  };
}

export function buildCleanNodeData(
  decl: CleanNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): CleanNodeData {
  const base: CleanNodeData = getNodeDefinition("clean").createData();
  const rules: CleanRule[] = decl.entries.map((entry, idx) => {
    let trim = false;
    let collapseSpaces = false;
    let caseTransform: CleanRule["caseTransform"] = "none";
    let coalesceValue = "";

    for (const action of entry.actions) {
      switch (action.kind) {
        case "trim":
          trim = true;
          break;
        case "collapse_spaces":
          collapseSpaces = true;
          break;
        case "lower":
        case "upper":
        case "title":
          if (caseTransform !== "none" && caseTransform !== action.kind) {
            errors.push(
              diagAt(
                `Нода "${decl.ref.name}": конфликтующие преобразования регистра "${caseTransform}" и "${action.kind}" для колонки "${entry.column}"`,
                action.loc,
              ),
            );
          }
          caseTransform = action.kind;
          break;
        case "coalesce":
          coalesceValue = action.value;
          break;
      }
    }

    return {
      id: `${nodeId}__clean_${idx}`,
      column: entry.column,
      trim,
      collapseSpaces,
      caseTransform,
      coalesceValue,
    };
  });

  return {
    ...base,
    label: decl.ref.name,
    rules,
  };
}

export function buildDeduplicateNodeData(
  decl: DeduplicateNodeDeclAst,
): DeduplicateNodeData {
  const base: DeduplicateNodeData =
    getNodeDefinition("deduplicate").createData();
  const keys: string[] = [];
  let orderBy = base.orderBy;
  let orderDir = base.orderDir;

  for (const entry of decl.entries) {
    if (entry.kind === "by") {
      keys.push(...entry.keys);
    } else {
      orderBy = entry.column;
      orderDir = entry.dir;
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    keys,
    orderBy,
    orderDir,
  };
}

export function buildAggregateNodeData(
  decl: AggregateNodeDeclAst,
  nodeId: string,
  errors: DslDiagnostic[],
): AggregateNodeData {
  const base: AggregateNodeData = getNodeDefinition("aggregate").createData();
  const groupBy: string[] = [];
  const aggregations: AggregateNodeData["aggregations"] = [];

  for (const entry of decl.entries) {
    if (entry.kind === "by") {
      groupBy.push(...entry.columns);
    } else {
      if (!VALID_AGG_FNS.has(entry.fn as AggregateFn)) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": неизвестная функция агрегации "${entry.fn}" (доступны: ${Array.from(VALID_AGG_FNS).join(", ")})`,
            entry.loc,
          ),
        );
        continue;
      }
      if (entry.fn !== "COUNT" && !entry.column.trim()) {
        errors.push(
          diagAt(
            `Нода "${decl.ref.name}": функция ${entry.fn} требует указания колонки`,
            entry.loc,
          ),
        );
        continue;
      }
      aggregations.push({
        id: `${nodeId}__agg_${aggregations.length}`,
        alias: entry.alias,
        fn: entry.fn as AggregateFn,
        column: entry.column,
      });
    }
  }

  return {
    ...base,
    label: decl.ref.name,
    groupBy,
    aggregations,
  };
}
