import { describe, expect, it } from "vitest";
import { useOntologyStore } from "@/store/use-ontology-store";
import { usePipelineStore } from "@/store/use-pipeline-store";
import { computeLayeredLayout, computeRadialLayout } from "../layout";

describe("computeLayeredLayout", () => {
  it("returns the same reference for an empty node array", () => {
    const empty: Array<{ id: string; position: { x: number; y: number } }> = [];
    const result = computeLayeredLayout(empty, []);
    expect(result).toBe(empty);
  });

  it("arranges DAG nodes left-to-right by topological layer", () => {
    const nodes = [
      { id: "src1", position: { x: 0, y: 0 } },
      { id: "src2", position: { x: 0, y: 0 } },
      { id: "join", position: { x: 0, y: 0 } },
      { id: "filter", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "src1", target: "join" },
      { source: "src2", target: "join" },
      { source: "join", target: "filter" },
    ];

    const laidOut = computeLayeredLayout(nodes, edges);
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("src1")!.x).toBe(byId.get("src2")!.x);
    expect(byId.get("join")!.x).toBeGreaterThan(byId.get("src1")!.x);
    expect(byId.get("filter")!.x).toBeGreaterThan(byId.get("join")!.x);
    expect(byId.get("src1")!.y).not.toBe(byId.get("src2")!.y);
  });

  it("handles single and disconnected nodes without overlap", () => {
    const nodes = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
      { id: "c", position: { x: 0, y: 0 } },
    ];

    const laidOut = computeLayeredLayout(nodes, []);
    const xs = new Set(laidOut.map((n) => n.position.x));
    const ys = new Set(laidOut.map((n) => n.position.y));

    expect(xs.size).toBe(1);
    expect(ys.size).toBe(3);
  });

  it("uses longest-path layering for edges skipping layers", () => {
    // a -> b -> c and a -> c: c must be placed in layer 2, not layer 1
    const nodes = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
      { id: "c", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
      { source: "a", target: "c" },
    ];

    const laidOut = computeLayeredLayout(nodes, edges);
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("a")!.x).toBe(60);
    expect(byId.get("b")!.x).toBe(60 + 280);
    expect(byId.get("c")!.x).toBe(60 + 2 * 280);
  });

  it("sorts layer nodes by parent barycenter to reduce crossings", () => {
    // top -> childTop, bottom -> childBottom
    // Even if childBottom appears before childTop in input, childTop should get smaller y
    const nodes = [
      { id: "top", position: { x: 0, y: 0 } },
      { id: "bottom", position: { x: 0, y: 0 } },
      { id: "childBottom", position: { x: 0, y: 0 } },
      { id: "childTop", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "top", target: "childTop" },
      { source: "bottom", target: "childBottom" },
    ];

    const laidOut = computeLayeredLayout(nodes, edges);
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("top")!.y).toBeLessThan(byId.get("bottom")!.y);
    expect(byId.get("childTop")!.y).toBeLessThan(byId.get("childBottom")!.y);
  });

  it("breaks cycles instead of collapsing cycle nodes and descendants to layer 0", () => {
    // A <-> B with descendant C (typical Ontology Search Around cycle)
    const nodes = [
      { id: "A", position: { x: 0, y: 0 } },
      { id: "B", position: { x: 0, y: 0 } },
      { id: "C", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "A", target: "B" },
      { source: "B", target: "A" },
      { source: "B", target: "C" },
    ];

    const laidOut = computeLayeredLayout(nodes, edges);
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("A")!.x).toBe(60);
    expect(byId.get("B")!.x).toBe(60 + 280);
    expect(byId.get("C")!.x).toBe(60 + 2 * 280);
  });

  it("ignores self-loops, unknown endpoints, and deduplicates parallel edges", () => {
    const nodes = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "a", target: "a" },
      { source: "a", target: "missing" },
      { source: "missing", target: "b" },
      { source: "a", target: "b" },
      { source: "a", target: "b" },
    ];

    const laidOut = computeLayeredLayout(nodes, edges);
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("a")!.x).toBe(60);
    expect(byId.get("b")!.x).toBe(60 + 280);
  });

  it("respects custom LayoutOptions", () => {
    const nodes = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
    ];
    const edges = [{ source: "a", target: "b" }];

    const laidOut = computeLayeredLayout(nodes, edges, {
      horizontalGap: 400,
      verticalGap: 200,
      startX: 10,
      startY: 20,
    });
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("a")).toEqual({ x: 10, y: 20 });
    expect(byId.get("b")).toEqual({ x: 410, y: 20 });
  });

  it("does not mutate input nodes and returns the same array when already laid out", () => {
    const original = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
    ];
    const edges = [{ source: "a", target: "b" }];

    const firstPass = computeLayeredLayout(original, edges);
    expect(original[0].position).toEqual({ x: 0, y: 0 });
    expect(original[1].position).toEqual({ x: 0, y: 0 });
    expect(firstPass).not.toBe(original);

    const secondPass = computeLayeredLayout(firstPass, edges);
    expect(secondPass).toBe(firstPass);
  });

  it("wraps layers into sub-columns when group.length > maxPerColumn and shifts xCursor", () => {
    // 5 nodes in layer 0 (maxPerColumn = 2 -> 3 sub-columns), plus 1 child in layer 1
    const nodes = [
      { id: "n1", position: { x: 0, y: 0 } },
      { id: "n2", position: { x: 0, y: 0 } },
      { id: "n3", position: { x: 0, y: 0 } },
      { id: "n4", position: { x: 0, y: 0 } },
      { id: "n5", position: { x: 0, y: 0 } },
      { id: "child", position: { x: 0, y: 0 } },
    ];
    const edges = [{ source: "n1", target: "child" }];

    const laidOut = computeLayeredLayout(nodes, edges, {
      horizontalGap: 200,
      verticalGap: 100,
      startX: 50,
      startY: 50,
      maxPerColumn: 2,
    });
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    // Sub-col 0: n1, n2 at x = 50
    expect(byId.get("n1")!.x).toBe(50);
    expect(byId.get("n2")!.x).toBe(50);
    // Sub-col 1: n3, n4 at x = 250
    expect(byId.get("n3")!.x).toBe(250);
    expect(byId.get("n4")!.x).toBe(250);
    // Sub-col 2: n5 at x = 450
    expect(byId.get("n5")!.x).toBe(450);
    // Next layer shifted past all 3 sub-columns: 50 + 3 * 200 = 650
    expect(byId.get("child")!.x).toBe(650);
  });

  it("normalizes non-positive, fractional, and NaN maxPerColumn values", () => {
    const nodes = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
      { id: "c", position: { x: 0, y: 0 } },
    ];

    // maxPerColumn <= 0 clamps to 1 (each node in its own sub-column)
    const zeroWrapped = computeLayeredLayout(nodes, [], {
      horizontalGap: 100,
      startX: 0,
      maxPerColumn: 0,
    });
    expect(zeroWrapped.map((n) => n.position.x)).toEqual([0, 100, 200]);

    // Fractional 2.5 floors to 2
    const fracWrapped = computeLayeredLayout(nodes, [], {
      horizontalGap: 100,
      startX: 0,
      maxPerColumn: 2.5,
    });
    expect(fracWrapped.map((n) => n.position.x)).toEqual([0, 0, 100]);

    // NaN falls back to default 6 (all 3 in one column, finite coordinates)
    const nanWrapped = computeLayeredLayout(nodes, [], {
      horizontalGap: 100,
      startX: 0,
      maxPerColumn: Number.NaN,
    });
    expect(nanWrapped.map((n) => n.position.x)).toEqual([0, 0, 0]);
    for (const n of nanWrapped) {
      expect(Number.isFinite(n.position.y)).toBe(true);
    }
  });
});

