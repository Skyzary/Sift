import { escapeIdentifier, escapeSqlString } from "../sql-utils";
import type { TimeSeriesNodeData } from "../types";
import { defineNode } from "./types";

export const timeseriesNodeDef = defineNode<TimeSeriesNodeData>({
  kind: "timeseries",
  title: "Time Series",
  description: "Ресемплинг, скользящее среднее, дельты и fill-forward",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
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
    const tExpr = `CAST(${tCol} AS TIMESTAMP)`;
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
        const partSelects = parts.map(escapeIdentifier);
        const aggSelects = vals.map(
          (v) =>
            `${data.aggregate}(${escapeIdentifier(v)}) AS ${escapeIdentifier(v)}`,
        );
        const selects = [
          `time_bucket(INTERVAL ${escapeSqlString(data.interval)}, ${tExpr}) AS ${tCol}`,
          ...partSelects,
          ...aggSelects,
        ];
        sql = `SELECT ${selects.join(", ")} FROM ${parent} GROUP BY ALL ORDER BY ${tCol}`;
        break;
      }
      case "moving_average": {
        const win = Math.max(1, Math.floor(data.windowSize || 3));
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
        const deltaExprs = vals.map((v) => {
          const col = escapeIdentifier(v);
          return `(${col} - LAG(${col}) OVER (${overClause})) AS ${escapeIdentifier(`${v}_delta`)}`;
        });
        deltaExprs.push(
          `date_diff('second', LAG(${tExpr}) OVER (${overClause}), ${tExpr}) AS "t_delta_sec"`,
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
