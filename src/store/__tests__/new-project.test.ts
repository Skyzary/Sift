import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OntologyService } from "@/services/ontology-service";
import type { PipelineService } from "@/services/pipeline-service";
import { ProjectService } from "@/services/project-service";
import { startAutosave } from "@/store/persistence";
import {
  createPipelineStore,
  type PipelineDataSetService,
  type PipelineExportService,
  type PipelinePreviewService,
  type PipelineProjectService,
} from "@/store/use-pipeline-store";

describe("ProjectService.clearProject", () => {
  it("clears all tables atomically inside a single readwrite transaction", async () => {
    const clearCalls: string[] = [];
    const tableA = {
      name: "graphs",
      clear: vi.fn(async () => {
        clearCalls.push("graphs");
      }),
    };
    const tableB = {
      name: "auditLog",
      clear: vi.fn(async () => {
        clearCalls.push("auditLog");
      }),
    };
    const tableC = {
      name: "manualLinks",
      clear: vi.fn(async () => {
        clearCalls.push("manualLinks");
      }),
    };
    const tables = [tableA, tableB, tableC];
    const transaction = vi.fn(
      async (
        _mode: string,
        _tables: unknown,
        scope: () => Promise<void>,
      ) => {
        await scope();
      },
    );

    const fakeDb = {
      graphs: tableA,
      tables,
      transaction,
    } as unknown as ConstructorParameters<typeof ProjectService>[0];

    const service = new ProjectService(fakeDb);
    await service.clearProject();

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith("rw", tables, expect.any(Function));
    expect(clearCalls).toEqual(["graphs", "auditLog", "manualLinks"]);
  });
});