describe("computeRadialLayout", () => {
  it("returns the same reference for an empty node array", () => {
    const empty: Array<{ id: string; position: { x: number; y: number } }> = [];
    expect(computeRadialLayout(empty, [])).toBe(empty);
  });

  it("places a single node at rounded centerX, centerY", () => {
    const nodes = [{ id: "only", position: { x: 0, y: 0 } }];
    const laidOut = computeRadialLayout(nodes, [], {
      centerX: 123.6,
      centerY: 456.4,
    });
    expect(laidOut[0].position).toEqual({ x: 124, y: 456 });
  });

  it("selects the highest-degree hub as the center node", () => {
    const nodes = [
      { id: "leaf1", position: { x: 0, y: 0 } },
      { id: "hub", position: { x: 0, y: 0 } },
      { id: "leaf2", position: { x: 0, y: 0 } },
      { id: "leaf3", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "leaf1", target: "hub" },
      { source: "hub", target: "leaf2" },
      { source: "hub", target: "leaf3" },
    ];

    const laidOut = computeRadialLayout(nodes, edges, {
      centerX: 400,
      centerY: 300,
      ringGap: 200,
    });
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("hub")).toEqual({ x: 400, y: 300 });
    for (const leafId of ["leaf1", "leaf2", "leaf3"]) {
      const pos = byId.get(leafId)!;
      const dist = Math.hypot(pos.x - 400, pos.y - 300);
      expect(dist).toBeGreaterThanOrEqual(199);
      expect(dist).toBeLessThanOrEqual(201);
    }
  });

  it("places multi-level BFS rings at increasing radii", () => {
    // hub - r1a - r2a
    const nodes = [
      { id: "hub", position: { x: 0, y: 0 } },
      { id: "r1a", position: { x: 0, y: 0 } },
      { id: "r1b", position: { x: 0, y: 0 } },
      { id: "r2a", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "hub", target: "r1a" },
      { source: "hub", target: "r1b" },
      { source: "r1a", target: "r2a" },
    ];

    const laidOut = computeRadialLayout(nodes, edges, {
      centerX: 0,
      centerY: 0,
      ringGap: 200,
      arcSpacing: 100,
    });
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    const distHub = Math.hypot(byId.get("hub")!.x, byId.get("hub")!.y);
    const distR1 = Math.hypot(byId.get("r1a")!.x, byId.get("r1a")!.y);
    const distR2 = Math.hypot(byId.get("r2a")!.x, byId.get("r2a")!.y);

    expect(distHub).toBe(0);
    expect(distR1).toBeCloseTo(200, -1);
    expect(distR2).toBeCloseTo(400, -1);
  });

  it("expands ring radius dynamically via minRadiusForCount when ring is crowded", () => {
    const nodes = [{ id: "hub", position: { x: 0, y: 0 } }];
    const edges: Array<{ source: string; target: string }> = [];
    for (let i = 0; i < 20; i++) {
      nodes.push({ id: `n${i}`, position: { x: 0, y: 0 } });
      edges.push({ source: "hub", target: `n${i}` });
    }

    const ringGap = 200;
    const arcSpacing = 220;
    const expectedMinRadius = (20 * arcSpacing) / (2 * Math.PI);

    const laidOut = computeRadialLayout(nodes, edges, {
      centerX: 0,
      centerY: 0,
      ringGap,
      arcSpacing,
    });
    const firstLeaf = laidOut.find((n) => n.id === "n0")!;
    const dist = Math.hypot(firstLeaf.position.x, firstLeaf.position.y);

    expect(dist).toBeGreaterThan(ringGap);
    expect(Math.abs(dist - expectedMinRadius)).toBeLessThanOrEqual(2);
  });

  it("ignores self-loops and dangling edges", () => {
    const nodes = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
    ];
    const edges = [
      { source: "a", target: "a" },
      { source: "a", target: "missing" },
      { source: "missing", target: "b" },
      { source: "a", target: "b" },
    ];

    const laidOut = computeRadialLayout(nodes, edges, {
      centerX: 100,
      centerY: 100,
      ringGap: 200,
    });
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    expect(byId.get("a")).toEqual({ x: 100, y: 100 });
    expect(Math.hypot(byId.get("b")!.x - 100, byId.get("b")!.y - 100)).toBeCloseTo(
      200,
      -1,
    );
  });

  it("places disconnected components on an outer ring beyond connected depth", () => {
    const nodes = [
      { id: "hub", position: { x: 0, y: 0 } },
      { id: "child", position: { x: 0, y: 0 } },
      { id: "orphan", position: { x: 0, y: 0 } },
    ];
    const edges = [{ source: "hub", target: "child" }];

    const laidOut = computeRadialLayout(nodes, edges, {
      centerX: 0,
      centerY: 0,
      ringGap: 200,
      arcSpacing: 100,
    });
    const byId = new Map(laidOut.map((n) => [n.id, n.position]));

    const distChild = Math.hypot(byId.get("child")!.x, byId.get("child")!.y);
    const distOrphan = Math.hypot(byId.get("orphan")!.x, byId.get("orphan")!.y);

    expect(distChild).toBeCloseTo(200, -1);
    expect(distOrphan).toBeCloseTo(400, -1);
  });

  it("falls back to defaults when ringGap or arcSpacing are non-positive or NaN", () => {
    const nodes = [
      { id: "a", position: { x: 0, y: 0 } },
      { id: "b", position: { x: 0, y: 0 } },
    ];
    const edges = [{ source: "a", target: "b" }];

    const laidOut = computeRadialLayout(nodes, edges, {
      centerX: 0,
      centerY: 0,
      ringGap: -50,
      arcSpacing: Number.NaN,
    });
    const dist = Math.hypot(laidOut[1].position.x, laidOut[1].position.y);
    expect(dist).toBeCloseTo(260, -1);
  });
});

