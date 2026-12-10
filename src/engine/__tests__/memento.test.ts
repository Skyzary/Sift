import { describe, expect, it } from "vitest";
import {
  PipelineHistoryCaretaker,
  PipelineMemento,
} from "@/engine/memento";

describe("Memento pattern (PipelineMemento & PipelineHistoryCaretaker)", () => {
  it("isolates snapshots from external mutations", () => {
    const state = {
      nodes: [{ id: "n1" }],
      edges: [],
      groups: [],
      selectedNodeId: "n1",
    };
    const memento = new PipelineMemento(state);
    state.nodes.push({ id: "n2" });

    const restored = memento.getState();
    expect(restored.nodes).toEqual([{ id: "n1" }]);
  });

  it("supports undo, redo, and clears redo stack on new save", () => {
    const caretaker = new PipelineHistoryCaretaker<{ id: string }>(10);

    const s0 = { nodes: [], edges: [], groups: [], selectedNodeId: null };
    const s1 = { nodes: [{ id: "a" }], edges: [], groups: [], selectedNodeId: "a" };
    const s2 = {
      nodes: [{ id: "a" }, { id: "b" }],
      edges: [],
      groups: [],
      selectedNodeId: "b",
    };

    caretaker.save(new PipelineMemento(s0));
    caretaker.save(new PipelineMemento(s1));
    expect(caretaker.canUndo).toBe(true);
    expect(caretaker.canRedo).toBe(false);

    const undo1 = caretaker.undo(new PipelineMemento(s2));
    expect(undo1?.getState()).toEqual(s1);
    expect(caretaker.canRedo).toBe(true);

    const undo2 = caretaker.undo(new PipelineMemento(s1));
    expect(undo2?.getState()).toEqual(s0);
    expect(caretaker.canUndo).toBe(false);

    const redo1 = caretaker.redo(new PipelineMemento(s0));
    expect(redo1?.getState()).toEqual(s1);

    // Новое сохранение очищает стек redo
    caretaker.save(new PipelineMemento(s1));
    expect(caretaker.canRedo).toBe(false);
  });

  it("enforces maxSize limit on history", () => {
    const caretaker = new PipelineHistoryCaretaker<{ id: string }>(2);
    caretaker.save(new PipelineMemento({ nodes: [{ id: "1" }], edges: [], groups: [], selectedNodeId: null }));
    caretaker.save(new PipelineMemento({ nodes: [{ id: "2" }], edges: [], groups: [], selectedNodeId: null }));
    caretaker.save(new PipelineMemento({ nodes: [{ id: "3" }], edges: [], groups: [], selectedNodeId: null }));

    const r1 = caretaker.undo(new PipelineMemento({ nodes: [], edges: [], groups: [], selectedNodeId: null }));
    const r2 = caretaker.undo(new PipelineMemento({ nodes: [], edges: [], groups: [], selectedNodeId: null }));
    const r3 = caretaker.undo(new PipelineMemento({ nodes: [], edges: [], groups: [], selectedNodeId: null }));

    expect(r1?.getState().nodes).toEqual([{ id: "3" }]);
    expect(r2?.getState().nodes).toEqual([{ id: "2" }]);
    expect(r3).toBeNull();
  });
});
