import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GraphEdge, GraphNode } from "../types";
import { TestDuck } from "./duck";

describe("PR F: advanced SQL nodes", () => {
  let duck: TestDuck;
  let salesCsv: string;
  let wideCsv: string;
  let jsonCsv: string;
  let tsCsv: string;
  let leftFuzzyCsv: string;
  let rightFuzzyCsv: string;
  let geoCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    salesCsv = duck.writeCsv(
      "sales.csv",
      [
        "dept,day,amount",
        "A,1,10",
        "A,2,20",
        "A,3,30",
        "B,1,5",
        "B,2,15",
      ].join("\n"),
    );
    wideCsv = duck.writeCsv(
      "wide.csv",
      ["id,q1,q2", "1,10,20", "2,30,40"].join("\n"),
    );
    jsonCsv = duck.writeCsv(
      "json_rows.csv",
      [
        'id,payload',
        '1,"{""user"":{""name"":""Alice""}}"',
        '2,"{""user"":{""name"":""Bob""}}"',
      ].join("\n"),
    );
    tsCsv = duck.writeCsv(
      "ts.csv",
      [
        "ts,sensor,val",
        "2026-01-01 10:05:00,s1,10",
        "2026-01-01 10:25:00,s1,20",
        "2026-01-01 11:10:00,s1,",
      ].join("\n"),
    );
    leftFuzzyCsv = duck.writeCsv(
      "f_left.csv",
      ["id,name", "1,Jonathon Smith", "2,Alice Cooper"].join("\n"),
    );
    rightFuzzyCsv = duck.writeCsv(
      "f_right.csv",
      ["id,name,score_note", "10,Jonathan Smith,exact", "11,Jonthan Smyth,close"].join(
        "\n",
      ),
    );
    geoCsv = duck.writeCsv(
      "geo.csv",
      [
        "city,lat,lon",
        "Berlin,52.52,13.405",
        "Potsdam,52.3906,13.0645",
        "Munich,48.1351,11.582",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("window: ROW_NUMBER, LAG, CUMULATIVE_SUM, MOVING_AVG", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "sales", fileName: salesCsv } },
      {
        id: "win",
        data: {
          kind: "window",
          label: "Window",
          partitionBy: ["dept"],
          orderBy: [{ id: "o1", column: "day", dir: "ASC" }],
          functions: [
            { id: "f1", fn: "ROW_NUMBER", column: "", offset: 1, alias: "rn" },
            { id: "f2", fn: "CUMULATIVE_SUM", column: "amount", offset: 1, alias: "cum" },
            { id: "f3", fn: "MOVING_AVG", column: "amount", offset: 2, alias: "ma2" },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "win" }];
    const rows = await duck.runPipeline<{
      dept: string;
      day: number;
      rn: number;
      cum: number;
      ma2: number;
    }>(nodes, edges, "win");

    const a3 = rows.find((r) => r.dept === "A" && Number(r.day) === 3);
    expect(Number(a3?.rn)).toBe(3);
    expect(Number(a3?.cum)).toBe(60);
    expect(Number(a3?.ma2)).toBe(25);
  });

  it("pivot: pivots rows into columns", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "sales", fileName: salesCsv } },
      {
        id: "piv",
        data: {
          kind: "pivot",
          label: "Pivot",
          onColumn: "dept",
          valueColumn: "amount",
          aggregate: "SUM",
          groupBy: ["day"],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "piv" }];
    const rows = await duck.runPipeline<{ day: number; A: number; B: number }>(
      nodes,
      edges,
      "piv",
    );
    const day1 = rows.find((r) => Number(r.day) === 1);
    expect(Number(day1?.A)).toBe(10);
    expect(Number(day1?.B)).toBe(5);
  });

  it("unpivot: melts columns into name/value", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "wide", fileName: wideCsv } },
      {
        id: "unpiv",
        data: {
          kind: "unpivot",
          label: "Unpivot",
          columns: ["q1", "q2"],
          nameColumn: "quarter",
          valueColumn: "val",
          castToVarchar: true,
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "unpiv" }];
    const rows = await duck.runPipeline<{ id: number; quarter: string; val: string }>(
      nodes,
      edges,
      "unpiv",
    );
    expect(rows).toHaveLength(4);
    expect(rows[0].quarter).toBe("q1");
    expect(rows[0].val).toBe("10");
  });

  it("json: extracts nested JSON path", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "json", fileName: jsonCsv } },
      {
        id: "jsn",
        data: {
          kind: "json",
          label: "JSON",
          operations: [
            {
              id: "1",
              op: "json_extract",
              column: "payload",
              path: "$.user.name",
              alias: "user_name",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [{ source: "src", target: "jsn" }];
    const rows = await duck.runPipeline<{ user_name: string }>(
      nodes,
      edges,
      "jsn",
    );
    expect(rows.map((r) => r.user_name)).toEqual(["Alice", "Bob"]);
  });

  it("timeseries: resample & fill_forward", async () => {
    const nodesResample: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "ts", fileName: tsCsv } },
      {
        id: "ts",
        data: {
          kind: "timeseries",
          label: "TS",
          operation: "resample",
          timeColumn: "ts",
          valueColumns: ["val"],
          partitionBy: ["sensor"],
          interval: "1 hour",
          aggregate: "AVG",
          windowSize: 2,
        },
      },
    ];
    const resRows = await duck.runPipeline<{ val: number | null }>(
      nodesResample,
      [{ source: "src", target: "ts" }],
      "ts",
    );
    expect(resRows).toHaveLength(2);
    expect(Number(resRows[0].val)).toBe(15);

    const nodesFill: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "ts", fileName: tsCsv } },
      {
        id: "ts",
        data: {
          kind: "timeseries",
          label: "TS",
          operation: "fill_forward",
          timeColumn: "ts",
          valueColumns: ["val"],
          partitionBy: ["sensor"],
          interval: "1 hour",
          aggregate: "AVG",
          windowSize: 2,
        },
      },
    ];
    const fillRows = await duck.runPipeline<{ val: number }>(
      nodesFill,
      [{ source: "src", target: "ts" }],
      "ts",
    );
    expect(fillRows.map((r) => Number(r.val))).toEqual([10, 20, 20]);
  });

  it("fuzzy: matches similar names with keepBestOnly and collision suffix", async () => {
    const nodes: GraphNode[] = [
      { id: "l", data: { kind: "source", label: "l", fileName: leftFuzzyCsv } },
      { id: "r", data: { kind: "source", label: "r", fileName: rightFuzzyCsv } },
      {
        id: "fz",
        data: {
          kind: "fuzzy",
          label: "Fuzzy",
          leftColumn: "name",
          rightColumn: "name",
          algorithm: "jaro_winkler",
          threshold: 0.85,
          keepBestOnly: true,
          rightSuffix: "_r",
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "l", target: "fz", sourceHandle: "out", targetHandle: "left" },
      { source: "r", target: "fz", sourceHandle: "out", targetHandle: "right" },
    ];
    const rows = await duck.runPipeline<{
      name: string;
      name_r: string;
      match_score: number;
    }>(nodes, edges, "fz");
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("Jonathon Smith");
    expect(rows[0].name_r).toBe("Jonathan Smith");
    expect(rows[0].match_score).toBeGreaterThan(0.9);
  });

  it("geo: radius_filter keeps cities within 50km of Berlin", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "geo", fileName: geoCsv } },
      {
        id: "g",
        data: {
          kind: "geo",
          label: "Geo",
          operation: "radius_filter",
          latColumn: "lat",
          lonColumn: "lon",
          refLat: 52.52,
          refLon: 13.405,
          radiusKm: 50,
          minLat: -90,
          maxLat: 90,
          minLon: -180,
          maxLon: 180,
          alias: "dist_km",
        },
      },
    ];
    const rows = await duck.runPipeline<{ city: string; dist_km: number }>(
      nodes,
      [{ source: "src", target: "g" }],
      "g",
    );
    expect(rows.map((r) => r.city)).toEqual(["Berlin", "Potsdam"]);
  });

  it("customSql: runs arbitrary SQL over {{input}} and rejects missing placeholder", async () => {
    const nodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "geo", fileName: geoCsv } },
      {
        id: "sql",
        data: {
          kind: "customSql",
          label: "SQL",
          sql: "SELECT city FROM {{input}} WHERE lat > 52.4;",
        },
      },
    ];
    const rows = await duck.runPipeline<{ city: string }>(
      nodes,
      [{ source: "src", target: "sql" }],
      "sql",
    );
    expect(rows.map((r) => r.city)).toEqual(["Berlin"]);

    const badNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "geo", fileName: geoCsv } },
      {
        id: "sql",
        data: { kind: "customSql", label: "SQL", sql: "SELECT 1" },
      },
    ];
    await expect(
      duck.runPipeline(badNodes, [{ source: "src", target: "sql" }], "sql"),
    ).rejects.toThrow(/\{\{input\}\}/);
  });
});
