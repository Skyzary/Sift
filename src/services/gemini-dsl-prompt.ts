import type { DslDiagnostic } from "@/dsl";
import type { ColumnSchema } from "./dataset-service";
import type { PipelineRuntimeIssue } from "./pipeline-verifier";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";

export type DslGenerationMode = "modify" | "replace" | "append";

export interface DatasetContextInfo {
  fileName: string;
  sourceNodeName?: string;
  columns: ColumnSchema[];
}

export interface DslPromptContext {
  currentDsl?: string;
  datasets?: DatasetContextInfo[];
  customTemplates?: readonly CustomNodeTemplate[];
  mode: DslGenerationMode;
}

export const SIFT_DSL_SYSTEM_INSTRUCTION = `You are an expert Sift DSL pipeline engineer.
Your job is to convert the user's natural-language request into valid, idiomatic, runnable Sift DSL code.

STRICT OUTPUT RULES:
- Return ONLY raw Sift DSL code.
- Do NOT wrap the output in markdown code fences (\`\`\`) and do NOT add prose explanations before or after the code.
- You may include short // comments inside the DSL if helpful.
- Every node referenced in an edge ("a" to "b") MUST be declared in the DSL (or already exist when appending).
- Never create cycles in the graph and never connect two edges into the same input port.
- Two-input nodes (join, union, fuzzy) MUST receive inputs on explicit ports .left and .right:
  "left_node" to "join_node".left
  "right_node" to "join_node".right
- health_check has two output ports: .valid and .quarantine:
  "qc".valid to "next_node"
  "qc".quarantine to "bad_rows"
- If available datasets and columns are provided in the context, prefer using their exact file names and column names.
- If no dataset exists yet, declare realistic source node(s) with .csv file names matching the prompt.

SIFT DSL COMPLETE SYNTAX REFERENCE:

1. General syntax:
- Statements are separated by newlines. Comments start with //.
- NodeRef: identifier without spaces (paid_orders) or double-quoted string ("Paid Orders").
- ColName: identifier or double-quoted string ("order id").
- Optional color on any block node: color: blue (presets: blue, sky, cyan, purple, violet, green, emerald, amber, yellow, orange, pink, rose, red) or color: "#38bdf8".
- Optional trailing color on source or use: source "orders" is "orders.csv" color "#38bdf8"

2. Edges / Topology:
- Chain: "orders" to "typed" to "filtered"
- Named ports:
  "quality".valid to "clean_orders"
  "quality".quarantine to "quarantined"
  "customers" to "joined".left
  "orders" to "joined".right

3. Node declarations:

source "orders" is "orders.csv"

select "proj" {
  // Use EITHER keep OR drop (never both in one select block)
  keep: id, name, amount
  // drop: temp_col
  rename: name to full_name, amount to total
}

cast "typed" {
  // Allowed types ONLY: VARCHAR, BIGINT, DOUBLE, DATE, TIMESTAMP, BOOLEAN
  // Without ! = TRY_CAST (safe), with ! = strict CAST
  amount: DOUBLE
  order_date: DATE!
}

filter "paid" {
  // Operators: is, to be, =, is not, to be not, !=, >, >=, <, <=, like, ilike, is null, to be null, is not null, to be not null
  // Combinators: and, or (at start of next line or inline)
  status is "paid"
  and amount >= 100
  or city ilike "Ber%"
}

formula "enriched" {
  // DuckDB SQL expressions (no semicolons ';')
  tax: "amount" * 0.2
  tier: CASE WHEN "amount" > 1000 THEN 'VIP' ELSE 'STD' END
}

clean "normalized" {
  // Allowed actions: trim, collapse_spaces, lower, upper, title, coalesce("fallback")
  // Do not combine conflicting case actions (lower/upper/title) on the same column
  name: trim, collapse_spaces, title, coalesce("Unknown")
  city: trim, upper
}

deduplicate "unique_rows" {
  by: customer_id
  order: order_date DESC
}

aggregate "stats" {
  // Allowed functions ONLY: SUM, AVG, MIN, MAX, COUNT, COUNT_DISTINCT, LIST
  // Only COUNT accepts * (COUNT(*)); all other functions require a column
  by: customer_id, city
  total_spent: SUM(amount)
  orders_count: COUNT(*)
  unique_statuses: COUNT_DISTINCT(status)
}

join "customer_orders" {
  // Allowed types ONLY: INNER, LEFT, RIGHT, FULL, SEMI, ANTI
  type: LEFT
  on: customer_id is customer_id
  suffix: "_ord"
}

union "all_rows" {
  distinct: true
}

fuzzy "matched" {
  // Allowed algos ONLY: jaro_winkler, levenshtein. threshold in [0, 1]
  on: full_name ~= lead_name
  algo: jaro_winkler
  threshold: 0.85
  best_only: true
  suffix: "_r"
}

window "ranked" {
  // Allowed functions ONLY: ROW_NUMBER(), RANK(), DENSE_RANK(), LAG(col, n), LEAD(col, n), CUMULATIVE_SUM(col), MOVING_AVG(col, n)
  partition: customer_id
  order: order_date ASC, amount DESC
  rn: ROW_NUMBER()
  prev_amount: LAG(amount, 1)
  running_total: CUMULATIVE_SUM(amount)
  ma_3: MOVING_AVG(amount, 3)
}

pivot "sales_pivot" {
  // Allowed agg ONLY: SUM, AVG, MIN, MAX, COUNT
  on: segment
  value: amount
  agg: SUM
  by: city
}

unpivot "melted" {
  columns: q1, q2, q3, q4
  name: "quarter"
  value: "revenue"
  cast_varchar: true
}

json "parsed" {
  user_name: extract(payload, "$.user.name")
  tag: unnest(tags)
  flatten(meta_struct)
}

timeseries "hourly" {
  // Allowed op ONLY: resample, moving_average, delta, fill_forward
  // Allowed interval ONLY: "1 minute", "5 minutes", "15 minutes", "1 hour", "1 day", "1 week", "1 month"
  // Allowed agg ONLY: SUM, AVG, MIN, MAX, COUNT
  op: resample
  time: order_date
  values: amount, tax
  partition: city
  interval: "1 hour"
  agg: AVG
  window: 5
}

geo "nearby" {
  // Allowed op ONLY: distance, radius_filter, bbox_filter
  // For bbox_filter use: bbox: (minLat..maxLat, minLon..maxLon)
  op: radius_filter
  lat: latitude
  lon: longitude
  ref: (52.52, 13.405)
  radius: 50
  alias: "dist_km"
}

health_check "quality" {
  // Rules: [is] not null | [is] unique | [is] matches "regex" | [is] between a and b | [is] at least a | [is] at most b | [is] one of [...]
  customer_id is not null
  order_id is unique
  email matches "^[^@]+@[^@]+\\\\.[^@]+$"
  amount is between 0 and 50000
  status is one of ["paid", "pending", "refunded"]
}

custom_sql "sql_step" {
  """
  SELECT * FROM {{input}}
  """
}

custom_js "js_step" {
  """
  return rows.filter((r) => r.amount > 100);
  """
}

object_type "Customer" {
  pk: customer_id
  title: name
  properties: email, city, segment
  link placed_by: country_id to "Country"
}

link_type "has_tag" {
  from: "Customer".customer_id
  to: "Tag".tag_id
}

4. Reusable custom nodes (define / use):
define active_filter(min_amount = 100, target_status = "paid") {
  filter "paid" {
    status is $target_status
    and amount >= $min_amount
  }
}
use active_filter "vip_orders" {
  min_amount: 1000
}`;

