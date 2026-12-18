import { describe, expect, it } from "vitest";
import { parseDsl } from "../parser";

describe("Sift DSL parser", () => {
  it("parses empty input and comment-only input", () => {
    const empty = parseDsl("   \n\n  ");
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.ast.statements).toEqual([]);
    }

    const comments = parseDsl("// top comment\n  // indented comment\n");
    expect(comments.ok).toBe(true);
    if (comments.ok) {
      expect(comments.ast.statements).toEqual([]);
    }
  });

  it("parses all 22 node types and topology chains from specification", () => {
    const dsl = `
      // Sources
      source "customers" is "customers.csv"
      source orders is "orders.csv"

      select "clean_customers" {
        keep: customer_id, full_name, email, city // keep only needed
        rename: full_name to name, city to location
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
        city: trim, upper
      }

      deduplicate "unique_customers" {
        by: customer_id
        order: order_date DESC
      }

      aggregate "customer_stats" {
        by: customer_id, city
        total_spent: SUM(amount)
        orders_count: COUNT(*)
        unique_statuses: COUNT_DISTINCT(status)
      }

      join "customer_orders" {
        type: LEFT // INNER | LEFT | RIGHT | FULL | SEMI | ANTI
        on: customer_id is customer_id, city is location
        suffix: "_ord"
      }

      union "all_users" {
        distinct: true
      }

      fuzzy "matched_leads" {
        on: full_name ~= lead_name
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
        bbox: (52.0..53.0, 13.0..14.0)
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
        WHERE amount > 0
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
        properties: email, city, segment
        link placed_by: country_id to "Country"
      }

      link_type "has_tag" {
        from: "Customer".customer_id
        to: "Tag".tag_id
      }

      "orders" to "typed_orders" to "paid_orders" to "quality"
      "quality".valid to "enriched_orders"
      "customers" to "customer_orders".left
      "enriched_orders" to "customer_orders".right
    `;

    const res = parseDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const nodeDecls = res.ast.statements.filter((s) => s.type === "NodeDecl");
    const edgeChains = res.ast.statements.filter((s) => s.type === "EdgeChain");

    expect(nodeDecls).toHaveLength(24);
    expect(edgeChains).toHaveLength(4);

    // Check dedented custom_sql
    const sqlDecl = nodeDecls.find((n) => n.kind === "customSql");
    expect(sqlDecl?.kind).toBe("customSql");
    if (sqlDecl?.kind === "customSql") {
      expect(sqlDecl.sql).toBe("SELECT * FROM {{input}}\nWHERE amount > 0");
    }

    // Check geo bbox
    const bboxDecl = nodeDecls.find(
      (n) => n.kind === "geo" && n.ref.name === "berlin_bbox",
    );
    expect(bboxDecl).toBeDefined();
    if (bboxDecl?.kind === "geo") {
      expect(bboxDecl.entries).toContainEqual(
        expect.objectContaining({
          kind: "bbox",
          minLat: 52,
          maxLat: 53,
          minLon: 13,
          maxLon: 14,
        }),
      );
    }

    // Check edge chain endpoints and ports
    expect(edgeChains[0].endpoints.map((e) => e.ref.name)).toEqual([
      "orders",
      "typed_orders",
      "paid_orders",
      "quality",
    ]);
    expect(edgeChains[1].endpoints[0].port).toBe("valid");
    expect(edgeChains[2].endpoints[1].port).toBe("left");
    expect(edgeChains[3].endpoints[1].port).toBe("right");
  });

  it("allows keywords (to, is, and, or, between) as column names and quoted names", () => {
    const dsl = `
      select kw_cols {
        keep: to, is, and, or, between, "quoted col"
        rename: "to" to dest, between to span
      }

      filter kw_filter {
        is is "yes" and to != "no" or between >= 5
        and and is not null
        or or is null
      }

      health_check kw_hc {
        between is between 1 and 10
        is not null
        to unique
        or matches "^a+$"
        and at least 0
        "from" at most 99
        "is" one of ["a", "b"]
      }
    `;

    const res = parseDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const selectDecl = res.ast.statements[0];
    expect(selectDecl.type).toBe("NodeDecl");
    if (selectDecl.type === "NodeDecl" && selectDecl.kind === "select") {
      expect(selectDecl.entries[0]).toMatchObject({
        kind: "keep",
        columns: ["to", "is", "and", "or", "between", "quoted col"],
      });
    }

    const filterDecl = res.ast.statements[1];
    if (filterDecl.type === "NodeDecl" && filterDecl.kind === "filter") {
      expect(filterDecl.conditions).toHaveLength(5);
      expect(filterDecl.conditions.map((c) => c.column)).toEqual([
        "is",
        "to",
        "between",
        "and",
        "or",
      ]);
      expect(filterDecl.conditions.map((c) => c.operator)).toEqual([
        "=",
        "!=",
        ">=",
        "IS NOT NULL",
        "IS NULL",
      ]);
      expect(filterDecl.conditions.map((c) => c.combinator)).toEqual([
        null,
        "AND",
        "OR",
        "AND",
        "OR",
      ]);
    }

    const hcDecl = res.ast.statements[2];
    if (hcDecl.type === "NodeDecl" && hcDecl.kind === "healthCheck") {
      expect(hcDecl.rules).toHaveLength(7);
      expect(hcDecl.rules.map((r) => r.column)).toEqual([
        "between",
        "is",
        "to",
        "or",
        "and",
        "from",
        "is",
      ]);
    }
  });

  it("supports 'to be' operator (and 'to be not', 'to be null', 'to be not null') in filter", () => {
    const dsl = `
      filter "to_be_filter" {
        status to be "paid"
        and region to be not "test"
        or deleted_at to be null
        and email to be not null
        and to to be "dest"
      }
    `;
    const res = parseDsl(dsl);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const filterDecl = res.ast.statements[0];
    expect(filterDecl.type).toBe("NodeDecl");
    if (filterDecl.type === "NodeDecl" && filterDecl.kind === "filter") {
      expect(filterDecl.conditions).toHaveLength(5);
      expect(
        filterDecl.conditions.map((c) => ({
          column: c.column,
          operator: c.operator,
          value: c.value,
          combinator: c.combinator,
        })),
      ).toEqual([
        { column: "status", operator: "=", value: "paid", combinator: null },
        { column: "region", operator: "!=", value: "test", combinator: "AND" },
        { column: "deleted_at", operator: "IS NULL", value: "", combinator: "OR" },
        { column: "email", operator: "IS NOT NULL", value: "", combinator: "AND" },
        { column: "to", operator: "=", value: "dest", combinator: "AND" },
      ]);
    }
  });

  it("reports structured syntax errors with exact line and column", () => {
    const badDsl = `
source "orders" is "orders.csv"
filter "broken" {
  amount === 100
}
    `;
    const res = parseDsl(badDsl);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0].line).toBe(4);
      expect(res.errors[0].column).toBeGreaterThan(1);
      expect(res.errors[0].message.length).toBeGreaterThan(0);
    }
  });
});
