import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ObjectInstance,
  ObjectTypeMeta,
  SearchAroundGroup,
} from "@/services/ontology-service";
import type { AuditLogEntry } from "@/storage/project-db";

const ontologyServiceMock = {
  reset: vi.fn().mockResolvedValue(undefined),
  build: vi.fn(),
  searchObjects: vi.fn(),
  searchAround: vi.fn(),
  getObject: vi.fn(),
  exportOntologyDuckDb: vi.fn(),
};

const actionServiceMock = {
  editProperty: vi.fn(),
  createLink: vi.fn(),
  getAuditLog: vi.fn(),
};

vi.mock("@/services", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services")>();
  return {
    ...actual,
    getOntologyService: () => ontologyServiceMock,
    getActionService: () => actionServiceMock,
  };
});

import { useOntologyStore } from "../use-ontology-store";

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const sampleType: ObjectTypeMeta = {
  name: "Person",
  viewName: "v_person",
  primaryKey: "id",
  titleColumn: "name",
  properties: ["id", "name"],
  links: [],
};

const alice: ObjectInstance = {
  typeName: "Person",
  primaryKey: "1",
  title: "Alice",
  properties: { id: "1", name: "Alice" },
};

const bob: ObjectInstance = {
  typeName: "Person",
  primaryKey: "2",
  title: "Bob",
  properties: { id: "2", name: "Bob" },
};

const sampleAuditEntry: AuditLogEntry = {
  id: 1,
  timestamp: 1767225600000,
  actionType: "edit_property",
  typeName: "Person",
  primaryKey: "1",
  property: "name",
  newValue: "Alice",
};

const samplePreview: SearchAroundGroup[] = [
  {
    linkName: "knows",
    typeName: "Person",
    totalCount: 1,
    objects: [bob],
  },
];

describe("useOntologyStore.clearGraph", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await useOntologyStore.getState().reset();
  });

  it("clears graph and selection state while preserving objectTypes, searchResults, and auditLog", () => {
    useOntologyStore.setState({
      objectTypes: [sampleType],
      searchResults: [alice, bob],
      auditLog: [sampleAuditEntry],
      nodes: [
        {
          id: "Person:1",
          type: "objectInstance",
          position: { x: 0, y: 0 },
          data: { instance: alice },
        },
      ],
      edges: [
        {
          id: "Person:1->Person:2:knows",
          source: "Person:1",
          target: "Person:2",
          label: "knows",
        },
      ],
      selectedObject: alice,
      searchAroundPreview: samplePreview,
      searchAroundLoading: true,
      searchAroundSearched: true,
      searchAroundError: "some error",
    });

    useOntologyStore.getState().clearGraph();

    const state = useOntologyStore.getState();
    expect(state.nodes).toEqual([]);
    expect(state.edges).toEqual([]);
    expect(state.selectedObject).toBeNull();
    expect(state.searchAroundPreview).toEqual([]);
    expect(state.searchAroundLoading).toBe(false);
    expect(state.searchAroundSearched).toBe(false);
    expect(state.searchAroundError).toBeNull();

    expect(state.objectTypes).toEqual([sampleType]);
    expect(state.searchResults).toEqual([alice, bob]);
    expect(state.auditLog).toEqual([sampleAuditEntry]);
  });

  it("is a no-op when graph and selection state are already empty", () => {
    const before = useOntologyStore.getState();
    useOntologyStore.getState().clearGraph();
    const after = useOntologyStore.getState();

    expect(after.nodes).toBe(before.nodes);
    expect(after.edges).toBe(before.edges);
    expect(after.searchAroundPreview).toBe(before.searchAroundPreview);
  });

  it("ignores stale previewSearchAround responses after clearGraph", async () => {
    const deferred = createDeferred<SearchAroundGroup[]>();
    ontologyServiceMock.searchAround.mockReturnValueOnce(deferred.promise);

    useOntologyStore.setState({ selectedObject: alice });
    const pending = useOntologyStore
      .getState()
      .previewSearchAround("Person", "1");

    expect(useOntologyStore.getState().searchAroundLoading).toBe(true);

    useOntologyStore.getState().clearGraph();
    expect(useOntologyStore.getState().searchAroundLoading).toBe(false);

    deferred.resolve(samplePreview);
    await pending;

    const state = useOntologyStore.getState();
    expect(state.searchAroundPreview).toEqual([]);
    expect(state.searchAroundLoading).toBe(false);
    expect(state.searchAroundSearched).toBe(false);
  });

  it("prevents in-flight expandObject from repopulating a cleared graph", async () => {
    const deferred = createDeferred<SearchAroundGroup[]>();
    ontologyServiceMock.searchAround.mockReturnValueOnce(deferred.promise);
    ontologyServiceMock.getObject.mockResolvedValue(alice);

    useOntologyStore.setState({
      nodes: [
        {
          id: "Person:1",
          type: "objectInstance",
          position: { x: 0, y: 0 },
          data: { instance: alice },
        },
      ],
    });

    const pending = useOntologyStore.getState().expandObject("Person", "1");
    useOntologyStore.getState().clearGraph();

    deferred.resolve(samplePreview);
    await pending;

    const state = useOntologyStore.getState();
    expect(state.nodes).toEqual([]);
    expect(state.edges).toEqual([]);
    expect(state.loading).toBe(false);
  });

  it("does not reopen selectedObject when editProperty finishes after clearGraph", async () => {
    const deferredEdit = createDeferred<void>();
    const updatedAlice: ObjectInstance = {
      ...alice,
      title: "Alice Updated",
      properties: { id: "1", name: "Alice Updated" },
    };

    actionServiceMock.editProperty.mockReturnValueOnce(deferredEdit.promise);
    ontologyServiceMock.getObject.mockResolvedValueOnce(updatedAlice);
    actionServiceMock.getAuditLog.mockResolvedValueOnce([sampleAuditEntry]);

    useOntologyStore.setState({
      nodes: [
        {
          id: "Person:1",
          type: "objectInstance",
          position: { x: 0, y: 0 },
          data: { instance: alice },
        },
      ],
      selectedObject: alice,
      searchResults: [alice],
    });

    const pending = useOntologyStore
      .getState()
      .editProperty("Person", "1", "name", "Alice Updated");

    useOntologyStore.getState().clearGraph();

    deferredEdit.resolve();
    const ok = await pending;

    expect(ok).toBe(true);
    const state = useOntologyStore.getState();
    expect(state.selectedObject).toBeNull();
    expect(state.nodes).toEqual([]);
    expect(state.searchResults).toEqual([updatedAlice]);
    expect(state.auditLog).toEqual([sampleAuditEntry]);
  });
});