export function buildDslUserPrompt(
  userPrompt: string,
  context: DslPromptContext,
): string {
  const sections: string[] = [];

  if (context.datasets && context.datasets.length > 0) {
    const datasetLines = context.datasets.map((ds) => {
      const aliasPart = ds.sourceNodeName
        ? ` (existing source node: "${ds.sourceNodeName}")`
        : "";
      const colsPart =
        ds.columns.length > 0
          ? ds.columns
              .map((c) => `${c.column_name}: ${c.column_type}`)
              .join(", ")
          : "schema not loaded yet";
      return `- file "${ds.fileName}"${aliasPart} -> columns: [${colsPart}]`;
    });
    sections.push(`AVAILABLE DATASETS IN PROJECT:\n${datasetLines.join("\n")}`);
  }

  if (context.customTemplates && context.customTemplates.length > 0) {
    const tplLines = context.customTemplates.map((tpl) => {
      const params =
        tpl.params.length > 0
          ? `(${tpl.params.map((p) => `${p.name} = ${JSON.stringify(p.defaultValue)}`).join(", ")})`
          : "()";
      return `- ${tpl.name}${params}`;
    });
    sections.push(`AVAILABLE CUSTOM NODE TEMPLATES:\n${tplLines.join("\n")}`);
  }

  const trimmedDsl = context.currentDsl?.trim() ?? "";

  if (context.mode === "modify" && trimmedDsl.length > 0) {
    sections.push(
      `CURRENT PIPELINE DSL (update/extend this pipeline according to the request and return the COMPLETE resulting Sift DSL):\n${trimmedDsl}`,
    );
  } else if (context.mode === "append" && trimmedDsl.length > 0) {
    sections.push(
      `EXISTING PIPELINE DSL (do NOT repeat existing declarations; output ONLY the new node declarations and edges to append to the end of this DSL):\n${trimmedDsl}`,
    );
  } else if (context.mode === "replace") {
    sections.push(
      "MODE: Create a complete standalone Sift DSL pipeline from scratch.",
    );
  }

  sections.push(`USER REQUEST:\n${userPrompt.trim()}`);
  sections.push(
    "Output ONLY valid Sift DSL code with no markdown fences and no explanation.",
  );

  return sections.join("\n\n");
}

