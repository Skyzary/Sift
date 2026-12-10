import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { joinNodeDef } from "../nodes/join";
import type { GraphEdge, GraphNode, JoinType } from "../types";
import { TestDuck } from "./duck";

describe("PR D: join and union nodes", () => {
  let duck: TestDuck;
  let customersCsv: string;
  let ordersCsv: string;
  let extraCustomersCsv: string;
  let dupCustomersCsv: string;
  let upperCustomersCsv: string;
  let rightWithSuffixCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    customersCsv = duck.writeCsv(
      "customers.csv",
      ["id,name", "1,Alice", "2,Bob", "3,Charlie"].join("\n"),
    );
    ordersCsv = duck.writeCsv(
      "orders.csv",
      [
        "id,customer_id,name,total",
        "10,1,OrderA,50",
        "11,2,OrderB,80",
        "12,99,Orphan,10",
      ].join("\n"),
    );
    extraCustomersCsv = duck.writeCsv(
      "extra.csv",
      ["id,name,country", "2,Bob,DE", "4,Diana,FR"].join("\n"),
    );
    dupCustomersCsv = duck.writeCsv(
      "dup_customers.csv",
      ["id,name", "1,Alice", "2,Bob", "4,Diana"].join("\n"),
    );
    upperCustomersCsv = duck.writeCsv(
      "upper_customers.csv",
      ["ID,Name", "1,Alice", "2,Bob"].join("\n"),
    );
    rightWithSuffixCsv = duck.writeCsv(
      "right_with_suffix.csv",
      ["customer_id,name,name_right", "1,RNameA,ExistingRightA"].join("\n"),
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

  it("throws when join has an incomplete key pair", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      { id: "o", data: { kind: "source", label: "o", fileName: ordersCsv } },
      {
        id: "j",
        data: {
          kind: "join",
          label: "MyJoin",
          joinType: "INNER",
          keys: [
            { id: "k1", left: "id", right: "customer_id" },
            { id: "k2", left: "name", right: "" },
          ],
          rightSuffix: "_right",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "o", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    await expect(duck.runPipeline(nodes, edges, "j")).rejects.toThrow(
      /обе колонки/i,
    );
  });

  it("throws on invalid runtime joinType", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      { id: "o", data: { kind: "source", label: "o", fileName: ordersCsv } },
      {
        id: "j",
        data: {
          kind: "join",
          label: "BadJoin",
          joinType: "INNER; DROP TABLE x; --" as JoinType,
          keys: [{ id: "k1", left: "id", right: "customer_id" }],
          rightSuffix: "_right",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "o", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    await expect(duck.runPipeline(nodes, edges, "j")).rejects.toThrow(
      /неподдерживаемый тип соединения/i,
    );
  });

  it("handles column collisions with rightSuffix and whitespace fallback on INNER JOIN", async () => {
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
          rightSuffix: "   ",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "o", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline<Record<string, unknown>>(
      nodes,
      edges,
      "j",
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].name).toBe("Alice");
    expect(rows[0].name_right).toBe("OrderA");
    expect(Number(rows[0].id)).toBe(1);
    expect(Number(rows[0].id_right)).toBe(10);
  });

  it("resolves secondary and case-insensitive column collisions without DuckDB _1 fallback", async () => {
    // 1. Chained joins with default "_right" suffix
    const chainedNodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      {
        id: "o1",
        data: { kind: "source", label: "o1", fileName: ordersCsv },
      },
      {
        id: "o2",
        data: { kind: "source", label: "o2", fileName: ordersCsv },
      },
      {
        id: "j1",
        data: {
          kind: "join",
          label: "Join1",
          joinType: "INNER",
          keys: [{ id: "k1", left: "id", right: "customer_id" }],
          rightSuffix: "_right",
        },
      },
      {
        id: "j2",
        data: {
          kind: "join",
          label: "Join2",
          joinType: "INNER",
          keys: [{ id: "k2", left: "id", right: "customer_id" }],
          rightSuffix: "_right",
        },
      },
    ];
    const chainedEdges: GraphEdge[] = [
      { source: "c", target: "j1", sourceHandle: "out", targetHandle: "left" },
      { source: "o1", target: "j1", sourceHandle: "out", targetHandle: "right" },
      { source: "j1", target: "j2", sourceHandle: "out", targetHandle: "left" },
      { source: "o2", target: "j2", sourceHandle: "out", targetHandle: "right" },
    ];
    const chainedRows = await duck.runPipeline<Record<string, unknown>>(
      chainedNodes,
      chainedEdges,
      "j2",
    );
    expect(chainedRows).toHaveLength(2);
    expect(Object.keys(chainedRows[0])).toContain("id_right");
    expect(Object.keys(chainedRows[0])).toContain("id_right_2");
    expect(Object.keys(chainedRows[0])).toContain("name_right");
    expect(Object.keys(chainedRows[0])).toContain("name_right_2");

    // 2. Right input already has name_right alongside colliding name
    const rightCollisionNodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      {
        id: "r",
        data: { kind: "source", label: "r", fileName: rightWithSuffixCsv },
      },
      {
        id: "j",
        data: {
          kind: "join",
          label: "Join",
          joinType: "INNER",
          keys: [{ id: "k1", left: "id", right: "customer_id" }],
          rightSuffix: "_right",
        },
      },
    ];
    const rightCollisionEdges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "r", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    const rightCollisionRows = await duck.runPipeline<Record<string, unknown>>(
      rightCollisionNodes,
      rightCollisionEdges,
      "j",
    );
    expect(rightCollisionRows).toHaveLength(1);
    expect(rightCollisionRows[0].name).toBe("Alice");
    expect(rightCollisionRows[0].name_right).toBe("ExistingRightA");
    expect(rightCollisionRows[0].name_right_2).toBe("RNameA");

    // 3. Case-insensitive collision ("ID"/"Name" vs "id"/"name")
    const caseNodes: GraphNode[] = [
      {
        id: "u",
        data: { kind: "source", label: "u", fileName: upperCustomersCsv },
      },
      { id: "o", data: { kind: "source", label: "o", fileName: ordersCsv } },
      {
        id: "j",
        data: {
          kind: "join",
          label: "Join",
          joinType: "INNER",
          keys: [{ id: "k1", left: "ID", right: "customer_id" }],
          rightSuffix: "_right",
        },
      },
    ];
    const caseEdges: GraphEdge[] = [
      { source: "u", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "o", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    const caseRows = await duck.runPipeline<Record<string, unknown>>(
      caseNodes,
      caseEdges,
      "j",
    );
    expect(caseRows).toHaveLength(2);
    expect(Object.keys(caseRows[0])).toContain("ID");
    expect(Object.keys(caseRows[0])).toContain("id_right");
    expect(Object.keys(caseRows[0])).toContain("Name");
    expect(Object.keys(caseRows[0])).toContain("name_right");
  });

  it("supports composite join keys (AND condition)", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      {
        id: "e",
        data: { kind: "source", label: "e", fileName: extraCustomersCsv },
      },
      {
        id: "j",
        data: {
          kind: "join",
          label: "CompositeJoin",
          joinType: "INNER",
          keys: [
            { id: "k1", left: "id", right: "id" },
            { id: "k2", left: "name", right: "name" },
          ],
          rightSuffix: "_right",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "j", sourceHandle: "out", targetHandle: "left" },
      { source: "e", target: "j", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline<Record<string, unknown>>(
      nodes,
      edges,
      "j",
    );
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].id)).toBe(2);
    expect(rows[0].name).toBe("Bob");
    expect(rows[0].country).toBe("DE");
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
    const rows = await duck.runPipeline<Record<string, unknown>>(
      nodes,
      edges,
      "j",
    );
    expect(rows).toHaveLength(expectedCount);

    if (joinType === "SEMI" || joinType === "ANTI") {
      expect(Object.keys(rows[0])).toEqual(["id", "name"]);
    }
    if (joinType === "RIGHT" || joinType === "FULL") {
      const orphan = rows.find((r) => r.name_right === "Orphan");
      expect(orphan).toBeDefined();
      expect(orphan?.id).toBeNull();
      expect(orphan?.name).toBeNull();
    }
    if (joinType === "FULL") {
      const charlie = rows.find((r) => r.name === "Charlie");
      expect(charlie).toBeDefined();
      expect(charlie?.total).toBeNull();
    }
  });

  it("formats join summary with valid key count and Russian pluralization", () => {
    expect(
      joinNodeDef.summary({
        kind: "join",
        label: "J",
        joinType: "INNER",
        keys: [{ id: "k1", left: "id", right: "id" }],
        rightSuffix: "_right",
      }),
    ).toBe("INNER (1 ключ)");

    expect(
      joinNodeDef.summary({
        kind: "join",
        label: "J",
        joinType: "LEFT",
        keys: [
          { id: "k1", left: "id", right: "id" },
          { id: "k2", left: "name", right: "name" },
          { id: "k3", left: "only_left", right: "" },
        ],
        rightSuffix: "_right",
      }),
    ).toBe("LEFT (2 ключа)");
  });

  it("unions mismatched column sets using UNION ALL BY NAME", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      {
        id: "e",
        data: { kind: "source", label: "e", fileName: extraCustomersCsv },
      },
      {
        id: "u",
        data: { kind: "union", label: "Union", distinct: false },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "u", sourceHandle: "out", targetHandle: "left" },
      { source: "e", target: "u", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline<{
      id: number;
      name: string;
      country: string | null;
    }>(nodes, edges, "u");
    expect(rows).toHaveLength(5);
    expect(rows.find((r) => Number(r.id) === 1)?.country).toBeNull();
    expect(rows.find((r) => Number(r.id) === 4)?.country).toBe("FR");
  });

  it("deduplicates identical rows when union distinct is true (UNION BY NAME)", async () => {
    const nodes: GraphNode[] = [
      { id: "c", data: { kind: "source", label: "c", fileName: customersCsv } },
      {
        id: "d",
        data: { kind: "source", label: "d", fileName: dupCustomersCsv },
      },
      {
        id: "u",
        data: { kind: "union", label: "UnionDistinct", distinct: true },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "c", target: "u", sourceHandle: "out", targetHandle: "left" },
      { source: "d", target: "u", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline<{ id: number; name: string }>(
      nodes,
      edges,
      "u",
    );
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.name).sort()).toEqual([
      "Alice",
      "Bob",
      "Charlie",
      "Diana",
    ]);
  });
});
