import { z } from "zod";
import { escapeIdentifier, escapeSqlString } from "../sql-utils";
import type { HealthCheckNodeData, HealthRule } from "../types";
import { defineNode } from "./types";

const HealthRuleSchema = z
  .object({
    id: z.string(),
    column: z.string().trim().min(1, "Укажите колонку для проверки"),
    rule: z.enum(["not_null", "unique", "regex", "range", "one_of"]),
    pattern: z.string(),
    min: z.string(),
    max: z.string(),
    values: z.string(),
  })
  .superRefine((val, ctx) => {
    if (val.rule === "regex" && !val.pattern.trim()) {
      ctx.addIssue({
        code: "custom",
        message: `Колонка "${val.column}": укажите регулярное выражение`,
      });
    }
    if (val.rule === "one_of") {
      const items = val.values
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      if (items.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: `Колонка "${val.column}": укажите список допустимых значений через запятую`,
        });
      }
    }
    if (val.rule === "range") {
      const hasMin = val.min.trim() !== "";
      const hasMax = val.max.trim() !== "";
      if (!hasMin && !hasMax) {
        ctx.addIssue({
          code: "custom",
          message: `Колонка "${val.column}": укажите min и/или max для диапазона`,
        });
      }
      if (hasMin && !Number.isFinite(Number(val.min))) {
        ctx.addIssue({
          code: "custom",
          message: `Колонка "${val.column}": некорректное значение min`,
        });
      }
      if (hasMax && !Number.isFinite(Number(val.max))) {
        ctx.addIssue({
          code: "custom",
          message: `Колонка "${val.column}": некорректное значение max`,
        });
      }
    }
  });

function compileHealthCondition(rule: HealthRule): {
  expr: string;
  label: string;
} {
  const parsed = HealthRuleSchema.safeParse(rule);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Некорректное правило проверки");
  }

  const data = parsed.data;
  const col = escapeIdentifier(data.column);
  let raw: string;

  switch (data.rule) {
    case "not_null":
      raw = `${col} IS NOT NULL`;
      break;
    case "unique":
      raw = `${col} IS NULL OR COUNT(*) OVER (PARTITION BY ${col}) = 1`;
      break;
    case "regex":
      raw = `regexp_full_match(CAST(${col} AS VARCHAR), ${escapeSqlString(data.pattern)})`;
      break;
    case "range": {
      const numCol = `TRY_CAST(${col} AS DOUBLE)`;
      const bounds: string[] = [];
      if (data.min.trim() !== "") {
        bounds.push(`${numCol} >= ${Number(data.min)}`);
      }
      if (data.max.trim() !== "") {
        bounds.push(`${numCol} <= ${Number(data.max)}`);
      }
      raw = `(${bounds.join(" AND ")})`;
      break;
    }
    case "one_of": {
      const list = data.values
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
        .map(escapeSqlString)
        .join(", ");
      raw = `CAST(${col} AS VARCHAR) IN (${list})`;
      break;
    }
  }

  return {
    expr: `COALESCE((${raw}), FALSE)`,
    label: escapeSqlString(`${data.column}: ${data.rule}`),
  };
}

export const healthCheckNodeDef = defineNode<HealthCheckNodeData>({
  kind: "healthCheck",
  title: "Health Check",
  description: "Валидация строк с маршрутизацией в valid и quarantine",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["valid", "quarantine"],
  needsInputColumns: true,
  createData: () => ({
    kind: "healthCheck",
    label: "Health Check",
    rules: [],
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    const cteA = `${ctx.cteName}_a`;
    const cteValid = `${ctx.cteName}_valid`;
    const cteQuarantine = `${ctx.cteName}_quarantine`;

    const inCols = ctx.inputColumns?.in ?? [];
    const existingReserved = ["__sift_valid", "quarantine_reason"].filter((c) =>
      inCols.includes(c),
    );
    const selectStar =
      existingReserved.length > 0
        ? `* EXCLUDE (${existingReserved.map(escapeIdentifier).join(", ")})`
        : "*";

    if (data.rules.length === 0) {
      return {
        ctes: [
          {
            name: cteA,
            sql: `SELECT ${selectStar}, TRUE AS __sift_valid, '' AS quarantine_reason FROM ${parent}`,
          },
          {
            name: cteValid,
            sql: `SELECT * EXCLUDE (__sift_valid, quarantine_reason) FROM ${cteA} WHERE __sift_valid`,
          },
          {
            name: cteQuarantine,
            sql: `SELECT * EXCLUDE (__sift_valid) FROM ${cteA} WHERE NOT __sift_valid`,
          },
        ],
        outputs: { valid: cteValid, quarantine: cteQuarantine },
      };
    }

    const conds = data.rules.map((r) => compileHealthCondition(r));

    const allValid = conds.map((c) => c.expr).join(" AND ");
    const reasons = conds
      .map((c) => `CASE WHEN NOT (${c.expr}) THEN ${c.label} END`)
      .join(", ");

    return {
      ctes: [
        {
          name: cteA,
          sql: `SELECT ${selectStar}, (${allValid}) AS __sift_valid, concat_ws(', ', ${reasons}) AS quarantine_reason FROM ${parent}`,
        },
        {
          name: cteValid,
          sql: `SELECT * EXCLUDE (__sift_valid, quarantine_reason) FROM ${cteA} WHERE __sift_valid`,
        },
        {
          name: cteQuarantine,
          sql: `SELECT * EXCLUDE (__sift_valid) FROM ${cteA} WHERE NOT __sift_valid`,
        },
      ],
      outputs: { valid: cteValid, quarantine: cteQuarantine },
    };
  },
  summary: (data) => `Проверок: ${data.rules.length}`,
});