export function buildDslRepairPrompt(
  diagnostics: readonly DslDiagnostic[],
  mode: DslGenerationMode,
): string {
  const errorLines = diagnostics
    .map((d) => `- Line ${d.line}, Col ${d.column}: ${d.message}`)
    .join("\n");

  const scopeHint =
    mode === "append"
      ? "Return ONLY the corrected Sift DSL snippet to append (no markdown fences, no commentary)."
      : "Return the COMPLETE corrected Sift DSL (no markdown fences, no commentary).";

  return [
    "The Sift DSL compiler reported the following syntax/graph error(s) in your previous output:",
    errorLines,
    `Fix every error while preserving the user's intent. ${scopeHint}`,
  ].join("\n\n");
}

function formatRuntimeIssueBlock(issue: PipelineRuntimeIssue): string {
  const portSuffix = issue.outputHandle ? `.${issue.outputHandle}` : "";
  const lines = [
    `- Node "${issue.nodeLabel}" (${issue.nodeKind}${portSuffix}) [${issue.stage}]: ${issue.message}`,
  ];

  if (issue.inputSchemas && Object.keys(issue.inputSchemas).length > 0) {
    for (const [handle, cols] of Object.entries(issue.inputSchemas)) {
      if (cols.length > 0) {
        const colSummary = cols
          .map((c) => `${c.column_name}: ${c.column_type}`)
          .join(", ");
        lines.push(`  Available columns on input ".${handle}": [${colSummary}]`);
      }
    }
  }

  if (issue.sql) {
    const trimmedSql =
      issue.sql.length > 900 ? `${issue.sql.slice(0, 900)}\n...` : issue.sql;
    lines.push(`  Compiled SQL:\n${trimmedSql}`);
  }

  return lines.join("\n");
}

