import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GraphEdge, GraphNode, JoinType } from "../types";
import { TestDuck } from "./duck";

describe("PR D: join and union nodes", () => {
  let duck: TestDuck;
  let customersCsv: string;
  let ordersCsv: string;
  let extraCustomersCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    customersCsv = duck.writeCsv(
      "customers.csv",
      ["id,name", "1,Alice", "2,Bob", "3,Charlie"].join("\n"),
    );
    ordersCsv = duck.writeCsv(
      "orders.csv",
      ["id,customer_id,name,total", "10,1,OrderA,50", "11,2,OrderB,80", "12,99,Orphan,10"].join(
        "\n",
      ),
    );
    extraCustomersCsv = duck.writeCsv(
      "extra.csv",
      ["id,name,country", "2,Bob,DE", "4,Diana,FR"].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("throws when join has no keys", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      { id: "o", data: { kind: "source", label: "o", fileName: ordersCsv } },
      {
        id: "j",
        data: {
          kind: "join",
          label: "MyJoin",
          joinType: "INNER",
          keys: [],
          rightSuffix: "_right",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "o", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    await expect(duck.runPipeline(nodes, edges, "j")).rejects.toThrow(
      /ключей/i,
    );
  });

  it("handles column collisions with rightSuffix on INNER JOIN", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      { id: "o", data: { kind: "source", label: "o", fileName: ordersCsv } },
      {
        id: "j",
        data: {
          kind: "join",
          label: "Join",
          joinType: "INNER",
          keys: [{ id: "k1", left: "id", right: "customer_id" }],
          rightSuffix: "_ord",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "o", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline<Record<string, unknown>>(nodes, edges, "j");
    expect(rows).toHaveLength(2);
    expect(rows[0].name).toBe("Alice");
    expect(rows[0].name_ord).toBe("OrderA");
    expect(Number(rows[0].id)).toBe(1);
    expect(Number(rows[0].id_ord)).toBe(10);
  });

  it.each<[JoinType, number]>([
    ["INNER", 2],
    ["LEFT", 3],
    ["RIGHT", 3],
    ["FULL", 4],
    ["SEMI", 2],
    ["ANTI", 1],
  ])("supports %s join", async (joinType, expectedCount) => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      { id: "o", data: { kind: "source", label: "o", fileName: ordersCsv } },
      {
        id: "j",
        data: {
          kind: "join",
          label: "Join",
          joinType,
          keys: [{ id: "k1", left: "id", right: "customer_id" }],
          rightSuffix: "_right",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "o", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline(nodes, edges, "j");
    expect(rows).toHaveLength(expectedCount);
  });

  it("unions mismatched column sets using BY NAME", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      { id: "e", data: { kind: "source", label: "e", fileName: extraCustomersCsv } },
      {
        id: "u",
        data: { kind: "union", label: "Union", distinct: false },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "u", sourceHandle: "out", targetHandle: "left" },
      { source: "e", target: "u", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline<{ id: number; name: string; country: string | null }>(
      nodes,
      edges,
      "u",
    );
    expect(rows).toHaveLength(5);
    expect(rows.find((r) => Number(r.id) === 1)?.country).toBeNull();
    expect(rows.find((r) => Number(r.id) === 4)?.country).toBe("FR");
  });
});
