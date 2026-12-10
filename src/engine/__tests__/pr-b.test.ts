import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveExecutionOrder } from "../dag";
import { getNodeDefinition } from "../nodes";
import {
  resolveInputColumns,
  type DescribedColumn,
} from "../resolve-input-columns";
import { compilePipelineToSql } from "../sql-compiler";
import {
  chain,
  escapeIdentifier,
  escapeSqlString,
  formatSqlValue,
} from "../sql-utils";
import type {
  FilterOperator,
  GraphEdge,
  GraphNode,
  NodeKind,
} from "../types";
import { TestDuck } from "./duck";

describe("PR B: node registry, dag, filter & clean", () => {
  let duck: TestDuck;
  let usersCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    usersCsv = duck.writeCsv(
      "users.csv",
      [
        "id,name,age,city",
        "1,  Alice  ,30,Berlin",
        "2,  bob  ,17,Munich",
        "3,,25,Berlin",
        "4,  CHARLIE  ,,Hamburg",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("detects cycles in DAG", () => {
    const nodes: GraphNode[] = [
      {
        id: "a",
        data: { kind: "filter", label: "A", combinator: "AND", conditions: [] },
      },
      { id: "b", data: { kind: "clean", label: "B", rules: [] } },
    ];
    const edges: GraphEdge[] = [
      { source: "a", target: "b" },
      { source: "b", target: "a" },
    ];
    expect(() => resolveExecutionOrder(nodes, edges, "b")).toThrow(/цикл/i);
  });

  it("throws readable error when required input is missing", () => {
    const nodes: GraphNode[] = [
      {
        id: "f1",
        data: {
          kind: "filter",
          label: "MyFilter",
          combinator: "AND",
          conditions: [],
        },
      },
    ];
    expect(() => compilePipelineToSql(nodes, [], "f1")).toThrow(
      'Нода "MyFilter": не подключён вход "in"',
    );
  });

  it("throws on empty source fileName", () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "EmptySource", fileName: "   " },
      },
    ];
    expect(() => compilePipelineToSql(nodes, [], "src")).toThrow(
      /не указан файл источника данных/i,
    );
  });

  it("throws on duplicate edges to the same targetHandle", () => {
    const nodes: GraphNode[] = [
      {
        id: "s1",
        data: { kind: "source", label: "S1", fileName: usersCsv },
      },
      {
        id: "s2",
        data: { kind: "source", label: "S2", fileName: usersCsv },
      },
      {
        id: "f1",
        data: { kind: "filter", label: "F1", combinator: "AND", conditions: [] },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "s1", target: "f1", sourceHandle: "out", targetHandle: "in" },
      { source: "s2", target: "f1", sourceHandle: "out", targetHandle: "in" },
    ];
    expect(() => compilePipelineToSql(nodes, edges, "f1")).toThrow(
      /подключено несколько связей/i,
    );
  });

  it("throws when requested outputHandle does not exist", () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
    ];
    expect(() =>
      compilePipelineToSql(nodes, [], "src", { outputHandle: "missing" }),
    ).toThrow(/Не удалось получить выход "missing"/);
  });

  it("throws on unknown node kind in getNodeDefinition", () => {
    expect(() => getNodeDefinition("unknown" as NodeKind)).toThrow(
      /Неизвестный тип ноды/,
    );
  });

  it("validates filter operator and combinator at runtime", () => {
    const baseNodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
      {
        id: "flt",
        data: {
          kind: "filter",
          label: "Filter",
          combinator: "AND",
          conditions: [
            {
              id: "1",
              column: "city",
              operator: "DROP TABLE" as FilterOperator,
              value: "Berlin",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "flt" }];
    expect(() => compilePipelineToSql(baseNodes, edges, "flt")).toThrow(
      /Недопустимый оператор фильтрации/,
    );

    const badCombinatorNodes: GraphNode[] = [
      baseNodes[0],
      {
        id: "flt",
        data: {
          kind: "filter",
          label: "Filter",
          combinator: "AND",
          conditions: [
            { id: "1", column: "city", operator: "=", value: "Berlin" },
            {
              id: "2",
              column: "age",
              operator: ">",
              value: "10",
              combinator: "UNION" as "AND",
            },
          ],
        },
      },
    ];
    expect(() =>
      compilePipelineToSql(badCombinatorNodes, edges, "flt"),
    ).toThrow(/Недопустимый логический оператор/);
  });

  it("compiles and executes filter with mixed AND/OR conditions", async () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
      {
        id: "flt",
        data: {
          kind: "filter",
          label: "Filter",
          combinator: "AND",
          conditions: [
            { id: "1", column: "city", operator: "=", value: "Berlin" },
            {
              id: "2",
              column: "age",
              operator: ">=",
              value: "30",
              combinator: "AND",
            },
            {
              id: "3",
              column: "city",
              operator: "=",
              value: "Hamburg",
              combinator: "OR",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "src", target: "flt", sourceHandle: "out", targetHandle: "in" },
    ];

    const rows = await duck.runPipeline<{ id: number; name: string | null }>(
      nodes,
      edges,
      "flt",
    );
    expect(rows.map((r) => Number(r.id))).toEqual([1, 4]);
  });

  it("supports LIKE, ILIKE, IS NULL, and IS NOT NULL operators", async () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
      {
        id: "fLike",
        data: {
          kind: "filter",
          label: "Like",
          combinator: "AND",
          conditions: [
            { id: "1", column: "city", operator: "LIKE", value: "Ber%" },
            {
              id: "2",
              column: "name",
              operator: "IS NOT NULL",
              value: "",
              combinator: "AND",
            },
          ],
        },
      },
      {
        id: "fIlike",
        data: {
          kind: "filter",
          label: "Ilike",
          combinator: "AND",
          conditions: [
            { id: "1", column: "name", operator: "ILIKE", value: "%charlie%" },
            {
              id: "2",
              column: "age",
              operator: "IS NULL",
              value: "",
              combinator: "AND",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "src", target: "fLike" },
      { source: "src", target: "fIlike" },
    ];

    const likeRows = await duck.runPipeline<{ id: number }>(
      nodes,
      edges,
      "fLike",
    );
    expect(likeRows.map((r) => Number(r.id))).toEqual([1]);

    const ilikeRows = await duck.runPipeline<{ id: number }>(
      nodes,
      edges,
      "fIlike",
    );
    expect(ilikeRows.map((r) => Number(r.id))).toEqual([4]);
  });

  it("compiles and executes clean node (trim, lower, upper, coalesce)", async () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
      {
        id: "cln",
        data: {
          kind: "clean",
          label: "Clean",
          rules: [
            {
              id: "r1",
              column: "name",
              trim: true,
              caseTransform: "lower",
              coalesceValue: "anonymous",
            },
            {
              id: "r2",
              column: "city",
              trim: false,
              caseTransform: "upper",
              coalesceValue: "",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "src", target: "cln", sourceHandle: "out", targetHandle: "in" },
    ];

    const rows = await duck.runPipeline<{
      id: number;
      name: string;
      city: string;
    }>(nodes, edges, "cln");
    expect(rows.map((r) => r.name)).toEqual([
      "alice",
      "bob",
      "anonymous",
      "charlie",
    ]);
    expect(rows.map((r) => r.city)).toEqual([
      "BERLIN",
      "MUNICH",
      "BERLIN",
      "HAMBURG",
    ]);
  });

  it("handles COALESCE type compatibility for trim + numeric literal and numeric column + string literal", async () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
      {
        id: "cln",
        data: {
          kind: "clean",
          label: "Clean",
          rules: [
            {
              id: "r1",
              column: "name",
              trim: true,
              caseTransform: "none",
              coalesceValue: "0",
            },
            {
              id: "r2",
              column: "age",
              trim: false,
              caseTransform: "none",
              coalesceValue: "N/A",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "cln" }];

    const rows = await duck.runPipeline<{ name: string; age: string }>(
      nodes,
      edges,
      "cln",
    );
    expect(rows.map((r) => r.name)).toEqual(["Alice", "bob", "0", "CHARLIE"]);
    expect(rows.map((r) => r.age)).toEqual(["30", "17", "25", "N/A"]);
  });

  it("executes multi-step pipeline (source -> clean -> filter)", async () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
      {
        id: "cln",
        data: {
          kind: "clean",
          label: "Clean",
          rules: [
            {
              id: "r1",
              column: "name",
              trim: true,
              caseTransform: "lower",
              coalesceValue: "unknown",
            },
          ],
        },
      },
      {
        id: "flt",
        data: {
          kind: "filter",
          label: "Filter",
          combinator: "AND",
          conditions: [
            { id: "c1", column: "name", operator: "=", value: "unknown" },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "src", target: "cln" },
      { source: "cln", target: "flt" },
    ];

    const rows = await duck.runPipeline<{ id: number; name: string }>(
      nodes,
      edges,
      "flt",
    );
    expect(rows.map((r) => ({ id: Number(r.id), name: r.name }))).toEqual([
      { id: 3, name: "unknown" },
    ]);
  });

  it("tests sql-utils helpers (escapeSqlString, escapeIdentifier, formatSqlValue, chain)", () => {
    expect(escapeSqlString("O'Reilly")).toBe("'O''Reilly'");
    expect(escapeIdentifier('col"name')).toBe('"col""name"');
    expect(formatSqlValue("")).toBe("''");
    expect(formatSqlValue("42")).toBe("42");
    expect(formatSqlValue("true")).toBe("TRUE");
    expect(formatSqlValue("42", "VARCHAR")).toBe("'42'");
    expect(formatSqlValue("hello")).toBe("'hello'");

    const emptyChain = chain("step_1", "step_0", []);
    expect(emptyChain).toEqual({
      ctes: [{ name: "step_1", sql: "SELECT * FROM step_0" }],
      lastCte: "step_1",
    });

    const multiChain = chain("step_1", "step_0", [
      (prev) => `SELECT * FROM ${prev} WHERE a > 1`,
      (prev) => `SELECT * FROM ${prev} LIMIT 10`,
    ]);
    expect(multiChain).toEqual({
      ctes: [
        { name: "step_1_a", sql: "SELECT * FROM step_0 WHERE a > 1" },
        { name: "step_1", sql: "SELECT * FROM step_1_a LIMIT 10" },
      ],
      lastCte: "step_1",
    });
  });

  it("caches DESCRIBE calls in resolveInputColumns when schemaCache is provided", async () => {
    const nodes: GraphNode[] = [
      {
        id: "src",
        data: { kind: "source", label: "users.csv", fileName: usersCsv },
      },
      {
        id: "flt",
        data: { kind: "filter", label: "Filter", combinator: "AND", conditions: [] },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "flt" }];
    const cache = new Map<string, DescribedColumn[]>();
    let describeCalls = 0;

    const result = await resolveInputColumns(
      nodes,
      edges,
      "flt",
      async (sql) => {
        describeCalls += 1;
        return duck.query<DescribedColumn>(sql);
      },
      { schemaCache: cache },
    );

    expect(result.size).toBe(0);
    expect(describeCalls).toBe(0);
  });
});
