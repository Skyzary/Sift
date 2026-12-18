import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { describe, expect, it, vi } from "vitest";
import { DSL_DOC_ENTRIES } from "@/components/dsl-editor/dsl-docs-data";
import { createSiftCompletionSource } from "@/components/dsl-editor/sift-completion";
import {
  createPipelineStore,
  type PipelineDataSetService,
  type PipelineExportService,
  type PipelinePreviewService,
  type PipelineProjectService,
} from "@/store/use-pipeline-store";
import { compileDslToGraph } from "../compiler";
import { serializeGraphToDsl } from "../serializer";

describe("Sift DSL store sync & editor autocompletion", () => {
  it("applies valid DSL updates to store, supports undo, and preserves canvas on invalid DSL", () => {
    const store = createPipelineStore(
      {} as PipelineDataSetService,
      {
        getNodePreview: vi.fn(async () => ({
          sql: "SELECT 1",
          schema: [],
          rows: [],
        })),
        getInputSchemas: vi.fn(async () => ({})),
      } as PipelinePreviewService,
      {} as PipelineProjectService,
      {} as PipelineExportService,
    );

    const validDsl = `
      source "orders" is "orders.csv"
      filter "paid" {
        status is "paid"
      }
      "orders" to "paid"
    `;
    const first = compileDslToGraph(validDsl, store.getState().nodes);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    store.getState().applyDslGraph(first.nodes, first.edges);
    expect(store.getState().nodes).toHaveLength(2);
    expect(store.getState().edges).toHaveLength(1);
    expect(store.getState().canUndo).toBe(true);

    // Invalid DSL must NOT overwrite or clear existing canvas state
    const broken = compileDslToGraph(
      `source "orders" is "orders.csv"\nfilter "paid" { status === }`,
      store.getState().nodes,
    );
    expect(broken.ok).toBe(false);
    expect(store.getState().nodes).toHaveLength(2);
    expect(store.getState().edges).toHaveLength(1);

    // Serializing back from store produces valid DSL matching current canvas
    const serialized = serializeGraphToDsl(
      store.getState().nodes,
      store.getState().edges,
    );
    expect(serialized).toContain('source "orders" is "orders.csv"');
    expect(serialized).toContain('"orders" to "paid"');

    // Undo restores previous empty state
    store.getState().undo();
    expect(store.getState().nodes).toHaveLength(0);
  });

  it("provides autocompletion for keywords, node names, columns, and node ports", () => {
    const source = createSiftCompletionSource(() => ({
      nodeRefs: [
        { name: "orders", kind: "source" },
        { name: "quality", kind: "healthCheck" },
        { name: "customer_orders", kind: "join" },
      ],
      columns: ["customer_id", "amount", "status"],
    }));

    // Port completion for health_check node ("valid", "quarantine", "in")
    const doc1 = '"quality".';
    const state1 = EditorState.create({ doc: doc1 });
    const ctx1 = new CompletionContext(state1, doc1.length, true);
    const portRes = source(ctx1);
    expect(portRes).not.toBeNull();
    expect(portRes?.options.map((o) => o.label)).toEqual(
      expect.arrayContaining(["valid", "quarantine", "in"]),
    );

    // Port completion for join node ("left", "right", "out")
    const doc2 = '"customer_orders".l';
    const state2 = EditorState.create({ doc: doc2 });
    const ctx2 = new CompletionContext(state2, doc2.length, true);
    const joinPortRes = source(ctx2);
    expect(joinPortRes?.options.map((o) => o.label)).toEqual(
      expect.arrayContaining(["left", "right", "out"]),
    );

    // General completion includes keywords, nodes, and columns
    const doc3 = "am";
    const state3 = EditorState.create({ doc: doc3 });
    const ctx3 = new CompletionContext(state3, doc3.length, true);
    const generalRes = source(ctx3);
    const labels = generalRes?.options.map((o) => o.label) ?? [];
    expect(labels).toContain("amount");
    expect(labels).toContain("orders");
    expect(labels).toContain("filter");
    expect(labels).toContain("health_check");
  });

  it("ensures every insertable documentation example compiles cleanly", () => {
    const insertable = DSL_DOC_ENTRIES.filter((entry) => entry.insertable);
    expect(insertable).toHaveLength(23);

    for (const entry of insertable) {
      const res = compileDslToGraph(entry.example);
      expect(res.ok, `Example "${entry.id}" failed to compile`).toBe(true);
    }
  });
});