describe("store autoLayout actions", () => {
  it("usePipelineStore.autoLayout repositions nodes and increments layoutVersion", () => {
    usePipelineStore.setState({
      nodes: [
        {
          id: "n1",
          type: "source",
          position: { x: 500, y: 500 },
          data: { kind: "source", label: "a.csv", fileName: "a.csv" },
        },
        {
          id: "n2",
          type: "filter",
          position: { x: 10, y: 10 },
          data: { kind: "filter", label: "Filter", combinator: "AND", conditions: [] },
        },
      ],
      edges: [{ id: "e1", source: "n1", target: "n2" }],
      layoutVersion: 0,
    });

    usePipelineStore.getState().autoLayout();
    const state = usePipelineStore.getState();

    expect(state.layoutVersion).toBe(1);
    expect(state.nodes[0].position.x).toBeLessThan(state.nodes[1].position.x);

    // Calling again when positions are unchanged preserves nodes reference
    const prevNodes = state.nodes;
    usePipelineStore.getState().autoLayout();
    expect(usePipelineStore.getState().nodes).toBe(prevNodes);
    expect(usePipelineStore.getState().layoutVersion).toBe(2);
  });

  it("useOntologyStore.autoLayout repositions nodes using ontology gaps and increments layoutVersion", () => {
    useOntologyStore.setState({
      nodes: [
        {
          id: "Person:1",
          type: "objectInstance",
          position: { x: 900, y: 900 },
          data: {
            instance: {
              typeName: "Person",
              primaryKey: "1",
              title: "Alice",
              properties: {},
            },
          },
        },
        {
          id: "Order:1",
          type: "objectInstance",
          position: { x: 10, y: 10 },
          data: {
            instance: {
              typeName: "Order",
              primaryKey: "1",
              title: "Order #1",
              properties: {},
            },
          },
        },
      ],
      edges: [{ id: "e1", source: "Person:1", target: "Order:1" }],
      layoutVersion: 0,
    });

    useOntologyStore.getState().autoLayout();
    const state = useOntologyStore.getState();

    expect(state.layoutVersion).toBe(1);
    // Radial layout places hub at (400, 300) and neighbor at radius 260
    expect(state.nodes[0].position).toEqual({ x: 400, y: 300 });
    const dist = Math.hypot(
      state.nodes[1].position.x - 400,
      state.nodes[1].position.y - 300,
    );
    expect(dist).toBeCloseTo(260, -1);
  });
});
