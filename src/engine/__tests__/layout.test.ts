import { describe, expect, it } from "vitest";
import { useOntologyStore } from "@/store/use-ontology-store";
import { usePipelineStore } from "@/store/use-pipeline-store";
import { computeLayeredLayout } from "../layout";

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
          data: { kind: "filter", label: "Filter", conditions: [] },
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
    expect(state.nodes[1].position.x - state.nodes[0].position.x).toBe(320);
  });
});
