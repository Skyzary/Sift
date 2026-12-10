import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ObjectInstance,
  OntologyService,
  type SearchAroundGroup,
} from "@/services/ontology-service";
import { PipelineService } from "@/services/pipeline-service";
import type {
  AuditLogEntry,
  ManualLinkRecord,
  ProjectStorage,
} from "@/storage/project-db";
import type { GraphEdge, GraphNode } from "../types";
import { TestDuck } from "./duck";

const mockSearchAround = vi.fn();
const mockGetObject = vi.fn();
const mockReset = vi.fn();

vi.mock("@/services", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services")>();
  return {
    ...actual,
    getOntologyService: () => ({
      searchAround: mockSearchAround,
      getObject: mockGetObject,
      reset: mockReset,
    }),
    getActionService: () => ({
      getAuditLog: vi.fn().mockResolvedValue([]),
    }),
  };
});

import { useOntologyStore } from "@/store/use-ontology-store";

describe("Smart Search Around (OntologyService)", () => {
  let duck: TestDuck;
  let customersCsv: string;
  let ordersCsv: string;

  beforeAll(async () => {
    duck = await TestDuck.create();
    customersCsv = duck.writeCsv(
      "smart_customers.csv",
      "customer_id,name,city\nC1,Alice,Berlin\nC2,Bob,Munich\nC3,Carol,Berlin\nC4,Dave,\n",
    );
    ordersCsv = duck.writeCsv(
      "smart_orders.csv",
      "order_id,customer_id,status,amount\nO1,C1,paid,50\nO2,C1,pending,150\nO3,C1,paid,250\nO4,C1,cancelled,\n",
    );
  });

  afterAll(async () => {
    await duck.close();
  });

  function makeService(
    auditLogs: AuditLogEntry[] = [],
    manualLinks: ManualLinkRecord[] = [],
  ) {
    const storage: ProjectStorage = {
      loadDatasets: async () => [],
      saveDatasets: async () => {},
      loadGraph: async () => null,
      saveGraph: async () => {},
      appendAuditLog: async () => 1,
      getAuditLogs: async () => auditLogs,
      getAuditLogsForType: async (typeName) =>
        auditLogs.filter((l) => l.typeName === typeName),
      addManualLink: async () => 1,
      getManualLinksFor: async (typeName, pk) =>
        manualLinks.filter(
          (l) =>
            (l.sourceType === typeName && l.sourcePk === pk) ||
            (l.targetType === typeName && l.targetPk === pk),
        ),
      getAllManualLinks: async () => manualLinks,
      clearAll: async () => {},
    };
    const pipeline = new PipelineService(duck);
    return new OntologyService(duck, pipeline, storage);
  }

  function makeGraph(): { nodes: GraphNode[]; edges: GraphEdge[] } {
    const nodes: GraphNode[] = [
      {
        id: "sc",
        data: {
          kind: "source",
          label: "Customers",
          fileName: customersCsv,
        },
      },
      {
        id: "so",
        data: {
          kind: "source",
          label: "Orders",
          fileName: ordersCsv,
        },
      },
      {
        id: "ot_cust",
        data: {
          kind: "objectType",
          label: "Customer",
          name: "Customer",
          primaryKey: "customer_id",
          titleColumn: "name",
          properties: ["customer_id", "name", "city"],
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
          properties: ["order_id", "customer_id", "status", "amount"],
          links: [
            {
              name: "placed_by",
              targetObjectType: "Customer",
              foreignKey: "customer_id",
            },
          ],
        },
      },
    ];
    const edges: GraphEdge[] = [
      { source: "sc", target: "ot_cust" },
      { source: "so", target: "ot_ord" },
    ];
    return { nodes, edges };
  }

  it("filters by query, slices by limit, and reports accurate totalCount", async () => {
    const manualLinks: ManualLinkRecord[] = [
      {
        id: 1,
        linkName: "knows",
        sourceType: "Customer",
        sourcePk: "C1",
        targetType: "Customer",
        targetPk: "C2",
      },
      {
        id: 2,
        linkName: "knows",
        sourceType: "Customer",
        sourcePk: "C1",
        targetType: "Customer",
        targetPk: "C3",
      },
    ];
    const service = makeService([], manualLinks);
    const { nodes, edges } = makeGraph();
    await service.build(nodes, edges);

    // Filter incoming FK orders by status="paid" with limit=1
    const paidGroups = await service.searchAround("Customer", "C1", {
      query: "paid",
      limit: 1,
    });
    const orderGroup = paidGroups.find((g) => g.typeName === "Order");
    expect(orderGroup).toBeDefined();
    expect(orderGroup?.totalCount).toBe(2);
    expect(orderGroup?.objects).toHaveLength(1);

    // Manual links grouped by (linkName, targetType) with limit=1
    const allGroups = await service.searchAround("Customer", "C1", {
      limit: 1,
    });
    const knowsGroups = allGroups.filter((g) => g.linkName === "knows");
    expect(knowsGroups).toHaveLength(1);
    expect(knowsGroups[0].totalCount).toBe(2);
    expect(knowsGroups[0].objects).toHaveLength(1);
  });

  it("handles non-finite limit values safely (NaN, Infinity)", async () => {
    const service = makeService();
    const { nodes, edges } = makeGraph();
    await service.build(nodes, edges);

    const nanResult = await service.searchAround("Customer", "C1", {
      limit: Number.NaN,
    });
    expect(nanResult.find((g) => g.typeName === "Order")?.objects).toHaveLength(
      4,
    );

    const infResult = await service.searchAround("Customer", "C1", {
      limit: Number.POSITIVE_INFINITY,
    });
    expect(infResult.find((g) => g.typeName === "Order")?.objects).toHaveLength(
      4,
    );
  });

  it("supports targetType, property, and all 8 SearchAroundOperator filters", async () => {
    const manualLinks: ManualLinkRecord[] = [
      {
        id: 1,
        linkName: "knows",
        sourceType: "Customer",
        sourcePk: "C1",
        targetType: "Customer",
        targetPk: "C2",
      },
      {
        id: 2,
        linkName: "knows",
        sourceType: "Customer",
        sourcePk: "C1",
        targetType: "Customer",
        targetPk: "C3",
      },
      {
        id: 3,
        linkName: "knows",
        sourceType: "Customer",
        sourcePk: "C1",
        targetType: "Customer",
        targetPk: "C4",
      },
    ];
    const service = makeService([], manualLinks);
    const { nodes, edges } = makeGraph();
    await service.build(nodes, edges);

    // targetType filter
    const onlyOrders = await service.searchAround("Customer", "C1", {
      targetType: "Order",
    });
    expect(onlyOrders.every((g) => g.typeName === "Order")).toBe(true);
    expect(onlyOrders[0]?.objects).toHaveLength(4);

    // equals & starts_with
    const eqPaid = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      property: "status",
      operator: "equals",
      query: "paid",
    });
    expect(eqPaid[0]?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "O1",
      "O3",
    ]);

    const startsP = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      property: "status",
      operator: "starts_with",
      query: "pe",
    });
    expect(startsP[0]?.objects.map((o) => o.primaryKey)).toEqual(["O2"]);

    // not_equals with property excludes missing/empty values and other types without property
    const notBerlin = await service.searchAround("Customer", "C1", {
      property: "city",
      operator: "not_equals",
      query: "Berlin",
    });
    // Order has no 'city' property; C4 has empty city; C3 is Berlin -> only C2 (Munich)
    expect(notBerlin).toHaveLength(1);
    expect(notBerlin[0].typeName).toBe("Customer");
    expect(notBerlin[0].objects.map((o) => o.primaryKey)).toEqual(["C2"]);

    // not_equals in "any field" mode excludes objects where ANY field equals query
    const anyNotPaid = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      operator: "not_equals",
      query: "paid",
    });
    expect(anyNotPaid[0]?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "O2",
      "O4",
    ]);

    // empty query with equals / not_equals on a specific property
    const emptyCity = await service.searchAround("Customer", "C1", {
      property: "city",
      operator: "equals",
      query: "",
    });
    expect(emptyCity[0]?.objects.map((o) => o.primaryKey)).toEqual(["C4"]);

    const nonEmptyCity = await service.searchAround("Customer", "C1", {
      property: "city",
      operator: "not_equals",
      query: "",
    });
    expect(nonEmptyCity[0]?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "C2",
      "C3",
    ]);

    // numeric comparisons gt, gte, lt, lte (and empty/NULL exclusion)
    const gt100 = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      property: "amount",
      operator: "gt",
      query: "100",
    });
    expect(gt100[0]?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "O2",
      "O3",
    ]);

    const gte150 = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      property: "amount",
      operator: "gte",
      query: "150",
    });
    expect(gte150[0]?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "O2",
      "O3",
    ]);

    // lt/lte must exclude O4 (empty amount) and compare numerically (50 < 100)
    const lt100 = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      property: "amount",
      operator: "lt",
      query: "100",
    });
    expect(lt100[0]?.objects.map((o) => o.primaryKey)).toEqual(["O1"]);

    const lte150 = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      property: "amount",
      operator: "lte",
      query: "150",
    });
    expect(lte150[0]?.objects.map((o) => o.primaryKey).sort()).toEqual([
      "O1",
      "O2",
    ]);

    // numeric gt in "any field" mode must not match non-numeric strings like "paid" > "100"
    const anyGt200 = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      operator: "gt",
      query: "200",
    });
    expect(anyGt200[0]?.objects.map((o) => o.primaryKey)).toEqual(["O3"]);

    // prototype property name does not throw and matches nothing
    const protoProp = await service.searchAround("Customer", "C1", {
      property: "toString",
      operator: "contains",
      query: "function",
    });
    expect(protoProp).toEqual([]);

    // limit combined with structured filter preserves accurate totalCount
    const limitedGt = await service.searchAround("Customer", "C1", {
      targetType: "Order",
      property: "amount",
      operator: "gt",
      query: "100",
      limit: 1,
    });
    expect(limitedGt[0]?.totalCount).toBe(2);
    expect(limitedGt[0]?.objects).toHaveLength(1);
  });
});