describe("usePipelineStore.newProject", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function createTestStore(overrides?: {
    dataSet?: Partial<PipelineDataSetService>;
    pipeline?: Partial<PipelinePreviewService>;
    project?: Partial<PipelineProjectService>;
    exportSvc?: Partial<PipelineExportService>;
  }) {
    const dataSet: PipelineDataSetService = {
      importFile: vi.fn(async (_name: string, _file: File) => {}),
      restoreAll: vi.fn(async () => []),
      removeFile: vi.fn(async () => true),
      listFiles: vi.fn(async () => ["a.csv", "b.parquet"]),
      getSchema: vi.fn(async () => []),
      getPreview: vi.fn(async () => []),
      ...overrides?.dataSet,
    };
    const pipeline: PipelinePreviewService = {
      getNodePreview: vi.fn(async () => ({ sql: "", schema: [], rows: [] })),
      getInputSchemas: vi.fn(async () => ({})),
      clearJsCache: vi.fn(async () => {}),
      ...overrides?.pipeline,
    };
    const project: PipelineProjectService = {
      loadGraph: vi.fn(async () => null),
      exportProjectJson: vi.fn(() => "{}"),
      parseProjectJson: vi.fn(() => ({ version: 1 as const, nodes: [], edges: [] })),
      clearProject: vi.fn(async () => {}),
      ...overrides?.project,
    };
    const exportSvc: PipelineExportService = {
      exportNode: vi.fn(async () => ({
        blob: new Blob(),
        fileName: "out.csv",
      })),
      ...overrides?.exportSvc,
    };

    const store = createPipelineStore(dataSet, pipeline, project, exportSvc);

    return { store, dataSet, pipeline, project, exportSvc };
  }

  it("removes all files, clears JS cache and IndexedDB, and resets store state including isExporting", async () => {
    const { store, dataSet, pipeline, project } = createTestStore();

    store.setState({
      nodes: [
        {
          id: "n1",
          type: "source",
          position: { x: 0, y: 0 },
          data: { kind: "source", label: "a.csv", fileName: "a.csv" },
        },
      ],
      edges: [],
      selectedNodeId: "n1",
      previewRows: [{ id: 1 }],
      isLoadingPreview: true,
      isExporting: true,
      error: "old error",
    });

    const ok = await store.getState().newProject();

    expect(ok).toBe(true);
    expect(dataSet.listFiles).toHaveBeenCalledTimes(1);
    expect(dataSet.removeFile).toHaveBeenCalledWith("a.csv");
    expect(dataSet.removeFile).toHaveBeenCalledWith("b.parquet");
    expect(pipeline.clearJsCache).toHaveBeenCalledTimes(1);
    expect(project.clearProject).toHaveBeenCalledTimes(1);

    const state = store.getState();
    expect(state.nodes).toEqual([]);
    expect(state.edges).toEqual([]);
    expect(state.selectedNodeId).toBeNull();
    expect(state.previewRows).toEqual([]);
    expect(state.isLoadingPreview).toBe(false);
    expect(state.isExporting).toBe(false);
    expect(state.isResetting).toBe(false);
    expect(state.error).toBeNull();
  });

  it("cancels scheduled preview refresh timer when newProject is called", async () => {
    const { store, pipeline } = createTestStore();

    store.setState({
      nodes: [
        {
          id: "n1",
          type: "filter",
          position: { x: 0, y: 0 },
          data: {
            kind: "filter",
            label: "Filter",
            conditions: [],
            combinator: "AND",
          },
        },
      ],
      selectedNodeId: "n1",
    });

    // Triggers 300ms refreshTimer
    store.getState().updateNodeData("n1", (d) =>
      d.kind === "filter" ? { ...d, combinator: "OR" } : d,
    );

    const ok = await store.getState().newProject();
    expect(ok).toBe(true);

    // Advance past 300ms debounce — preview should NOT be requested
    await vi.advanceTimersByTimeAsync(500);
    expect(pipeline.getNodePreview).not.toHaveBeenCalled();
  });

  it("returns false and skips clearProject when file removal fails", async () => {
    const { store, project } = createTestStore({
      dataSet: {
        listFiles: vi.fn(async () => ["a.csv"]),
        removeFile: vi.fn(async () => {
          throw new Error("OPFS locked");
        }),
      },
    });

    const ok = await store.getState().newProject();

    expect(ok).toBe(false);
    expect(project.clearProject).not.toHaveBeenCalled();
    expect(store.getState().isResetting).toBe(false);
    expect(store.getState().error).toBe("OPFS locked");
  });

  it("prevents concurrent newProject and importSourceFile calls while resetting", async () => {
    let resolveList!: (files: string[]) => void;
    const { store, dataSet } = createTestStore({
      dataSet: {
        listFiles: vi.fn(
          () =>
            new Promise<string[]>((resolve) => {
              resolveList = resolve;
            }),
        ),
      },
    });

    const first = store.getState().newProject();
    expect(store.getState().isResetting).toBe(true);

    // Second newProject should immediately return false
    const second = await store.getState().newProject();
    expect(second).toBe(false);

    // importSourceFile during reset should be ignored
    const file = new File(["a,b\n1,2"], "test.csv", { type: "text/csv" });
    await store.getState().importSourceFile(file);
    expect(dataSet.importFile).not.toHaveBeenCalled();

    resolveList([]);
    expect(await first).toBe(true);
    expect(store.getState().isResetting).toBe(false);
  });

  it("does not re-save empty graph via startAutosave after clearProject", async () => {
    const saveGraph = vi.fn(async () => {});
    const { store } = createTestStore();

    store.setState({
      nodes: [
        {
          id: "n1",
          type: "source",
          position: { x: 0, y: 0 },
          data: { kind: "source", label: "a.csv", fileName: "a.csv" },
        },
      ],
      edges: [],
    });

    const stop = startAutosave(store, { saveGraph }, 500);
    // Simulate a pending edit before reset
    store.setState({
      nodes: [
        {
          id: "n1",
          type: "source",
          position: { x: 10, y: 0 },
          data: { kind: "source", label: "a.csv", fileName: "a.csv" },
        },
      ],
    });
    stop();

    await vi.advanceTimersByTimeAsync(1000);
    expect(saveGraph).not.toHaveBeenCalled();
  });
});

describe("OntologyService.reset", () => {
  it("clears internal object/link maps and drops temp views in DuckDB", async () => {
    const queries: string[] = [];
    const duckDB = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        return [];
      }),
      copyFileToBuffer: vi.fn(async () => new Uint8Array()),
      dropFile: vi.fn(async () => {}),
    };
    const pipelineService = {
      materializeForTarget: vi.fn(async () => new Map()),
      resolveInputColumns: vi.fn(async () => new Map()),
    } as unknown as PipelineService;

    const svc = new OntologyService(duckDB, pipelineService);
    await svc.build(
      [
        {
          id: "src1",
          data: { kind: "source", label: "people.csv", fileName: "people.csv" },
        },
        {
          id: "obj1",
          data: {
            kind: "objectType",
            label: "Person",
            name: "Person",
            primaryKey: "id",
            titleColumn: "name",
            properties: ["id", "name"],
            links: [],
          },
        },
      ],
      [{ source: "src1", target: "obj1" }],
    );

    expect(svc.getObjectTypes()).toHaveLength(1);
    const viewName = svc.getObjectTypes()[0].viewName;

    await svc.reset();

    expect(svc.getObjectTypes()).toEqual([]);
    expect(svc.getLinkTypes()).toEqual([]);
    expect(
      queries.some((q) => q.includes(`DROP VIEW IF EXISTS "${viewName}"`)),
    ).toBe(true);
  });
});