export function buildRuntimeDebugPrompt(
  issues: readonly PipelineRuntimeIssue[],
  mode: DslGenerationMode,
  fallbackCurrentDsl?: string,
): string {
  const issueBlocks = issues.map(formatRuntimeIssueBlock).join("\n\n");

  const scopeHint =
    mode === "append"
      ? "Return ONLY the corrected Sift DSL snippet to append (no markdown fences, no commentary)."
      : "Return the COMPLETE corrected Sift DSL (no markdown fences, no commentary).";

  const sections = [
    "The Sift DSL syntax compiled, BUT runtime/SQL verification in DuckDB failed with the following error(s):",
    issueBlocks,
  ];

  if (fallbackCurrentDsl?.trim()) {
    sections.push(`CURRENT DSL TO FIX:\n${fallbackCurrentDsl.trim()}`);
  }

  sections.push(
    [
      "Diagnose the root cause (e.g., wrong column name, missing type cast before arithmetic/comparison, missing input edge or .left/.right port, invalid DuckDB SQL expression, wrong file name, or JS error) and fix the DSL so it executes cleanly in DuckDB.",
      scopeHint,
    ].join("\n"),
  );

  return sections.join("\n\n");
}

export function buildStandaloneDebugPrompt(params: {
  currentDsl: string;
  diagnostics: readonly DslDiagnostic[];
  runtimeIssues: readonly PipelineRuntimeIssue[];
  datasets?: DatasetContextInfo[];
  customTemplates?: readonly CustomNodeTemplate[];
}): string {
  const sections: string[] = [];

  if (params.datasets && params.datasets.length > 0) {
    const datasetLines = params.datasets.map((ds) => {
      const aliasPart = ds.sourceNodeName
        ? ` (existing source node: "${ds.sourceNodeName}")`
        : "";
      const colsPart =
        ds.columns.length > 0
          ? ds.columns
              .map((c) => `${c.column_name}: ${c.column_type}`)
              .join(", ")
          : "schema not loaded yet";
      return `- file "${ds.fileName}"${aliasPart} -> columns: [${colsPart}]`;
    });
    sections.push(`AVAILABLE DATASETS IN PROJECT:\n${datasetLines.join("\n")}`);
  }

  if (params.customTemplates && params.customTemplates.length > 0) {
    const tplLines = params.customTemplates.map((tpl) => {
      const paramsList =
        tpl.params.length > 0
          ? `(${tpl.params.map((p) => `${p.name} = ${JSON.stringify(p.defaultValue)}`).join(", ")})`
          : "()";
      return `- ${tpl.name}${paramsList}`;
    });
    sections.push(`AVAILABLE CUSTOM NODE TEMPLATES:\n${tplLines.join("\n")}`);
  }

  sections.push(`CURRENT BROKEN SIFT DSL:\n${params.currentDsl.trim()}`);

  if (params.diagnostics.length > 0) {
    const errorLines = params.diagnostics
      .map((d) => `- Line ${d.line}, Col ${d.column}: ${d.message}`)
      .join("\n");
    sections.push(`DSL SYNTAX / GRAPH COMPILER ERRORS:\n${errorLines}`);
  }

  if (params.runtimeIssues.length > 0) {
    const issueBlocks = params.runtimeIssues
      .map(formatRuntimeIssueBlock)
      .join("\n\n");
    sections.push(`SQL / DUCKDB RUNTIME EXECUTION ERRORS:\n${issueBlocks}`);
  }

  sections.push(
    "Debug and fix all errors above while preserving the pipeline's original intent and structure as much as possible. Output ONLY the COMPLETE fixed Sift DSL with no markdown fences and no explanation.",
  );

  return sections.join("\n\n");
}

export function extractDslFromModelOutput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }

  // If the response contains a fenced code block, extract its contents
  const fenceMatch = /```(?:[a-zA-Z0-9_-]+)?[ \t]*\r?\n([\s\S]*?)```/.exec(
    trimmed,
  );
  if (fenceMatch && fenceMatch[1] !== undefined) {
    return fenceMatch[1].trim();
  }

  // Handle unclosed opening fence (e.g. truncated stream)
  if (trimmed.startsWith("```")) {
    const firstNewline = trimmed.indexOf("\n");
    if (firstNewline !== -1) {
      return trimmed.slice(firstNewline + 1).replace(/```\s*$/, "").trim();
    }
  }

  return trimmed;
}
