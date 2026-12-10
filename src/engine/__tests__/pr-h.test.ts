import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ActionService } from "@/services/action-service";
import { OntologyService } from "@/services/ontology-service";
import { PipelineService } from "@/services/pipeline-service";
import type { AuditLogEntry, ManualLinkRecord } from "@/storage/project-db";
import { linkTypeNodeDef } from "../nodes/link-type";
import { objectTypeNodeDef } from "../nodes/object-type";
import type { GraphEdge, GraphNode } from "../types";
import { TestDuck } from "./duck";

describe("PR H: Ontology layer, Actions & Explorer service", () => {
  let duck: TestDuck;
  let customersCsv: string;
  let ordersCsv: string;
  let tagsRelCsv: string;
  let tagsCsv: string;
  let specialCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    customersCsv = resolve(process.cwd(), "samples/customers.csv");
    ordersCsv = resolve(process.cwd(), "samples/orders.csv");
    tagsRelCsv = resolve(process.cwd(), "samples/customer_tags.csv");
    tagsCsv = duck.writeCsv(
      "tags.csv",
      ["tag_id,label", "T_VIP,VIP Client", "T_BETA,Beta Tester"].join("\n"),
    );
    specialCsv = duck.writeCsv(
      "special.csv",
      [
        "id,name",
        "S1,100% legit",
        "S2,foo_bar",
        "S3,back\\slash",
        ",null_pk_row",
      ].join("\n"),
    );
  });

  afterAll(() => {
    duck.close();
  });

  function makeServices(
    auditLogs: AuditLogEntry[] = [],
    manualLinks: ManualLinkRecord[] = [],
  ) {
    const adapter = {
      query: <T = Record<string, unknown>>(sql: string) => duck.query<T>(sql),
      registerFileText: async () => {},
      copyFileToBuffer: async () => new Uint8Array([1, 2, 3]),
      dropFile: async () => {},
    };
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
    let nextId = auditLogs.length + 1;
    const actionService = new ActionService(ontologyService, {
      addAuditLog: async (entry) => {
        auditLogs.push({ ...entry, id: nextId++ });
      },
      addManualLink: async (link) => {
        manualLinks.push({ ...link, id: manualLinks.length + 1 });
      },
      getAuditLog: async (limit) =>
        [...auditLogs]
          .sort(
            (a, b) => b.timestamp - a.timestamp || (b.id ?? 0) - (a.id ?? 0),
          )
          .slice(0, limit),
    });
    return { adapter, pipelineService, ontologyService, actionService };
  }

  function baseGraph(): { nodes: GraphNode[]; edges: GraphEdge[] } {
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
    return { nodes, edges };
  }

  it("builds ontology views, searches objects, merges audit overrides, and executes Search Around", async () => {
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
    const manualLinks: ManualLinkRecord[] = [
      {
        id: 1,
        linkName: "referred",
        sourceType: "Customer",
        sourcePk: "C001",
        targetType: "Customer",
        targetPk: "C002",
      },
      {
        id: 2,
        linkName: "referred",
        sourceType: "Customer",
        sourcePk: "C001",
        targetType: "Customer",
        targetPk: "C003",
      },
    ];

    const { ontologyService } = makeServices(auditLogs, manualLinks);
    const { nodes, edges } = baseGraph();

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

    // Manual links should be grouped by (linkName, targetType)
    const referredGroups = aroundAlice.filter((g) => g.linkName === "referred");
    expect(referredGroups).toHaveLength(1);
    expect(referredGroups[0].objects.map((o) => o.primaryKey).sort()).toEqual([
      "C002",
      "C003",
    ]);

    const aroundOrder = await ontologyService.searchAround("Order", "O1001");
    const custGroup = aroundOrder.find((g) => g.typeName === "Customer");
    expect(custGroup?.objects[0].primaryKey).toBe("C001");
  });

  it("searchObjects respects titleColumn overrides, escapes LIKE characters, and handles edge-case limits", async () => {
    const auditLogs: AuditLogEntry[] = [
      {
        id: 1,
        timestamp: 1000,
        actionType: "edit_property",
        typeName: "Customer",
        primaryKey: "C001",
        property: "full_name",
        oldValue: "Alice Novak",
        newValue: "Zoe Renamed",
      },
    ];
    const { ontologyService } = makeServices(auditLogs);
    const { nodes, edges } = baseGraph();
    nodes.push(
      { id: "ss", data: { kind: "source", label: "special", fileName: specialCsv } },
      {
        id: "ot_spec",
        data: {
          kind: "objectType",
          label: "Special",
          name: "Special",
          primaryKey: "id",
          titleColumn: "name",
          properties: [],
          links: [],
        },
      },
    );
    edges.push({ source: "ss", target: "ot_spec" });

    await ontologyService.build(nodes, edges);

    // Renamed title should be found by new title and NOT by old title
    const byNew = await ontologyService.searchObjects("Customer", "Zoe Renamed");
    expect(byNew.map((o) => o.primaryKey)).toEqual(["C001"]);
    const byOld = await ontologyService.searchObjects("Customer", "Alice");
    expect(byOld).toHaveLength(0);

    // LIKE special characters (%, _, \) and NULL PK exclusion
    const allSpecial = await ontologyService.searchObjects("Special", "");
    expect(allSpecial.map((o) => o.primaryKey).sort()).toEqual(["S1", "S2", "S3"]);

    const pct = await ontologyService.searchObjects("Special", "100%");
    expect(pct.map((o) => o.primaryKey)).toEqual(["S1"]);

    const under = await ontologyService.searchObjects("Special", "foo_bar");
    expect(under.map((o) => o.primaryKey)).toEqual(["S2"]);

    const slash = await ontologyService.searchObjects("Special", "back\\slash");
    expect(slash.map((o) => o.primaryKey)).toEqual(["S3"]);

    // Edge-case limits: NaN, 0, Infinity
    const nanLimit = await ontologyService.searchObjects("Customer", "", Number.NaN);
    expect(nanLimit.length).toBeGreaterThan(0);
    const zeroLimit = await ontologyService.searchObjects("Customer", "", 0);
    expect(zeroLimit).toHaveLength(1);
    const infLimit = await ontologyService.searchObjects("Customer", "", Number.POSITIVE_INFINITY);
    expect(infLimit.length).toBeGreaterThan(0);
  });

  it("handles non-ASCII ObjectType names without view collisions and clears stale state on build error", async () => {
    const { ontologyService } = makeServices();
    const nodes: GraphNode[] = [
      { id: "sc", data: { kind: "source", label: "customers", fileName: customersCsv } },
      { id: "so", data: { kind: "source", label: "orders", fileName: ordersCsv } },
      {
        id: "ot_ru1",
        data: {
          kind: "objectType",
          label: "Заказ 1",
          name: "Заказ 1",
          primaryKey: "customer_id",
          titleColumn: "full_name",
          properties: [],
          links: [],
        },
      },
      {
        id: "ot_ru2",
        data: {
          kind: "objectType",
          label: "Заказ 2",
          name: "Заказ 2",
          primaryKey: "order_id",
          titleColumn: "order_id",
          properties: [],
          links: [],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "sc", target: "ot_ru1" },
      { source: "so", target: "ot_ru2" },
    ];

    const built = await ontologyService.build(nodes, edges);
    expect(built.objectTypes).toHaveLength(2);
    expect(built.objectTypes[0].viewName).not.toBe(built.objectTypes[1].viewName);

    // Now trigger a build error (unconfigured node) and verify stale state is cleared
    await expect(
      ontologyService.build(
        [
          ...nodes,
          {
            id: "ot_bad",
            data: {
              kind: "objectType",
              label: "Broken",
              name: "",
              primaryKey: "",
              titleColumn: "",
              properties: [],
              links: [],
            },
          },
        ],
        [...edges, { source: "sc", target: "ot_bad" }],
      ),
    ).rejects.toThrow();

    expect(ontologyService.getObjectTypes()).toEqual([]);
  });

  it("ActionService validates editProperty, blocks PK edits, validates createLink, and returns audit log", async () => {
    const auditLogs: AuditLogEntry[] = [];
    const manualLinks: ManualLinkRecord[] = [];
    const { ontologyService, actionService } = makeServices(auditLogs, manualLinks);
    const { nodes, edges } = baseGraph();
    await ontologyService.build(nodes, edges);

    // Zod validation error
    await expect(
      actionService.editProperty({
        typeName: "",
        primaryKey: "C001",
        property: "city",
        newValue: "Paris",
      }),
    ).rejects.toThrow("Укажите тип объекта");

    // Blocking PK edit
    await expect(
      actionService.editProperty({
        typeName: "Customer",
        primaryKey: "C001",
        property: "customer_id",
        newValue: "C999",
      }),
    ).rejects.toThrow("Primary Key");

    // Missing object
    await expect(
      actionService.editProperty({
        typeName: "Customer",
        primaryKey: "NON_EXISTENT",
        property: "city",
        newValue: "Paris",
      }),
    ).rejects.toThrow("не найден");

    // Unknown property
    await expect(
      actionService.editProperty({
        typeName: "Customer",
        primaryKey: "C001",
        property: "nonexistent_prop",
        newValue: "x",
      }),
    ).rejects.toThrow("отсутствует");

    // Valid editProperty
    await actionService.editProperty({
      typeName: "Customer",
      primaryKey: "C001",
      property: "city",
      newValue: "Paris",
    });
    const updated = await ontologyService.getObject("Customer", "C001");
    expect(updated?.properties.city).toBe("Paris");

    // createLink validation: missing target object
    await expect(
      actionService.createLink({
        linkName: "knows",
        sourceType: "Customer",
        sourcePk: "C001",
        targetType: "Customer",
        targetPk: "NO_SUCH_PK",
      }),
    ).rejects.toThrow("не найден");

    // Valid createLink
    await actionService.createLink({
      linkName: "knows",
      sourceType: "Customer",
      sourcePk: "C001",
      targetType: "Customer",
      targetPk: "C002",
    });
    expect(manualLinks).toHaveLength(1);

    const log = await actionService.getAuditLog();
    expect(log).toHaveLength(2);
    expect(log[0].actionType).toBe("create_link");
    expect(log[1].actionType).toBe("edit_property");
  });

  it("exportOntologyDuckDb detects table name collisions and detaches/drops on error", async () => {
    const queries: string[] = [];
    const dropFile = vi.fn(async () => {});
    const mockDuck = {
      query: async <T = Record<string, unknown>>(sql: string): Promise<T[]> => {
        queries.push(sql);
        if (sql.startsWith("CREATE TABLE")) {
          throw new Error("Simulated CREATE TABLE failure");
        }
        return duck.query<T>(sql);
      },
      registerFileText: async () => {},
      copyFileToBuffer: async () => new Uint8Array([1, 2, 3]),
      dropFile,
    };

    const pipelineService = new PipelineService(mockDuck);
    const ontologyService = new OntologyService(mockDuck, pipelineService);
    const { nodes, edges } = baseGraph();

    await expect(
      ontologyService.exportOntologyDuckDb(nodes, edges),
    ).rejects.toThrow("Simulated CREATE TABLE failure");

    expect(queries.some((q) => q.startsWith("DETACH IF EXISTS"))).toBe(true);
    expect(dropFile).toHaveBeenCalledTimes(1);

    // Table name collision between ObjectType and LinkType
    const collidingNodes: GraphNode[] = nodes.map((n) =>
      n.id === "lt_ct" && n.data.kind === "linkType"
        ? { ...n, data: { ...n.data, name: "Customer" } }
        : n,
    );
    await expect(
      ontologyService.exportOntologyDuckDb(collidingNodes, edges),
    ).rejects.toThrow("Конфликт имени таблицы");
  });

  it("validates objectTypeNodeDef and linkTypeNodeDef compile errors", () => {
    expect(() =>
      objectTypeNodeDef.compile(objectTypeNodeDef.createData(), {
        nodeId: "n1",
        cteName: "cte_1",
        inputs: { in: "src" },
        inputColumns: {},
      }),
    ).toThrow("Object Type");

    expect(() =>
      linkTypeNodeDef.compile(linkTypeNodeDef.createData(), {
        nodeId: "n2",
        cteName: "cte_2",
        inputs: { in: "src" },
        inputColumns: {},
      }),
    ).toThrow("заполните имя связи");
  });
});
