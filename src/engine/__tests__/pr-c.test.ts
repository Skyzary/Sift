import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GraphEdge, GraphNode } from "../types";
import { TestDuck } from "./duck";

describe("PR C: basic transform nodes", () => {
  let duck: TestDuck;
  let ordersCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    ordersCsv = duck.writeCsv(
      "orders.csv",
      [
        "id,customer,amount,raw_num,note",
        "1,  alice   smith  ,100,42,ok",
        "2,  alice   smith  ,150,bad,vip",
        "3,BOB JONES,200,10,ok",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("select: keep mode with rename", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "sel",
        data: {
          kind: "select",
          label: "Select",
          mode: "keep",
          columns: ["id", "amount"],
          renames: [{ id: "1", from: "amount", to: "total" }],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "sel" }];
    const rows = await duck.runPipeline(nodes, edges, "sel");
    expect(Object.keys(rows[0])).toEqual(["id", "total"]);
    expect(Number(rows[0].total)).toBe(100);
  });

  it("select: drop mode with rename", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "sel",
        data: {
          kind: "select",
          label: "Select",
          mode: "drop",
          columns: ["note"],
          renames: [{ id: "1", from: "amount", to: "price" }],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "sel" }];
    const rows = await duck.runPipeline(nodes, edges, "sel");
    expect(Object.keys(rows[0])).toContain("price");
    expect(Object.keys(rows[0])).not.toContain("note");
    expect(Object.keys(rows[0])).not.toContain("amount");
  });

  it("cast: TRY_CAST converts invalid values to null", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "cst",
        data: {
          kind: "cast",
          label: "Cast",
          casts: [{ id: "1", column: "raw_num", type: "BIGINT", tryCast: true }],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "cst" }];
    const rows = await duck.runPipeline<{ raw_num: number | null }>(
      nodes,
      edges,
      "cst",
    );
    expect(rows.map((r) => (r.raw_num === null ? null : Number(r.raw_num)))).toEqual([
      42,
      null,
      10,
    ]);
  });

  it("formula: computes derived SQL column", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "frm",
        data: {
          kind: "formula",
          label: "Formula",
          fields: [{ id: "1", name: "doubled", expression: '"amount" * 2' }],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "frm" }];
    const rows = await duck.runPipeline<{ doubled: number }>(nodes, edges, "frm");
    expect(rows.map((r) => Number(r.doubled))).toEqual([200, 300, 400]);
  });

  it("clean: supports collapse_spaces and title case", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "cln",
        data: {
          kind: "clean",
          label: "Clean",
          rules: [
            {
              id: "1",
              column: "customer",
              trim: true,
              collapse_spaces: true,
              caseTransform: "title",
              coalesceValue: "",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "cln" }];
    const rows = await duck.runPipeline<{ customer: string }>(
      nodes,
      edges,
      "cln",
    );
    expect(rows[0].customer).toBe("Alice smith");
    expect(rows[2].customer).toBe("Bob jones");
  });

  it("deduplicate: keeps latest row per key with orderBy DESC", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "dedup",
        data: {
          kind: "deduplicate",
          label: "Deduplicate",
          keys: ["customer"],
          orderBy: "amount",
          orderDir: "DESC",
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "dedup" }];
    const rows = await duck.runPipeline<{ id: number; amount: number }>(
      nodes,
      edges,
      "dedup",
    );
    expect(rows.length).toBe(2);
    const amounts = rows.map((r) => Number(r.amount)).sort((a, b) => a - b);
    expect(amounts).toEqual([150, 200]);
  });

  it("aggregate: groups and computes SUM, COUNT, COUNT_DISTINCT", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "agg",
        data: {
          kind: "aggregate",
          label: "Aggregate",
          groupBy: ["note"],
          aggregations: [
            { id: "1", column: "amount", fn: "SUM", alias: "total_amount" },
            { id: "2", column: "", fn: "COUNT", alias: "" },
            { id: "3", column: "customer", fn: "COUNT_DISTINCT", alias: "" },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "agg" }];
    const rows = await duck.runPipeline<{
      note: string;
      total_amount: number;
      count_all: number;
      count_distinct_customer: number;
    }>(nodes, edges, "agg");

    const okRow = rows.find((r) => r.note === "ok");
    expect(Number(okRow?.total_amount)).toBe(300);
    expect(Number(okRow?.count_all)).toBe(2);
    expect(Number(okRow?.count_distinct_customer)).toBe(2);
  });
});
