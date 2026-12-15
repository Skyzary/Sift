import { resolveExecutionOrder } from "@/engine/dag";
import DuckDBWorker from "@/engine/duckdb-worker";
import { runJsInWorker, type JsRunner } from "@/engine/js-runner";
import { getNodeDefinition } from "@/engine/nodes";
import { resolveInputColumns as resolvePipelineInputColumns } from "@/engine/resolve-input-columns";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import type { GraphEdge, GraphNode } from "@/engine/types";
import type { ColumnSchema } from "./dataset-service";

export interface NodePreviewResult<T = Record<string, unknown>> {
  sql: string;
  schema: ColumnSchema[];
  rows: T[];
}

export class PipelineQueryError extends Error {
  readonly sql: string;

  constructor(message: string, sql: string) {
    super(message);
    this.name = "PipelineQueryError";
    this.sql = sql;
  }
}

export type DuckQueryAdapter = Pick<
  DuckDBWorker,
  "query" | "registerFileText"
> &
  Partial<Pick<DuckDBWorker, "dropFile">>;

export const MAX_JS_ROWS = 200_000;

export function normalizeJsValue(value: unknown): unknown {
  if (typeof value === "bigint") {
    const num = Number(value);
    return Number.isSafeInteger(num) ? num : value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(normalizeJsValue);
  }
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(
      value.buffer,
      value.byteOffset,
      value.byteLength,
    );
    return Array.from(bytes);
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = normalizeJsValue(v);
    }
    return out;
  }
  return value;
}

export class PipelineService {
  private readonly duckDB: DuckQueryAdapter;
  private readonly jsRunner: JsRunner;
  private readonly jsCache = new Map<
    string,
    { key: string; fileName: string }
  >();
  private readonly inFlightJs = new Map<string, Promise<string>>();
  private jsFileSeq = 0;

  constructor(duckDB: DuckQueryAdapter, jsRunner: JsRunner = runJsInWorker) {
    this.duckDB = duckDB;
    this.jsRunner = jsRunner;
  }

  /**
   * Очищает кэш материализованных customJs-нод и удаляет виртуальные файлы из DuckDB.
   */
  async clearJsCache(): Promise<void> {
    const files = Array.from(this.jsCache.values())
      .map((entry) => entry.fileName)
      .filter((f) => f.length > 0);
    this.jsCache.clear();
    if (this.duckDB.dropFile) {
      await Promise.all(
        files.map((file) => this.duckDB.dropFile!(file).catch(() => {})),
      );
    }
  }

  /**
   * Материализует все customJs-ноды в цепочке до targetId и возвращает карту nodeId -> virtualFileName.
   */
  async materializeForTarget(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetId: string,
    schemaCache?: Map<string, ColumnSchema[]>,
  ): Promise<Map<string, string>> {
    const ordered = resolveExecutionOrder(nodes, edges, targetId);
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const materialized = new Map<string, string>();

    for (const node of ordered) {
      if (node.data.kind !== "customJs") {
        continue;
      }

      const incoming = edges.find((e) => e.target === node.id);
      if (!incoming) {
        throw new Error(
          `Нода "${node.data.label}": не подключён вход "in"`,
        );
      }

      const parent = nodeMap.get(incoming.source);
      if (!parent) {
        throw new Error(
          `Нода "${node.data.label}": не найден источник входа`,
        );
      }

      const parentDef = getNodeDefinition(parent.data.kind);
      const sourceHandle =
        incoming.sourceHandle ?? parentDef.outputs[0] ?? "out";
      const inputColumns = await this.resolveInputColumns(
        nodes,
        edges,
        parent.id,
        materialized,
        schemaCache,
      );
      const { sql: parentSql } = compilePipelineToSql(
        nodes,
        edges,
        parent.id,
        {
          outputHandle: sourceHandle,
          inputColumns,
          materialized,
        },
      );

      const nodeCode = node.data.code;
      const cacheKey = `${parentSql}\0${nodeCode}`;
      const cached = this.jsCache.get(node.id);
      if (cached && cached.key === cacheKey) {
        materialized.set(node.id, cached.fileName);
        continue;
      }

      const flightKey = `${node.id}\0${cacheKey}`;
      let pending = this.inFlightJs.get(flightKey);
      if (!pending) {
        pending = (async () => {
          const rawRows = await this.duckDB.query<Record<string, unknown>>(
            `${parentSql} LIMIT ${MAX_JS_ROWS + 1}`,
          );
          if (rawRows.length > MAX_JS_ROWS) {
            throw new Error(
              `Превышен лимит в ${MAX_JS_ROWS} строк для JS-ноды "${node.data.label}"`,
            );
          }

          const normalized = rawRows.map(
            (r) => normalizeJsValue(r) as Record<string, unknown>,
          );
          const resultRows = await this.jsRunner(nodeCode, normalized);

          if (
            resultRows.length > 0 &&
            resultRows.every((r) => Object.keys(r).length === 0)
          ) {
            throw new Error(
              `Нода "${node.data.label}": JS-код вернул пустые объекты без колонок`,
            );
          }

          let fileName = "";
          if (resultRows.length > 0) {
            const safeId = node.id.replace(/[^a-zA-Z0-9_-]/g, "_");
            fileName = `__sift_js_${safeId}_v${++this.jsFileSeq}.json`;
            const serializable = resultRows.map((r) => normalizeJsValue(r));
            await this.duckDB.registerFileText(
              fileName,
              JSON.stringify(serializable),
            );
          }

          const prev = this.jsCache.get(node.id);
          if (prev && prev.fileName && prev.fileName !== fileName) {
            void this.duckDB.dropFile?.(prev.fileName).catch(() => {});
          }

          this.jsCache.set(node.id, { key: cacheKey, fileName });
          return fileName;
        })().finally(() => {
          this.inFlightJs.delete(flightKey);
        });
        this.inFlightJs.set(flightKey, pending);
      }

      const fileName = await pending;
      materialized.set(node.id, fileName);
    }

    return materialized;
  }

