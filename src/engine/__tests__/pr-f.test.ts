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

  it("customSql: supports trailing -- comment, WITH CTE, and blocks breakout", async () => {
    const commentNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "geo", fileName: geoCsv } },
      {
        id: "sql",
        data: {
          kind: "customSql",
          label: "SQL",
          sql: "WITH cte AS (\n  SELECT city, lat FROM {{input}}\n)\nSELECT city FROM cte WHERE lat > 52.4 -- trailing comment",
        },
      },
    ];
    const rows = await duck.runPipeline<{ city: string }>(
      commentNodes,
      [{ source: "src", target: "sql" }],
      "sql",
    );
    expect(rows.map((r) => r.city)).toEqual(["Berlin"]);

    const breakoutNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "geo", fileName: geoCsv } },
      {
        id: "sql",
        data: {
          kind: "customSql",
          label: "SQL",
          sql: "SELECT * FROM {{input}})) SELECT 999 AS pwn; --",
        },
      },
    ];
    await expect(
      duck.runPipeline(breakoutNodes, [{ source: "src", target: "sql" }], "sql"),
    ).rejects.toThrow(/скобки|точк|SELECT/i);
  });

  it("json: unnest JSON arrays (preserving empty/NULL), invalid JSON, and struct_flatten", async () => {
    const arrCsv = duck.writeCsv(
      "json_arr.csv",
      [
        "id,tags,raw",
        '1,"[""a"",""b""]","{""k"":1}"',
        '2,"[]","not-json"',
        '3,,"null"',
      ].join("\n"),
    );

    const extractNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "arr", fileName: arrCsv } },
      {
        id: "jsn",
        data: {
          kind: "json",
          label: "JSON",
          operations: [
            { id: "1", op: "json_extract", column: "raw", path: "$.k", alias: "k" },
          ],
        },
      },
    ];
    const extracted = await duck.runPipeline<{ id: number; k: string | null }>(
      extractNodes,
      [{ source: "src", target: "jsn" }],
      "jsn",
    );
    expect(extracted.map((r) => r.k)).toEqual(["1", null, null]);

    const unnestNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "arr", fileName: arrCsv } },
      {
        id: "jsn",
        data: {
          kind: "json",
          label: "JSON",
          operations: [
            { id: "1", op: "unnest", column: "tags", path: "", alias: "tag" },
          ],
        },
      },
    ];
    const unnested = await duck.runPipeline<{ id: number; tag: string | null }>(
      unnestNodes,
      [{ source: "src", target: "jsn" }],
      "jsn",
    );
    // id=1 -> 2 rows, id=2 ([]) -> 1 row with null, id=3 (NULL) -> 1 row with null
    expect(unnested).toHaveLength(4);
    expect(unnested.filter((r) => Number(r.id) === 2)[0]?.tag).toBeNull();
    expect(unnested.filter((r) => Number(r.id) === 3)[0]?.tag).toBeNull();

    // struct_flatten on VARCHAR throws clear error
    const badFlattenNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "arr", fileName: arrCsv } },
      {
        id: "jsn",
        data: {
          kind: "json",
          label: "JSON",
          operations: [
            { id: "1", op: "struct_flatten", column: "raw", path: "", alias: "" },
          ],
        },
      },
    ];
    await expect(
      duck.runPipeline(badFlattenNodes, [{ source: "src", target: "jsn" }], "jsn"),
    ).rejects.toThrow(/STRUCT/i);

    // struct_flatten on native STRUCT
    const structNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "geo", fileName: geoCsv } },
      {
        id: "mk",
        data: {
          kind: "customSql",
          label: "MakeStruct",
          sql: "SELECT city, {'z': 42, 'tag': 'ok'} AS info FROM {{input}}",
        },
      },
      {
        id: "jsn",
        data: {
          kind: "json",
          label: "JSON",
          operations: [
            { id: "1", op: "struct_flatten", column: "info", path: "", alias: "" },
          ],
        },
      },
    ];
    const flattened = await duck.runPipeline<{
      city: string;
      z: number;
      tag: string;
    }>(
      structNodes,
      [
        { source: "src", target: "mk" },
        { source: "mk", target: "jsn" },
      ],
      "jsn",
    );
    expect(flattened[0].city).toBe("Berlin");
    expect(Number(flattened[0].z)).toBe(42);
    expect(flattened[0].tag).toBe("ok");
  });

  it("timeseries: moving_average (windowSize 0 -> 1), delta with t_delta_sec collision, empty settings", async () => {
    const tsColCsv = duck.writeCsv(
      "ts_col.csv",
      [
        "ts,val,t_delta_sec",
        "2026-01-01 10:00:00,10,999",
        "2026-01-01 10:01:00,20,888",
      ].join("\n"),
    );

    const maNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "ts", fileName: tsColCsv } },
      {
        id: "ts",
        data: {
          kind: "timeseries",
          label: "TS",
          operation: "moving_average",
          timeColumn: "ts",
          valueColumns: ["val"],
          partitionBy: [],
          interval: "1 hour",
          aggregate: "AVG",
          windowSize: 0,
        },
      },
    ];
    const maRows = await duck.runPipeline<{ val_ma1: number }>(
      maNodes,
      [{ source: "src", target: "ts" }],
      "ts",
    );
    expect(maRows.map((r) => Number(r.val_ma1))).toEqual([10, 20]);

    const deltaNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "ts", fileName: tsColCsv } },
      {
        id: "ts",
        data: {
          kind: "timeseries",
          label: "TS",
          operation: "delta",
          timeColumn: "ts",
          valueColumns: ["val"],
          partitionBy: [],
          interval: "1 hour",
          aggregate: "AVG",
          windowSize: 3,
        },
      },
    ];
    const deltaRows = await duck.runPipeline<{
      val_delta: number | null;
      t_delta_sec: number;
      t_delta_sec_2: number | null;
    }>(deltaNodes, [{ source: "src", target: "ts" }], "ts");
    expect(Number(deltaRows[1].val_delta)).toBe(10);
    expect(Number(deltaRows[1].t_delta_sec)).toBe(888);
    expect(Number(deltaRows[1].t_delta_sec_2)).toBe(60);

    // Empty settings pass through
    const emptyNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "ts", fileName: tsColCsv } },
      {
        id: "ts",
        data: {
          kind: "timeseries",
          label: "TS",
          operation: "resample",
          timeColumn: "",
          valueColumns: [],
          partitionBy: [],
          interval: "1 hour",
          aggregate: "AVG",
          windowSize: 3,
        },
      },
    ];
    const emptyRows = await duck.runPipeline(
      emptyNodes,
      [{ source: "src", target: "ts" }],
      "ts",
    );
    expect(emptyRows).toHaveLength(2);
  });

  it("fuzzy: levenshtein, keepBestOnly=false, empty columns error, match_score & suffix collision", async () => {
    const leftCollCsv = duck.writeCsv(
      "f_left_coll.csv",
      ["id,name,match_score,name_r,__sift_lid", "1,Alice,0.1,existing,42"].join("\n"),
    );
    const rightCollCsv = duck.writeCsv(
      "f_right_coll.csv",
      ["id,name", "10,Alicia", "11,Alice"].join("\n"),
    );

    const nodes: GraphNode[] = [
      { id: "l", data: { kind: "source", label: "l", fileName: leftCollCsv } },
      { id: "r", data: { kind: "source", label: "r", fileName: rightCollCsv } },
      {
        id: "fz",
        data: {
          kind: "fuzzy",
          label: "Fuzzy",
          leftColumn: "name",
          rightColumn: "name",
          algorithm: "levenshtein",
          threshold: 0.6,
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
      name_r: string;
      name_r_2: string;
      match_score: number;
      match_score_2: number;
      __sift_lid: number;
    }>(nodes, edges, "fz");
    expect(rows).toHaveLength(1);
    expect(rows[0].name_r).toBe("existing");
    expect(rows[0].name_r_2).toBe("Alice");
    expect(Number(rows[0].match_score)).toBeCloseTo(0.1);
    expect(Number(rows[0].match_score_2)).toBeCloseTo(1.0);
    expect(Number(rows[0].__sift_lid)).toBe(42);

    // keepBestOnly: false returns both matches
    const allNodes: GraphNode[] = [
      nodes[0],
      nodes[1],
      { ...nodes[2], data: { ...nodes[2].data, keepBestOnly: false } as typeof nodes[2]["data"] },
    ];
    const allRows = await duck.runPipeline(allNodes, edges, "fz");
    expect(allRows).toHaveLength(2);

    // Empty columns throw error
    const errNodes: GraphNode[] = [
      nodes[0],
      nodes[1],
      {
        id: "fz",
        data: {
          kind: "fuzzy",
          label: "Fuzzy",
          leftColumn: "",
          rightColumn: "name",
          algorithm: "jaro_winkler",
          threshold: 0.85,
          keepBestOnly: true,
          rightSuffix: "_r",
        },
      },
    ];
    await expect(duck.runPipeline(errNodes, edges, "fz")).rejects.toThrow(
      /выберите колонки/i,
    );
  });

  it("geo: distance, bbox_filter, empty columns, and antipodal points", async () => {
    const antiCsv = duck.writeCsv(
      "anti.csv",
      ["city,lat,lon", "Origin,0,0", "Antipode,0,180", "North,10,10"].join("\n"),
    );

    const distNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "anti", fileName: antiCsv } },
      {
        id: "g",
        data: {
          kind: "geo",
          label: "Geo",
          operation: "distance",
          latColumn: "lat",
          lonColumn: "lon",
          refLat: 0,
          refLon: 0,
          radiusKm: 50,
          minLat: -90,
          maxLat: 90,
          minLon: -180,
          maxLon: 180,
          alias: "d",
        },
      },
    ];
    const distRows = await duck.runPipeline<{ city: string; d: number }>(
      distNodes,
      [{ source: "src", target: "g" }],
      "g",
    );
    const antipode = distRows.find((r) => r.city === "Antipode");
    expect(Number(antipode?.d)).toBeGreaterThan(20000);

    const bboxNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "anti", fileName: antiCsv } },
      {
        id: "g",
        data: {
          kind: "geo",
          label: "Geo",
          operation: "bbox_filter",
          latColumn: "lat",
          lonColumn: "lon",
          refLat: 0,
          refLon: 0,
          radiusKm: 50,
          minLat: 5,
          maxLat: 15,
          minLon: 5,
          maxLon: 15,
          alias: "d",
        },
      },
    ];
    const bboxRows = await duck.runPipeline<{ city: string }>(
      bboxNodes,
      [{ source: "src", target: "g" }],
      "g",
    );
    expect(bboxRows.map((r) => r.city)).toEqual(["North"]);

    // Empty columns pass through
    const emptyGeo: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "anti", fileName: antiCsv } },
      {
        id: "g",
        data: {
          kind: "geo",
          label: "Geo",
          operation: "distance",
          latColumn: "",
          lonColumn: "",
          refLat: 0,
          refLon: 0,
          radiusKm: 50,
          minLat: -90,
          maxLat: 90,
          minLon: -180,
          maxLon: 180,
          alias: "d",
        },
      },
    ];
    const passRows = await duck.runPipeline(
      emptyGeo,
      [{ source: "src", target: "g" }],
      "g",
    );
    expect(passRows).toHaveLength(3);
  });

  it("window: RANK, DENSE_RANK, LAG, LEAD, empty functions, and missing orderBy error", async () => {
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
            { id: "f1", fn: "RANK", column: "", offset: 1, alias: "rk" },
            { id: "f2", fn: "DENSE_RANK", column: "", offset: 1, alias: "drk" },
            { id: "f3", fn: "LAG", column: "amount", offset: 1, alias: "prev_amt" },
            { id: "f4", fn: "LEAD", column: "amount", offset: 1, alias: "next_amt" },
          ],
        },
      },
    ];
    const rows = await duck.runPipeline<{
      dept: string;
      day: number;
      rk: number;
      drk: number;
      prev_amt: number | null;
      next_amt: number | null;
    }>(nodes, [{ source: "src", target: "win" }], "win");
    const a2 = rows.find((r) => r.dept === "A" && Number(r.day) === 2);
    expect(Number(a2?.rk)).toBe(2);
    expect(Number(a2?.drk)).toBe(2);
    expect(Number(a2?.prev_amt)).toBe(10);
    expect(Number(a2?.next_amt)).toBe(30);

    // Empty functions pass through
    const emptyWin: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "sales", fileName: salesCsv } },
      {
        id: "win",
        data: {
          kind: "window",
          label: "Window",
          partitionBy: [],
          orderBy: [],
          functions: [],
        },
      },
    ];
    const passRows = await duck.runPipeline(
      emptyWin,
      [{ source: "src", target: "win" }],
      "win",
    );
    expect(passRows).toHaveLength(5);

    // RANK without ORDER BY throws
    const noOrderWin: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "sales", fileName: salesCsv } },
      {
        id: "win",
        data: {
          kind: "window",
          label: "Window",
          partitionBy: ["dept"],
          orderBy: [],
          functions: [{ id: "f1", fn: "RANK", column: "", offset: 1, alias: "rk" }],
        },
      },
    ];
    await expect(
      duck.runPipeline(noOrderWin, [{ source: "src", target: "win" }], "win"),
    ).rejects.toThrow(/ORDER BY/);
  });

  it("pivot: empty groupBy with COUNT; unpivot: castToVarchar=false & collision error", async () => {
    const pivNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "sales", fileName: salesCsv } },
      {
        id: "piv",
        data: {
          kind: "pivot",
          label: "Pivot",
          onColumn: "dept",
          valueColumn: "amount",
          aggregate: "COUNT",
          groupBy: [],
        },
      },
    ];
    const pivRows = await duck.runPipeline<{ day: number; A: number; B: number }>(
      pivNodes,
      [{ source: "src", target: "piv" }],
      "piv",
    );
    expect(pivRows.length).toBeGreaterThan(0);

    const unpivNodes: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "wide", fileName: wideCsv } },
      {
        id: "unpiv",
        data: {
          kind: "unpivot",
          label: "Unpivot",
          columns: ["q1", "q2"],
          nameColumn: "quarter",
          valueColumn: "val",
          castToVarchar: false,
        },
      },
    ];
    const unpivRows = await duck.runPipeline<{ val: number }>(
      unpivNodes,
      [{ source: "src", target: "unpiv" }],
      "unpiv",
    );
    expect(Number(unpivRows[0].val)).toBe(10);

    const badUnpiv: GraphNode[] = [
      { id: "src", data: { kind: "source", label: "wide", fileName: wideCsv } },
      {
        id: "unpiv",
        data: {
          kind: "unpivot",
          label: "Unpivot",
          columns: ["q1", "q2"],
          nameColumn: "id",
          valueColumn: "val",
          castToVarchar: false,
        },
      },
    ];
    await expect(
      duck.runPipeline(badUnpiv, [{ source: "src", target: "unpiv" }], "unpiv"),
    ).rejects.toThrow(/уже существует/);
  });
});
