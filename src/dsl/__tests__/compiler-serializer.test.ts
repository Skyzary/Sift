import type { Node } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import { SerializedGraphSchema, serializeGraph } from "@/engine/graph-schema";
import type { PipelineNodeData } from "@/engine/types";
import { compileDslToGraph } from "../compiler";
import { resolveNodeId } from "../id";
import { serializeGraphToDsl } from "../serializer";

function normalizeGraphForComparison(
  nodes: Node<PipelineNodeData>[],
  edges: {
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }[],
) {
  return {
    nodes: nodes
      .map((n) => ({
        id: n.id,
        type: n.type,
        data: n.data,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    edges: edges
      .map((e) => ({
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        targetHandle: e.targetHandle ?? null,
      }))
      .sort((a, b) =>
        `${a.source}:${a.sourceHandle}->${a.target}:${a.targetHandle}`.localeCompare(
          `${b.source}:${b.sourceHandle}->${b.target}:${b.targetHandle}`,
        ),
      ),
  };
}

describe("Sift DSL compiler & serializer", () => {
  it("generates deterministic IDs for unquoted and quoted NodeRefs (including Cyrillic)", () => {
    expect(resolveNodeId("paid_orders", false)).toBe("paid_orders");
    expect(resolveNodeId("paid_orders", true)).toBe("paid_orders");

    const id1 = resolveNodeId("Заказы за октябрь", true);
    const id2 = resolveNodeId("Заказы за октябрь", true);
    const idOther = resolveNodeId("Заказы за ноябрь", true);
    expect(id1).toBe(id2);
    expect(id1).not.toBe(idOther);
    expect(id1).toMatch(/^[a-z0-9_]+$/);

    const compiled = compileDslToGraph(`
      source "Заказы за октябрь" is "oct.csv"
      filter paid_orders {
        status is "paid"
      }
      "Заказы за октябрь" to paid_orders
    `);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    expect(compiled.nodes[0].id).toBe(id1);
    expect(compiled.nodes[0].data.label).toBe("Заказы за октябрь");
    expect(compiled.nodes[1].id).toBe("paid_orders");
    expect(compiled.nodes[1].data.label).toBe("paid_orders");
    expect(compiled.edges).toHaveLength(1);
    expect(compiled.edges[0].source).toBe(id1);
    expect(compiled.edges[0].target).toBe("paid_orders");
  });

  it("preserves existing node positions and auto-layouts newly added nodes", () => {
    const existing: Node<PipelineNodeData>[] = [
      {
        id: "orders",
        type: "source",
        position: { x: 420, y: 180 },
        data: { kind: "source", label: "orders", fileName: "orders.csv" },
      },
    ];

    const compiled = compileDslToGraph(
      `
      source "orders" is "orders.csv"
      filter "paid" {
        status is "paid"
      }
      "orders" to "paid"
    `,
      existing,
    );

    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const ordersNode = compiled.nodes.find((n) => n.id === "orders");
    const paidNode = compiled.nodes.find((n) => n.id === "paid");

    expect(ordersNode?.position).toEqual({ x: 420, y: 180 });
    expect(paidNode).toBeDefined();
    expect(paidNode!.position).not.toEqual({ x: 420, y: 180 });
  });

  it("validates semantic errors: duplicate names, unknown nodes, invalid ports, cycles, and enum errors", () => {
    // Duplicate node name
    const dup = compileDslToGraph(`
      source "a" is "a.csv"
      filter "a" {
        x is 1
      }
    `);
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.errors[0].message).toContain("Дублирующееся");
      expect(dup.errors[0].line).toBe(3);
    }

    // Unknown node in edge
    const missing = compileDslToGraph(`
      source "a" is "a.csv"
      "a" to "nonexistent"
    `);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors[0].message).toContain("Неизвестная нода");
      expect(missing.errors[0].line).toBe(3);
    }

    // Invalid output/input port
    const badPort = compileDslToGraph(`
      source "a" is "a.csv"
      filter "b" {
        x is 1
      }
      "a".bogus to "b"
    `);
    expect(badPort.ok).toBe(false);
    if (!badPort.ok) {
      expect(badPort.errors[0].message).toContain("Неизвестный выходной порт");
    }

    // Connecting from node with no outputs (object_type)
    const noOut = compileDslToGraph(`
      source "a" is "a.csv"
      object_type "Customer" {
        pk: id
      }
      filter "b" {
        id is 1
      }
      "a" to "Customer"
      "Customer" to "b"
    `);
    expect(noOut.ok).toBe(false);
    if (!noOut.ok) {
      expect(noOut.errors[0].message).toContain("не имеет выходных портов");
    }

    // Cycle detection
    const cycle = compileDslToGraph(`
      filter "a" { x is 1 }
      filter "b" { y is 2 }
      "a" to "b"
      "b" to "a"
    `);
    expect(cycle.ok).toBe(false);
    if (!cycle.ok) {
      expect(cycle.errors[0].message).toContain("цикл");
    }

    // Conflicting keep & drop in select
    const badSelect = compileDslToGraph(`
      select "s" {
        keep: a
        drop: b
      }
    `);
    expect(badSelect.ok).toBe(false);
    if (!badSelect.ok) {
      expect(badSelect.errors[0].message).toContain("keep и drop");
    }

    // Invalid cast type & join type
    const badEnums = compileDslToGraph(`
      cast "c" {
        a: FLOAT128
      }
      join "j" {
        type: CROSS
      }
    `);
    expect(badEnums.ok).toBe(false);
    if (!badEnums.ok) {
      expect(badEnums.errors).toHaveLength(2);
    }
  });

  it("round-trips all 22 node types (DSL -> Graph -> DSL -> Graph) cleanly and passes SerializedGraphSchema", () => {
    const fullDsl = `
      source "customers" is "customers.csv"
      source "orders" is "orders.csv"
      source "leads" is "leads.csv"

      select "clean_customers" {
        keep: customer_id, full_name, email, city
        rename: full_name to name, city to location
      }

      select "drop_cols" {
        drop: temp_col
      }

      cast "typed_orders" {
        amount: DOUBLE
        order_date: DATE!
      }

      filter "paid_orders" {
        status is "paid"
        and amount >= 100
        or city ilike "Ber%"
      }

      formula "enriched_orders" {
        tax: "amount" * 0.2
        tier: CASE WHEN "amount" > 1000 THEN 'VIP' ELSE 'STD' END
      }

      clean "norm_customers" {
        name: trim, collapse_spaces, title, coalesce("Unknown")
        location: trim, upper
      }

      deduplicate "unique_customers" {
        by: customer_id
        order: name DESC
      }

      aggregate "customer_stats" {
        by: customer_id, city
        total_spent: SUM(amount)
        orders_count: COUNT(*)
        unique_statuses: COUNT_DISTINCT(status)
      }

      join "customer_orders" {
        type: LEFT
        on: customer_id is customer_id, location is city
        suffix: "_ord"
      }

      union "all_contacts" {
        distinct: true
      }

      fuzzy "matched_leads" {
        on: name ~= lead_name
        algo: jaro_winkler
        threshold: 0.85
        best_only: true
        suffix: "_r"
      }

      window "ranked_orders" {
        partition: customer_id
        order: order_date ASC, amount DESC
        rn: ROW_NUMBER()
        prev_amount: LAG(amount, 1)
        running_total: CUMULATIVE_SUM(amount)
        ma_3: MOVING_AVG(amount, 3)
      }

      pivot "sales_by_segment" {
        on: segment
        value: amount
        agg: SUM
        by: city
      }

      unpivot "melted_quarters" {
        columns: q1, q2, q3, q4
        name: "quarter"
        value: "revenue"
        cast_varchar: true
      }

      json "parsed_payload" {
        user_name: extract(payload, "$.user.name")
        tag: unnest(tags)
        flatten(meta_struct)
      }

      timeseries "hourly_metrics" {
        op: resample
        time: order_date
        values: amount, tax
        partition: city
        interval: "1 hour"
        agg: AVG
        window: 5
      }

      geo "berlin_nearby" {
        op: radius_filter
        lat: latitude
        lon: longitude
        ref: (52.52, 13.405)
        radius: 50
        alias: "dist_km"
      }

      geo "berlin_bbox" {
        op: bbox_filter
        lat: latitude
        lon: longitude
        bbox: (52..53, 13..14)
      }

      health_check "quality" {
        customer_id is not null
        order_id is unique
        email matches "^[^@]+@[^@]+\\\\.[^@]+$"
        amount is between 0 and 50000
        min_check is at least 10
        max_check is at most 999
        status is one of ["paid", "pending", "refunded"]
      }

      custom_sql "custom_query" {
        """
        SELECT * FROM {{input}}
        """
      }

      custom_js "custom_script" {
        """
        return rows.filter((r) => r.amount > 100);
        """
      }

      object_type "Customer" {
        pk: customer_id
        title: name
        properties: email, location
        link placed_by: country_id to "Country"
      }

      link_type "has_tag" {
        from: "Customer".customer_id
        to: "Tag".tag_id
      }

      "customers" to "clean_customers" to "norm_customers" to "unique_customers"
      "orders" to "typed_orders" to "paid_orders" to "quality"
      "quality".valid to "enriched_orders"
      "quality".quarantine to "drop_cols"
      "unique_customers" to "customer_orders".left
      "enriched_orders" to "customer_orders".right
      "unique_customers" to "matched_leads".left
      "leads" to "matched_leads".right
      "customers" to "all_contacts".left
      "leads" to "all_contacts".right
      "enriched_orders" to "customer_stats"
      "enriched_orders" to "ranked_orders"
      "enriched_orders" to "sales_by_segment"
      "enriched_orders" to "melted_quarters"
      "enriched_orders" to "parsed_payload"
      "enriched_orders" to "hourly_metrics"
      "enriched_orders" to "berlin_nearby"
      "enriched_orders" to "berlin_bbox"
      "enriched_orders" to "custom_query"
      "enriched_orders" to "custom_script"
      "unique_customers" to "Customer"
      "parsed_payload" to "has_tag"
    `;

    const first = compileDslToGraph(fullDsl);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Validate with SerializedGraphSchema
    const schemaCheck = SerializedGraphSchema.safeParse(
      serializeGraph(first.nodes, first.edges),
    );
    expect(schemaCheck.success).toBe(true);

    // Serialize back to DSL
    const serializedDsl = serializeGraphToDsl(first.nodes, first.edges);
    expect(serializedDsl).toContain('source "customers" is "customers.csv"');
    expect(serializedDsl).toContain('"quality".valid to "enriched_orders"');
    expect(serializedDsl).toContain('"unique_customers" to "customer_orders".left');

    // Recompile serialized DSL and verify semantic equality
    const second = compileDslToGraph(serializedDsl);
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    expect(normalizeGraphForComparison(second.nodes, second.edges)).toEqual(
      normalizeGraphForComparison(first.nodes, first.edges),
    );
  });

  it("serializes nodes in topological order and disambiguates duplicate canvas labels", () => {
    const nodes: Node<PipelineNodeData>[] = [
      {
        id: "filter-2",
        type: "filter",
        position: { x: 400, y: 0 },
        data: {
          kind: "filter",
          label: "Filter",
          combinator: "AND",
          conditions: [{ id: "c2", column: "amount", operator: ">", value: "10" }],
        },
      },
      {
        id: "filter-1",
        type: "filter",
        position: { x: 200, y: 0 },
        data: {
          kind: "filter",
          label: "Filter",
          combinator: "AND",
          conditions: [{ id: "c1", column: "status", operator: "=", value: "paid" }],
        },
      },
      {
        id: "src-1",
        type: "source",
        position: { x: 0, y: 0 },
        data: { kind: "source", label: "orders.csv", fileName: "orders.csv" },
      },
    ];
    const edges = [
      {
        id: "e1",
        source: "src-1",
        target: "filter-1",
        sourceHandle: "out",
        targetHandle: "in",
      },
      {
        id: "e2",
        source: "filter-1",
        target: "filter-2",
        sourceHandle: "out",
        targetHandle: "in",
      },
    ];

    const dsl = serializeGraphToDsl(nodes, edges);

    // Topological order: source before filter-1 before filter-2
    const srcIdx = dsl.indexOf('source "orders.csv"');
    const f1Idx = dsl.indexOf('filter "Filter"');
    const f2Idx = dsl.indexOf('filter "Filter (2)"');
    expect(srcIdx).toBeGreaterThanOrEqual(0);
    expect(f1Idx).toBeGreaterThan(srcIdx);
    expect(f2Idx).toBeGreaterThan(f1Idx);

    // Chain collapsed cleanly
    expect(dsl).toContain('"orders.csv" to "Filter" to "Filter (2)"');

    // Must recompile without duplicate name errors
    const recompiled = compileDslToGraph(dsl);
    expect(recompiled.ok).toBe(true);
  });

  it("supports node colors via HEX and named presets across all node types, preserves 'color' columns, and round-trips", () => {
    const dsl = `
      define my_flt(min = 10) {
        filter "step" {
          amount >= $min
        }
      }

      source "orders" is "orders.csv" color "#38bdf8"
      source "customers" is "customers.csv" {
        color: purple
      }

      filter "paid" {
        color: green
        color is "red"
        and amount >= 100
      }

      cast "typed" {
        color: #f59e0b
        color: VARCHAR
        amount: DOUBLE
      }

      clean "cleaned" {
        color: pink
        color: trim, upper
      }

      custom_sql "sql_node" {
        color: red
        """
        SELECT * FROM {{input}}
        """
      }

      use my_flt "custom_a" color "#10b981"
      use my_flt "custom_b" {
        color: amber
        min: 50
      }

      "orders" to "typed" to "paid" to "cleaned" to "sql_node"
      "orders" to "custom_a"
      "orders" to "custom_b"
    `;

    const compiled = compileDslToGraph(dsl);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const colorOf = (id: string) =>
      compiled.nodes.find((n) => n.id === id)?.data.color;

    expect(colorOf("orders")).toBe("#38bdf8");
    expect(colorOf("customers")).toBe("#8b5cf6");
    expect(colorOf("paid")).toBe("#10b981");
    expect(colorOf("typed")).toBe("#f59e0b");
    expect(colorOf("cleaned")).toBe("#ec4899");
    expect(colorOf("sql_node")).toBe("#ef4444");
    expect(colorOf("custom_a")).toBe("#10b981");
    expect(colorOf("custom_b")).toBe("#f59e0b");

    // Verify CSV columns named "color" were NOT eaten by node color attribute
    const paidNode = compiled.nodes.find((n) => n.id === "paid");
    if (paidNode?.data.kind === "filter") {
      expect(paidNode.data.conditions[0]).toMatchObject({
        column: "color",
        operator: "=",
        value: "red",
      });
    }
    const typedNode = compiled.nodes.find((n) => n.id === "typed");
    if (typedNode?.data.kind === "cast") {
      expect(typedNode.data.casts[0]).toMatchObject({
        column: "color",
        type: "VARCHAR",
      });
    }
    const cleanedNode = compiled.nodes.find((n) => n.id === "cleaned");
    if (cleanedNode?.data.kind === "clean") {
      expect(cleanedNode.data.rules[0]).toMatchObject({
        column: "color",
        trim: true,
        caseTransform: "upper",
      });
    }

    // Round-trip preserves colors
    const serialized = serializeGraphToDsl(compiled.nodes, compiled.edges);
    expect(serialized).toContain('source "orders" is "orders.csv" color "#38bdf8"');
    expect(serialized).toContain('color: "#10b981"');
    expect(serialized).toContain('use "my_flt" "custom_a" color "#10b981"');

    const recompiled = compileDslToGraph(serialized);
    expect(recompiled.ok).toBe(true);
    if (!recompiled.ok) return;
    expect(normalizeGraphForComparison(recompiled.nodes, recompiled.edges)).toEqual(
      normalizeGraphForComparison(compiled.nodes, compiled.edges),
    );

    // Invalid color produces a semantic error
    const invalid = compileDslToGraph(`
      filter "bad_color" {
        color: "not_a_color"
        status is "paid"
      }
    `);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors[0].message).toContain("недопустимый цвет");
    }
  });
});
