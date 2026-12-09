import { describe, expect, it } from "vitest";
import { computeLayeredLayout } from "../layout";

describe("computeLayeredLayout", () => {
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
});
