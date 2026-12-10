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

  it("clean: supports collapseSpaces and title case", async () => {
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
              collapseSpaces: true,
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
    expect(rows[0].customer).toBe("Alice Smith");
    expect(rows[2].customer).toBe("Bob Jones");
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

  it("select: keep mode with empty columns still applies renames (last wins)", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "sel",
        data: {
          kind: "select",
          label: "Select",
          mode: "keep",
          columns: [],
          renames: [
            { id: "1", from: "amount", to: "first_name" },
            { id: "2", from: "amount", to: " total_amt " },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "sel" }];
    const rows = await duck.runPipeline(nodes, edges, "sel");
    expect(Object.keys(rows[0])).toContain("total_amt");
    expect(Object.keys(rows[0])).not.toContain("amount");
    expect(Object.keys(rows[0])).toContain("id");
    expect(Number(rows[0].total_amt)).toBe(100);
  });

  it("cast: deduplicates rules per column (last wins) and supports strict CAST", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "cst",
        data: {
          kind: "cast",
          label: "Cast",
          casts: [
            { id: "1", column: "amount", type: "VARCHAR", tryCast: false },
            { id: "2", column: "amount", type: "DOUBLE", tryCast: false },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "cst" }];
    const rows = await duck.runPipeline<{ amount: number }>(nodes, edges, "cst");
    expect(rows.map((r) => Number(r.amount))).toEqual([100, 150, 200]);
  });

  it("formula: supports trailing SQL comment, overwrites existing column, and rejects semicolons", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "frm",
        data: {
          kind: "formula",
          label: "Formula",
          fields: [
            { id: "1", name: "amount", expression: '"amount" + 1 -- bump' },
            { id: "2", name: "extra", expression: '"id" * 10 -- comment' },
          ],
        },
      },
      {
        id: "sel",
        data: {
          kind: "select",
          label: "Select",
          mode: "keep",
          columns: ["amount", "extra"],
          renames: [],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "src", target: "frm" },
      { source: "frm", target: "sel" },
    ];
    const rows = await duck.runPipeline<{ amount: number; extra: number }>(
      nodes,
      edges,
      "sel",
    );
    expect(rows.map((r) => Number(r.amount))).toEqual([101, 151, 201]);
    expect(rows.map((r) => Number(r.extra))).toEqual([10, 20, 30]);

    const badNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "frm",
        data: {
          kind: "formula",
          label: "Formula",
          fields: [{ id: "1", name: "x", expression: "1; DROP TABLE orders" }],
        },
      },
    ];
    await expect(
      duck.runPipeline(badNodes, [{ source: "src", target: "frm" }], "frm"),
    ).rejects.toThrow();
  });

  it("clean: collapses tabs/newlines before trim and handles title case on NULL/empty", async () => {
    const wsCsv = duck.writeCsv(
      "ws.csv",
      'id,text\n1,"\t\n  hello\t\tworld \n "\n2,"   "\n3,\n',
    );
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "ws", fileName: wsCsv } },
      {
        id: "cln",
        data: {
          kind: "clean",
          label: "Clean",
          rules: [
            {
              id: "1",
              column: "text",
              trim: true,
              collapseSpaces: true,
              caseTransform: "title",
              coalesceValue: "",
            },
          ],
        },
      },
    ];
    const rows = await duck.runPipeline<{ text: string | null }>(
      nodes,
      [{ source: "src", target: "cln" }],
      "cln",
    );
    expect(rows.map((r) => r.text)).toEqual(["Hello World", "", null]);
  });

  it("deduplicate: supports keys=[], no orderBy, ASC, and orderBy matching key", async () => {
    const dupCsv = duck.writeCsv(
      "dups.csv",
      ["k,v", "a,1", "a,1", "a,2", "b,3"].join("\n"),
    );

    const distinctAll = await duck.runPipeline(
      [
        { id: "src", data: { kind: "source", label: "dups", fileName: dupCsv } },
        {
          id: "d",
          data: {
            kind: "deduplicate",
            label: "D",
            keys: [],
            orderBy: "",
            orderDir: "ASC",
          },
        },
      ],
      [{ source: "src", target: "d" }],
      "d",
    );
    expect(distinctAll.length).toBe(3);

    const ascRows = await duck.runPipeline<{ k: string; v: number }>(
      [
        { id: "src", data: { kind: "source", label: "dups", fileName: dupCsv } },
        {
          id: "d",
          data: {
            kind: "deduplicate",
            label: "D",
            keys: ["k"],
            orderBy: "v",
            orderDir: "ASC",
          },
        },
      ],
      [{ source: "src", target: "d" }],
      "d",
    );
    expect(Number(ascRows.find((r) => r.k === "a")?.v)).toBe(1);

    const noOrderRows = await duck.runPipeline<{ k: string }>(
      [
        { id: "src", data: { kind: "source", label: "dups", fileName: dupCsv } },
        {
          id: "d",
          data: {
            kind: "deduplicate",
            label: "D",
            keys: ["k"],
            orderBy: "",
            orderDir: "ASC",
          },
        },
      ],
      [{ source: "src", target: "d" }],
      "d",
    );
    expect(noOrderRows.length).toBe(2);
  });

  it("aggregate: works without groupBy, supports AVG/MIN/MAX/LIST, and handles Cyrillic columns without alias collisions", async () => {
    const cyrCsv = duck.writeCsv(
      "cyr.csv",
      ["Клиент,Сумма", "Анна,10", "Анна,20", "Борис,30"].join("\n"),
    );
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "cyr", fileName: cyrCsv } },
      {
        id: "agg",
        data: {
          kind: "aggregate",
          label: "Agg",
          groupBy: [],
          aggregations: [
            { id: "1", column: "Сумма", fn: "AVG", alias: "" },
            { id: "2", column: "Сумма", fn: "MIN", alias: "" },
            { id: "3", column: "Сумма", fn: "MAX", alias: "" },
            { id: "4", column: "Клиент", fn: "LIST", alias: "" },
            { id: "5", column: "Сумма", fn: "AVG", alias: "" },
          ],
        },
      },
    ];
    const rows = await duck.runPipeline<Record<string, unknown>>(
      nodes,
      [{ source: "src", target: "agg" }],
      "agg",
    );
    expect(rows.length).toBe(1);
    expect(Number(rows[0].avg_сумма)).toBe(20);
    expect(Number(rows[0].min_сумма)).toBe(10);
    expect(Number(rows[0].max_сумма)).toBe(30);
    expect(Number(rows[0].avg_сумма_1)).toBe(20);
    expect(rows[0].list_клиент).toBeDefined();
  });
});
