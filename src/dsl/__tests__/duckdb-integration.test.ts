import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestDuck } from "@/engine/__tests__/duck";
import { compileDslToGraph } from "../compiler";
import { serializeGraphToDsl } from "../serializer";

describe("Sift DSL end-to-end execution in DuckDB", () => {
  let duck: TestDuck;
  let customersCsv: string;
  let ordersCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    customersCsv = duck.writeCsv(
      "customers.csv",
      [
        "customer_id,full_name,email,city",
        "1,  alice   smith ,alice@example.com,berlin",
        "2,  bob jones ,bob@example.com,munich",
        "3,  charlie ,bad-email,berlin",
      ].join("\n"),
    );
    ordersCsv = duck.writeCsv(
      "orders.csv",
      [
        "order_id,customer_id,amount,status,order_date",
        "101,1,250.5,paid,2026-01-10",
        "102,1,1200,paid,2026-01-15",
        "103,2,50,paid,2026-01-16",
        "104,2,300,refunded,2026-01-18",
        "105,3,-20,paid,2026-01-20",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("compiles a full multi-branch DSL pipeline and executes it in DuckDB", async () => {
    const dsl = `
      source "customers" is "${customersCsv.replace(/\\/g, "\\\\")}"
      source "orders" is "${ordersCsv.replace(/\\/g, "\\\\")}"

      select "clean_customers" {
        keep: customer_id, full_name, city
        rename: full_name to name
      }

      clean "norm_customers" {
        name: trim, collapse_spaces, title
        city: trim, upper
      }

      cast "typed_orders" {
        amount: DOUBLE
        order_date: DATE!
      }

      health_check "quality" {
        order_id is unique
        amount is between 0 and 50000
        status is one of ["paid", "pending", "refunded"]
      }

      filter "paid_orders" {
        status is "paid"
        and amount >= 100
      }

      formula "enriched_orders" {
        tax: "amount" * 0.2
        tier: CASE WHEN "amount" > 1000 THEN 'VIP' ELSE 'STD' END
      }

      join "customer_orders" {
        type: INNER
        on: customer_id is customer_id
        suffix: "_ord"
      }

      aggregate "customer_stats" {
        by: name, city
        total_spent: SUM(amount)
        orders_count: COUNT(*)
      }

      "customers" to "clean_customers" to "norm_customers"
      "orders" to "typed_orders" to "quality"
      "quality".valid to "paid_orders" to "enriched_orders"
      "norm_customers" to "customer_orders".left
      "enriched_orders" to "customer_orders".right
      "customer_orders" to "customer_stats"
    `;

    const compiled = compileDslToGraph(dsl);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    // 1. Run aggregated pipeline
    const stats = await duck.runPipeline<{
      name: string;
      city: string;
      total_spent: number;
      orders_count: number | bigint;
    }>(compiled.nodes, compiled.edges, "customer_stats");

    expect(stats).toHaveLength(1);
    expect(stats[0].name).toBe("Alice Smith");
    expect(stats[0].city).toBe("BERLIN");
    expect(Number(stats[0].total_spent)).toBeCloseTo(1450.5, 5);
    expect(Number(stats[0].orders_count)).toBe(2);

    // 2. Inspect quarantine branch of health_check (order 105 has negative amount -20)
    const quarantined = await duck.runPipeline<{
      order_id: number | bigint;
      quarantine_reason: string;
    }>(compiled.nodes, compiled.edges, "quality", "quarantine");

    expect(quarantined).toHaveLength(1);
    expect(Number(quarantined[0].order_id)).toBe(105);
    expect(quarantined[0].quarantine_reason).toContain("amount: range");

    // 3. Round-trip Graph -> DSL -> Graph and verify identical DuckDB output
    const roundTrippedDsl = serializeGraphToDsl(compiled.nodes, compiled.edges);
    const recompiled = compileDslToGraph(roundTrippedDsl);
    expect(recompiled.ok).toBe(true);
    if (!recompiled.ok) return;

    const reStats = await duck.runPipeline<{
      name: string;
      city: string;
      total_spent: number;
      orders_count: number | bigint;
    }>(recompiled.nodes, recompiled.edges, "customer_stats");

    expect(reStats).toEqual(stats);
  });

  it("executes deduplicate, window, custom_sql, and geo nodes compiled from DSL", async () => {
    const eventsCsv = duck.writeCsv(
      "events.csv",
      [
        "id,user_id,amount,ts,lat,lon",
        "1,u1,100,2026-01-01,52.52,13.405",
        "1,u1,120,2026-01-02,52.52,13.405",
        "2,u1,200,2026-01-03,52.53,13.41",
        "3,u2,300,2026-01-04,48.1351,11.582",
      ].join("\n"),
    );

    const dsl = `
      source "events" is "${eventsCsv.replace(/\\/g, "\\\\")}"

      deduplicate "dedup_events" {
        by: id
        order: ts DESC
      }

      geo "berlin_only" {
        op: radius_filter
        lat: lat
        lon: lon
        ref: (52.52, 13.405)
        radius: 50
        alias: "dist_km"
      }

      window "ranked" {
        partition: user_id
        order: ts ASC
        rn: ROW_NUMBER()
        running: CUMULATIVE_SUM(amount)
      }

      custom_sql "final_sql" {
        """
        SELECT id, amount, rn, running FROM {{input}} ORDER BY id
        """
      }

      "events" to "dedup_events" to "berlin_only" to "ranked" to "final_sql"
    `;

    const compiled = compileDslToGraph(dsl);
    expect(compiled.ok).toBe(true);
    if (!compiled.ok) return;

    const rows = await duck.runPipeline<{
      id: number | bigint;
      amount: number | bigint;
      rn: number | bigint;
      running: number | bigint;
    }>(compiled.nodes, compiled.edges, "final_sql");

    expect(rows).toHaveLength(2);
    expect(Number(rows[0].id)).toBe(1);
    expect(Number(rows[0].amount)).toBe(120);
    expect(Number(rows[0].rn)).toBe(1);
    expect(Number(rows[0].running)).toBe(120);
    expect(Number(rows[1].id)).toBe(2);
    expect(Number(rows[1].amount)).toBe(200);
    expect(Number(rows[1].rn)).toBe(2);
    expect(Number(rows[1].running)).toBe(320);
  });
});
