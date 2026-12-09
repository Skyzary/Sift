import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveExecutionOrder } from "../dag";
import { compilePipelineToSql } from "../sql-compiler";
import type { GraphEdge, GraphNode } from "../types";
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
        "4,  CHARLIE  ,40,Hamburg",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("detects cycles in DAG", () => {
    const nodes: GraphNode[] = [
      { id: "a", data: { kind: "filter", label: "A", combinator: "AND", conditions: [] } },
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
        data: { kind: "filter", label: "MyFilter", combinator: "AND", conditions: [] },
      },
    ];
    expect(() => compilePipelineToSql(nodes, [], "f1")).toThrow(
      'Нода "MyFilter": не подключён вход "in"',
    );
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
            { id: "2", column: "age", operator: ">=", value: "30", combinator: "AND" },
            { id: "3", column: "city", operator: "=", value: "Hamburg", combinator: "OR" },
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

  it("compiles and executes clean node (trim, lower, coalesce)", async () => {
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
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "src", target: "cln", sourceHandle: "out", targetHandle: "in" },
    ];

    const rows = await duck.runPipeline<{ id: number; name: string }>(
      nodes,
      edges,
      "cln",
    );
    expect(rows.map((r) => r.name)).toEqual([
      "alice",
      "bob",
      "anonymous",
      "charlie",
    ]);
  });
});
