import {
  escapeIdentifier,
  escapeSqlString,
  makeUniqueColumnName,
} from "../sql-utils";
import type { TimeSeriesNodeData } from "../types";
import { defineNode } from "./types";

export const timeseriesNodeDef = defineNode<TimeSeriesNodeData>({
  kind: "timeseries",
  title: "Time Series",
  description: "Ресемплинг, скользящее среднее, дельты и fill-forward",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  needsInputColumns: true,
  createData: () => ({
    kind: "timeseries",
    label: "Time Series",
    operation: "resample",
    timeColumn: "",
    valueColumns: [],
    partitionBy: [],
    interval: "1 hour",
    aggregate: "AVG",
    windowSize: 3,
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const vals = data.valueColumns.filter((c) => c.trim().length > 0);
    if (!data.timeColumn.trim() || vals.length === 0) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const tCol = escapeIdentifier(data.timeColumn);
    const tExpr = `TRY_CAST(${tCol} AS TIMESTAMP)`;
    const parts = data.partitionBy.filter((c) => c.trim().length > 0);
    const partitionClause =
      parts.length > 0
        ? `PARTITION BY ${parts.map(escapeIdentifier).join(", ")}`
        : "";
    const overClause = [partitionClause, `ORDER BY ${tExpr}`]
      .filter(Boolean)
      .join(" ");

    let sql: string;

    switch (data.operation) {
      case "resample": {
        const timeColLower = data.timeColumn.toLowerCase();
        const usedLower = new Set<string>([timeColLower]);
        const uniqueParts = parts.filter((p) => {
          const lower = p.toLowerCase();
          if (usedLower.has(lower)) return false;
          usedLower.add(lower);
          return true;
        });
        const partSelects = uniqueParts.map(escapeIdentifier);
        const aggSelects = vals.map((v) => {
          const alias = usedLower.has(v.toLowerCase())
            ? makeUniqueColumnName(
                `${v}_${data.aggregate.toLowerCase()}`,
                usedLower,
              )
            : makeUniqueColumnName(v, usedLower);
          return `${data.aggregate}(${escapeIdentifier(v)}) AS ${escapeIdentifier(alias)}`;
        });
        const selects = [
          `time_bucket(INTERVAL ${escapeSqlString(data.interval)}, ${tExpr}) AS ${tCol}`,
          ...partSelects,
          ...aggSelects,
        ];
        sql = `SELECT ${selects.join(", ")} FROM ${parent} GROUP BY ALL ORDER BY ${tCol}`;
        break;
      }
      case "moving_average": {
        const rawWin = Number(data.windowSize);
        const win = Math.max(
          1,
          Math.floor(Number.isFinite(rawWin) ? rawWin : 3),
        );
        const preceding = Math.max(0, win - 1);
        const maExprs = vals.map((v) => {
          const col = escapeIdentifier(v);
          const alias = escapeIdentifier(`${v}_ma${win}`);
          return `AVG(${col}) OVER (${overClause} ROWS BETWEEN ${preceding} PRECEDING AND CURRENT ROW) AS ${alias}`;
        });
        sql = `SELECT *, ${maExprs.join(", ")} FROM ${parent}`;
        break;
      }
      case "delta": {
        const usedLower = new Set(
          (ctx.inputColumns.in ?? []).map((c) => c.toLowerCase()),
        );
        const deltaExprs = vals.map((v) => {
          const col = escapeIdentifier(v);
          const alias = makeUniqueColumnName(`${v}_delta`, usedLower);
          return `(${col} - LAG(${col}) OVER (${overClause})) AS ${escapeIdentifier(alias)}`;
        });
        const tDeltaAlias = makeUniqueColumnName("t_delta_sec", usedLower);
        deltaExprs.push(
          `date_diff('second', LAG(${tExpr}) OVER (${overClause}), ${tExpr}) AS ${escapeIdentifier(tDeltaAlias)}`,
        );
        sql = `SELECT *, ${deltaExprs.join(", ")} FROM ${parent}`;
        break;
      }
      case "fill_forward": {
        const replaceExprs = vals.map((v) => {
          const col = escapeIdentifier(v);
          return `LAST_VALUE(${col} IGNORE NULLS) OVER (${overClause} ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS ${col}`;
        });
        sql = `SELECT * REPLACE (${replaceExprs.join(", ")}) FROM ${parent}`;
        break;
      }
    }

    return {
      ctes: [{ name: ctx.cteName, sql }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) =>
    data.timeColumn ? `${data.operation} (${data.timeColumn})` : "Не настроен",
});