  /**
   * Определяет имена входных колонок для всех нод в цепочке, которым это нужно (needsInputColumns).
   */
  async resolveInputColumns(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetId: string,
    materialized?: Map<string, string>,
    schemaCache?: Map<string, ColumnSchema[]>,
  ): Promise<Map<string, Record<string, string[]>>> {
    return resolvePipelineInputColumns(
      nodes,
      edges,
      targetId,
      (describeSql) => this.duckDB.query<ColumnSchema>(describeSql),
      { materialized, schemaCache },
    );
  }

  /**
   * Компилирует пайплайн до targetNodeId и возвращает SQL, схему колонок и срез строк.
   */
  async getNodePreview<T = Record<string, unknown>>(
    nodes: GraphNode[],
    edges: GraphEdge[],
    targetNodeId: string,
    limit = 500,
    outputHandle?: string,
    schemaCache?: Map<string, ColumnSchema[]>,
  ): Promise<NodePreviewResult<T>> {
    const cache = schemaCache ?? new Map<string, ColumnSchema[]>();
    const materialized = await this.materializeForTarget(
      nodes,
      edges,
      targetNodeId,
      cache,
    );
    const inputColumns = await this.resolveInputColumns(
      nodes,
      edges,
      targetNodeId,
      materialized,
      cache,
    );
    const { sql } = compilePipelineToSql(nodes, edges, targetNodeId, {
      outputHandle,
      inputColumns,
      materialized,
    });
    const safeLimit = Number.isFinite(limit)
      ? Math.max(0, Math.floor(limit))
      : 500;

    try {
      const [schema, rows] = await Promise.all([
        this.duckDB.query<ColumnSchema>(`DESCRIBE ${sql}`),
        this.duckDB.query<T>(`${sql} LIMIT ${safeLimit}`),
      ]);
      return { sql, schema, rows };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new PipelineQueryError(message, sql);
    }
  }

  /**
   * Возвращает схемы всех подключённых входов выбранной ноды.
   * Ошибки на отдельных входах возвращают пустой список колонок.
   */
  async getInputSchemas(
    nodes: GraphNode[],
    edges: GraphEdge[],
    nodeId: string,
    schemaCache?: Map<string, ColumnSchema[]>,
  ): Promise<Record<string, ColumnSchema[]>> {
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const node = nodeMap.get(nodeId);
    if (!node) {
      return {};
    }

    const def = getNodeDefinition(node.data.kind);
    const cache = schemaCache ?? new Map<string, ColumnSchema[]>();

    // Deduplicate incoming edges per targetHandle to avoid racing writes
    const edgeByHandle = new Map<string, GraphEdge>();
    for (const edge of edges) {
      if (edge.target !== nodeId) {
        continue;
      }
      const targetHandle = edge.targetHandle ?? def.inputs[0] ?? "in";
      if (!edgeByHandle.has(targetHandle)) {
        edgeByHandle.set(targetHandle, edge);
      }
    }

    const entries = await Promise.all(
      Array.from(edgeByHandle.entries()).map(
        async ([targetHandle, edge]): Promise<[string, ColumnSchema[]]> => {
          const parent = nodeMap.get(edge.source);
          if (!parent) {
            return [targetHandle, []];
          }

          const parentDef = getNodeDefinition(parent.data.kind);
          const sourceHandle =
            edge.sourceHandle ?? parentDef.outputs[0] ?? "out";
          const cacheKey = `${parent.id}:${sourceHandle}`;

          const cached = cache.get(cacheKey);
          if (cached) {
            return [targetHandle, cached];
          }

          try {
            const materialized = await this.materializeForTarget(
              nodes,
              edges,
              parent.id,
              cache,
            );
            const inputColumns = await this.resolveInputColumns(
              nodes,
              edges,
              parent.id,
              materialized,
              cache,
            );
            const { sql } = compilePipelineToSql(nodes, edges, parent.id, {
              outputHandle: sourceHandle,
              inputColumns,
              materialized,
            });
            const schema = await this.duckDB.query<ColumnSchema>(
              `DESCRIBE ${sql}`,
            );
            cache.set(cacheKey, schema);
            return [targetHandle, schema];
          } catch {
            return [targetHandle, []];
          }
        },
      ),
    );

    return Object.fromEntries(entries);
  }
}
