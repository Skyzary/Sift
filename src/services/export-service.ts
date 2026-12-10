import DuckDBWorker from "@/engine/duckdb-worker";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import { escapeIdentifier, escapeSqlString } from "@/engine/sql-utils";
import type { GraphEdge, GraphNode } from "@/engine/types";
import type { PipelineService } from "./pipeline-service";
import { rowsToXlsxBuffer } from "@/utils/xlsx";

export type ExportFormat = "csv" | "parquet" | "json" | "xlsx" | "duckdb";

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  csv: "text/csv;charset=utf-8",
  parquet: "application/octet-stream",
  json: "application/json;charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  duckdb: "application/octet-stream",
};

export function buildExportStatements(
  sql: string,
  fileName: string,
  format: Exclude<ExportFormat, "xlsx">,
  dbAlias = "sift_export",
): string[] {
  const escapedFile = escapeSqlString(fileName);
  switch (format) {
    case "csv":
      return [`COPY (${sql}) TO ${escapedFile} (HEADER, DELIMITER ',')`];
    case "parquet":
      return [`COPY (${sql}) TO ${escapedFile} (FORMAT PARQUET)`];
    case "json":
      return [`COPY (${sql}) TO ${escapedFile} (FORMAT JSON, ARRAY true)`];
    case "duckdb": {
      const alias = escapeIdentifier(dbAlias);
      return [
        `ATTACH ${escapedFile} AS ${alias}`,
        `CREATE TABLE ${alias}.result AS ${sql}`,
        `DETACH ${alias}`,
      ];
    }
  }
}

export class ExportService {
  private readonly duckDB: Pick<
    DuckDBWorker,
    "query" | "copyFileToBuffer" | "dropFile"
  >;
  private readonly pipelineService: Pick<
    PipelineService,
    "resolveInputColumns" | "materializeForTarget"
  >;

  constructor(
    duckDB: Pick<DuckDBWorker, "query" | "copyFileToBuffer" | "dropFile">,
    pipelineService: Pick<
      PipelineService,
      "resolveInputColumns" | "materializeForTarget"
    >,
  ) {
    this.duckDB = duckDB;
    this.pipelineService = pipelineService;
  }

  async exportNode(
    nodes: GraphNode[],
    edges: GraphEdge[],
    nodeId: string,
    format: ExportFormat,
    outputHandle?: string,
  ): Promise<{ fileName: string; blob: Blob }> {
    const materialized = await this.pipelineService.materializeForTarget(
      nodes,
      edges,
      nodeId,
    );
    const inputColumns = await this.pipelineService.resolveInputColumns(
      nodes,
      edges,
      nodeId,
      materialized,
    );
    const { sql } = compilePipelineToSql(nodes, edges, nodeId, {
      outputHandle,
      inputColumns,
      materialized,
    });

    const ts = Date.now();
    const uniqueSuffix = Math.random().toString(36).slice(2, 8);
    const fileName = `sift_export_${ts}.${format}`;

    if (format === "xlsx") {
      const rows = await this.duckDB.query<Record<string, unknown>>(sql);
      const buffer = rowsToXlsxBuffer(rows);
      const blob = new Blob([buffer], { type: MIME_BY_FORMAT.xlsx });
      return { fileName, blob };
    }

    const dbAlias = `sift_export_${ts}_${uniqueSuffix}`;
    const statements = buildExportStatements(sql, fileName, format, dbAlias);

    let attachedAlias: string | null = null;
    try {
      if (format === "duckdb") {
        const [attachStmt, createStmt, detachStmt] = statements;
        await this.duckDB.query(attachStmt);
        attachedAlias = dbAlias;
        await this.duckDB.query(createStmt);
        await this.duckDB.query(detachStmt);
        attachedAlias = null;
      } else {
        for (const stmt of statements) {
          await this.duckDB.query(stmt);
        }
      }

      const buffer = await this.duckDB.copyFileToBuffer(fileName);
      const blobPart: Uint8Array<ArrayBuffer> =
        buffer.buffer instanceof ArrayBuffer
          ? (buffer as Uint8Array<ArrayBuffer>)
          : new Uint8Array(buffer);
      const blob = new Blob([blobPart], { type: MIME_BY_FORMAT[format] });
      return { fileName, blob };
    } finally {
      if (attachedAlias) {
        try {
          await this.duckDB.query(`DETACH ${escapeIdentifier(attachedAlias)}`);
        } catch {
          // Игнорируем ошибку отключения временной БД
        }
      }
      try {
        await this.duckDB.dropFile(fileName);
      } catch {
        // Игнорируем ошибку очистки временного файла
      }
    }
  }
}