describe("Smart Search Around (useOntologyStore)", () => {
  const objA: ObjectInstance = {
    typeName: "Customer",
    primaryKey: "C1",
    title: "Alice",
    properties: { customer_id: "C1", name: "Alice" },
  };
  const objB: ObjectInstance = {
    typeName: "Customer",
    primaryKey: "C2",
    title: "Bob",
    properties: { customer_id: "C2", name: "Bob" },
  };
  const order1: ObjectInstance = {
    typeName: "Order",
    primaryKey: "O1",
    title: "Order 1",
    properties: { order_id: "O1" },
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await useOntologyStore.getState().reset();
  });

  it("ignores stale previewSearchAround response when focusObject switches", async () => {
    let resolveA!: (groups: SearchAroundGroup[]) => void;
    mockSearchAround.mockImplementationOnce(
      () =>
        new Promise<SearchAroundGroup[]>((resolve) => {
          resolveA = resolve;
        }),
    );

    await useOntologyStore.getState().focusObject(objA);
    const reqA = useOntologyStore
      .getState()
      .previewSearchAround("Customer", "C1", { query: "", limit: 10 });

    expect(useOntologyStore.getState().searchAroundLoading).toBe(true);

    // Switch focus to B before A resolves
    await useOntologyStore.getState().focusObject(objB);
    expect(useOntologyStore.getState().searchAroundLoading).toBe(false);
    expect(useOntologyStore.getState().searchAroundPreview).toEqual([]);

    // Resolve stale request A
    resolveA([
      {
        linkName: "placed_by",
        typeName: "Order",
        totalCount: 1,
        objects: [order1],
      },
    ]);
    await reqA;

    expect(useOntologyStore.getState().selectedObject?.primaryKey).toBe("C2");
    expect(useOntologyStore.getState().searchAroundPreview).toEqual([]);
    expect(useOntologyStore.getState().searchAroundSearched).toBe(false);
  });

  it("sets searchAroundError on failure instead of empty searched state", async () => {
    mockSearchAround.mockRejectedValueOnce(new Error("DuckDB query failed"));
    await useOntologyStore.getState().focusObject(objA);
    await useOntologyStore
      .getState()
      .previewSearchAround("Customer", "C1", {
        targetType: "Order",
        property: "amount",
        operator: "gt",
        query: "100",
        limit: 10,
      });

    expect(mockSearchAround).toHaveBeenCalledWith("Customer", "C1", {
      targetType: "Order",
      property: "amount",
      operator: "gt",
      query: "100",
      limit: 10,
    });

    const state = useOntologyStore.getState();
    expect(state.searchAroundLoading).toBe(false);
    expect(state.searchAroundSearched).toBe(false);
    expect(state.searchAroundError).toBe("DuckDB query failed");
  });

  it("addNeighboursToGraph guards missing center and skips relayout when unchanged", async () => {
    // Missing center node -> no-op
    useOntologyStore
      .getState()
      .addNeighboursToGraph("Customer", "C1", "placed_by", [order1]);
    expect(useOntologyStore.getState().nodes).toHaveLength(0);
    expect(useOntologyStore.getState().edges).toHaveLength(0);

    // Focus center node, then add neighbour
    await useOntologyStore.getState().focusObject(objA);
    const v0 = useOntologyStore.getState().layoutVersion;
    useOntologyStore
      .getState()
      .addNeighboursToGraph("Customer", "C1", "placed_by", [order1]);
    expect(useOntologyStore.getState().nodes).toHaveLength(2);
    expect(useOntologyStore.getState().edges).toHaveLength(1);
    const v1 = useOntologyStore.getState().layoutVersion;
    expect(v1).toBe(v0 + 1);

    // Adding the exact same neighbour again does not bump layoutVersion
    useOntologyStore
      .getState()
      .addNeighboursToGraph("Customer", "C1", "placed_by", [order1]);
    expect(useOntologyStore.getState().layoutVersion).toBe(v1);
  });
});
