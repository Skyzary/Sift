import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OntologyService } from "@/services/ontology-service";
import { PipelineService } from "@/services/pipeline-service";
import type { AuditLogEntry, ManualLinkRecord } from "@/storage/project-db";
import type { GraphEdge, GraphNode } from "../types";
import { TestDuck } from "./duck";

describe("PR H: Ontology layer & Explorer service", () => {
  let duck: TestDuck;
  let customersCsv: string;
  let ordersCsv: string;
  let tagsRelCsv: string;
  let tagsCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    customersCsv = resolve(process.cwd(), "samples/customers.csv");
    ordersCsv = resolve(process.cwd(), "samples/orders.csv");
    tagsRelCsv = resolve(process.cwd(), "samples/customer_tags.csv");
    tagsCsv = duck.writeCsv(
      "tags.csv",
      ["tag_id,label", "T_VIP,VIP Client", "T_BETA,Beta Tester"].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  it("builds ontology views, searches objects, merges audit overrides, and executes Search Around", async () => {
    const adapter = {
      query: <T = Record<string, unknown>>(sql: string) => duck.query<T>(sql),
      registerFileText: async () => {},
      copyFileToBuffer: async () => new Uint8Array(),
      dropFile: async () => {},
    };

    const auditLogs: AuditLogEntry[] = [
      {
        id: 1,
        timestamp: 1000,
        actionType: "edit_property",
        typeName: "Customer",
        primaryKey: "C001",
        property: "city",
        oldValue: "Berlin",
        newValue: "Zurich",
      },
    ];
    const manualLinks: ManualLinkRecord[] = [];

    const pipelineService = new PipelineService(adapter);
    const ontologyService = new OntologyService(adapter, pipelineService, {
      getAuditLogsForType: async (typeName) =>
        auditLogs.filter((l) => l.typeName === typeName),
      getManualLinksFor: async (typeName, pk) =>
        manualLinks.filter(
          (l) =>
            (l.sourceType === typeName && l.sourcePk === pk) ||
            (l.targetType === typeName && l.targetPk === pk),
        ),
    });

    const nodes: GraphNode[] = [
      { id: "sc", data: { kind: "source", label: "customers", fileName: customersCsv } },
      { id: "so", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      { id: "st", data: { kind: "source", label: "tags", fileName: tagsCsv } },
      { id: "sr", data: { kind: "source", label: "rel", fileName: tagsRelCsv } },
      {
        id: "ot_cust",
        data: {
          kind: "objectType",
          label: "Customer",
          name: "Customer",
          primaryKey: "customer_id",
          titleColumn: "full_name",
          properties: ["email", "city", "segment"],
          links: [],
        },
      },
      {
        id: "ot_ord",
        data: {
          kind: "objectType",
          label: "Order",
          name: "Order",
          primaryKey: "order_id",
          titleColumn: "order_id",
          properties: ["amount", "status"],
          links: [
            {
              id: "l1",
              name: "placed_by",
              foreignKey: "customer_id",
              targetObjectType: "Customer",
            },
          ],
        },
      },
      {
        id: "ot_tag",
        data: {
          kind: "objectType",
          label: "Tag",
          name: "Tag",
          primaryKey: "tag_id",
          titleColumn: "label",
          properties: [],
          links: [],
        },
      },
      {
        id: "lt_ct",
        data: {
          kind: "linkType",
          label: "has_tag",
          name: "has_tag",
          sourceObjectType: "Customer",
          sourceKey: "customer_id",
          targetObjectType: "Tag",
          targetKey: "tag_id",
        },
      },
    ];

    const edges: GraphEdge[] = [
      { source: "sc", target: "ot_cust" },
      { source: "so", target: "ot_ord" },
      { source: "st", target: "ot_tag" },
      { source: "sr", target: "lt_ct" },
    ];

    const built = await ontologyService.build(nodes, edges);
    expect(built.objectTypes.map((o) => o.name)).toEqual([
      "Customer",
      "Order",
      "Tag",
    ]);

    const aliceHits = await ontologyService.searchObjects("Customer", "alice");
    expect(aliceHits).toHaveLength(1);
    expect(aliceHits[0].primaryKey).toBe("C001");
    expect(aliceHits[0].properties.city).toBe("Zurich");

    const aroundAlice = await ontologyService.searchAround("Customer", "C001");
    const orderGroup = aroundAlice.find((g) => g.typeName === "Order");
    expect(orderGroup?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "O1001",
      "O1002",
    ]);

    const tagGroup = aroundAlice.find((g) => g.typeName === "Tag");
    expect(tagGroup?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "T_BETA",
      "T_VIP",
    ]);

    const aroundOrder = await ontologyService.searchAround("Order", "O1001");
    const custGroup = aroundOrder.find((g) => g.typeName === "Customer");
    expect(custGroup?.objects[0].primaryKey).toBe("C001");
  });
});
