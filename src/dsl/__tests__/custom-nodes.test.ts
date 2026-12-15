import type { Edge, Node } from "@xyflow/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TestDuck } from "@/engine/__tests__/duck";
import { SerializedGraphSchema, serializeGraph } from "@/engine/graph-schema";
import type { PipelineNodeData } from "@/engine/types";
import { buildTemplateFromNodes } from "@/store/use-custom-nodes-store";
import {
  createPipelineStore,
  type PipelineDataSetService,
  type PipelineExportService,
  type PipelinePreviewService,
  type PipelineProjectService,
} from "@/store/use-pipeline-store";
import { compileDslToGraph } from "../compiler";
import { serializeGraphToDsl } from "../serializer";

describe("Custom nodes (define / use, DuckDB execution, round-trip & template library)", () => {
  let duck: TestDuck;
  let ordersCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    ordersCsv = duck.writeCsv(
      "custom_orders.csv",
      [
        "order_id,city,amount,status",
        "1,  berlin ,150,paid",
        "2,  munich ,1200,paid",
        "3,  berlin ,50,paid",
        "4,  hamburg ,900,refunded",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("compiles single-node and multi-node define/use templates, executes in DuckDB, and round-trips", async () => {
    const dsl = `
      define clean_and_filter(min_amount = 100, target_status = "paid") {
        clean "norm" {
          city: trim, upper
        }
        filter "paid" {
          status to be $target_status
          and amount >= $min_amount
        }
        "norm" to "paid"
      }

      source "orders" is "${ordersCsv.replace(/\\/g, "\\\\")}"

      use clean_and_filter "regular_orders"
      use clean_and_filter "vip_orders" {
        min_amount: 1000
      }
      use clean_and_filter "refunded_big" (500, "refunded")

      "orders" to "regular_orders"
      "orders" to "vip_orders"
      "orders" to "refunded_big"
    `;

    const compiled = compileDslToGraph(dsl);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    // Validate SerializedGraphSchema with customNode
    const schemaCheck = SerializedGraphSchema.safeParse(
      serializeGraph(compiled.nodes, compiled.edges),
    );
    expect(schemaCheck.success).toBe(true);
    expect(compiled.definedTemplates).toHaveLength(1);

    // 1. Default params (min_amount = 100, status = "paid") -> orders 1 & 2 with upper-cased trimmed city
    const regularRows = await duck.runPipeline<{
      order_id: number | bigint;
      city: string;
      amount: number | bigint;
    }>(compiled.nodes, compiled.edges, "regular_orders");
    expect(regularRows.map((r) => Number(r.order_id))).toEqual([1, 2]);
    expect(regularRows.map((r) => r.city)).toEqual(["BERLIN", "MUNICH"]);

    // 2. Named override (min_amount = 1000) -> only order 2
    const vipRows = await duck.runPipeline<{
      order_id: number | bigint;
      city: string;
    }>(compiled.nodes, compiled.edges, "vip_orders");
    expect(vipRows).toHaveLength(1);
    expect(Number(vipRows[0].order_id)).toBe(2);
    expect(vipRows[0].city).toBe("MUNICH");

    // 3. Positional overrides (500, "refunded") -> only order 4
    const refundedRows = await duck.runPipeline<{
      order_id: number | bigint;
      city: string;
    }>(compiled.nodes, compiled.edges, "refunded_big");
    expect(refundedRows).toHaveLength(1);
    expect(Number(refundedRows[0].order_id)).toBe(4);
    expect(refundedRows[0].city).toBe("HAMBURG");

    // 4. Round-trip Graph -> DSL -> Graph and verify identical DuckDB execution
    const serializedDsl = serializeGraphToDsl(compiled.nodes, compiled.edges);
    expect(serializedDsl).toContain('define "clean_and_filter"');
    expect(serializedDsl).toContain('use "clean_and_filter" "vip_orders"');
    expect(serializedDsl).toContain("min_amount: 1000");

    const recompiled = compileDslToGraph(serializedDsl);
    expect(recompiled.ok).toBe(true);
    if (!recompiled.ok) return;

    const reVipRows = await duck.runPipeline<{
      order_id: number | bigint;
      city: string;
    }>(recompiled.nodes, recompiled.edges, "vip_orders");
    expect(reVipRows).toEqual(vipRows);
  });

  it("supports external library templates in DSL and canvas creation + unpack", async () => {
    const selectedNodes: Node<PipelineNodeData>[] = [
      {
        id: "f1",
        type: "filter",
        position: { x: 200, y: 100 },
        data: {
          kind: "filter",
          label: "Paid Filter",
          combinator: "AND",
          conditions: [
            { id: "c1", column: "status", operator: "=", value: "paid" },
            {
              id: "c2",
              column: "amount",
              operator: ">=",
              value: "$min_amount",
              combinator: "AND",
            },
          ],
        },
      },
    ];
    const edges: Edge[] = [];

    const template = buildTemplateFromNodes(selectedNodes, edges, {
      name: "paid_above",
      description: "Оплаченные заказы выше порога",
      params: [{ name: "min_amount", defaultValue: "100" }],
    });

    // Use saved library template directly in DSL without local define
    const compiled = compileDslToGraph(
      `
      source "orders" is "${ordersCsv.replace(/\\/g, "\\\\")}"
      use paid_above "big_paid" (min_amount = 500)
      "orders" to "big_paid"
      `,
      undefined,
      [template],
    );
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const rows = await duck.runPipeline<{ order_id: number | bigint }>(
      compiled.nodes,
      compiled.edges,
      "big_paid",
    );
    expect(rows.map((r) => Number(r.order_id))).toEqual([2]);

    // Test store addCustomNodeFromTemplate + unpackCustomNode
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

    store.setState({
      nodes: [
        {
          id: "src-1",
          type: "source",
          position: { x: 0, y: 0 },
          data: { kind: "source", label: "orders", fileName: ordersCsv },
        },
      ],
      edges: [],
    });

    await store.getState().addCustomNodeFromTemplate(template, undefined, "src-1");
    expect(store.getState().nodes).toHaveLength(2);
    const customNode = store
      .getState()
      .nodes.find((n) => n.data.kind === "customNode");
    expect(customNode).toBeDefined();
    expect(store.getState().edges).toHaveLength(1);

    // Unpack expands customNode into regular filter node with parameters substituted
    store.getState().unpackCustomNode(customNode!.id);
    const unpackedFilter = store
      .getState()
      .nodes.find((n) => n.data.kind === "filter");
    expect(unpackedFilter).toBeDefined();
    expect(
      store.getState().nodes.some((n) => n.data.kind === "customNode"),
    ).toBe(false);
    if (unpackedFilter?.data.kind === "filter") {
      expect(unpackedFilter.data.conditions[1].value).toBe("100");
    }
  });

  it("reports semantic errors for unknown templates, source inside define, and unknown params", () => {
    const unknownTpl = compileDslToGraph(`
      use missing_tpl "x"
    `);
    expect(unknownTpl.ok).toBe(false);
    if (!unknownTpl.ok) {
      expect(unknownTpl.errors[0].message).toContain("Неизвестная кастомная нода");
    }

    const sourceInside = compileDslToGraph(`
      define bad_tpl {
        source "s" is "a.csv"
      }
    `);
    expect(sourceInside.ok).toBe(false);
    if (!sourceInside.ok) {
      expect(sourceInside.errors[0].message).toContain("не может содержать ноду source");
    }

    const badParam = compileDslToGraph(`
      define f(min = 10) {
        filter "step" {
          amount >= $min
        }
      }
      use f "n1" {
        wrong_param: 50
      }
    `);
    expect(badParam.ok).toBe(false);
    if (!badParam.ok) {
      expect(badParam.errors[0].message).toContain("неизвестный параметр");
    }
  });
});
