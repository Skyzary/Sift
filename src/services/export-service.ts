import DuckDBWorker from "@/engine/duckdb-worker";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import { escapeIdentifier, escapeSqlString } from "@/engine/sql-utils";
import type { GraphEdge, GraphNode } from "@/engine/types";
import type { PipelineService } from "./pipeline-service";

export type ExportFormat = "csv" | "parquet" | "json" | "duckdb";

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  csv: "text/csv;charset=utf-8",
  parquet: "application/octet-stream",
  json: "application/json;charset=utf-8",
  duckdb: "application/octet-stream",
};

export function buildExportStatements(
  sql: string,
  fileName: string,
  format: ExportFormat,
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
      const alias = escapeIdentifier("sift_export");
      return [
        `ATTACH ${escapedFile} AS ${alias}`,
        `CREATE TABLE ${alias}.result AS ${sql}`,
        `DETACH ${alias}`,
      ];
    }
  }
}

export class ExportService {
  private readonly duckDB: DuckDBWorker;
  private readonly pipelineService: PipelineService;

  constructor(duckDB: DuckDBWorker, pipelineService: PipelineService) {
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
    const inputColumns = await this.pipelineService.resolveInputColumns(
      nodes,
      edges,
      nodeId,
    );
    const { sql } = compilePipelineToSql(nodes, edges, nodeId, {
      outputHandle,
      inputColumns,
    });

    const ts = Date.now();
    const fileName = `sift_export_${ts}.${format}`;
    const statements = buildExportStatements(sql, fileName, format);

    try {
      for (const stmt of statements) {
        await this.duckDB.query(stmt);
      }

      const buffer = await this.duckDB.copyFileToBuffer(fileName);
      const copy = new Uint8Array(buffer.byteLength);
      copy.set(buffer);
      const blob = new Blob([copy], { type: MIME_BY_FORMAT[format] });
      return { fileName, blob };
    } finally {
      try {
        await this.duckDB.dropFile(fileName);
      } catch {
        // Игнорируем ошибку очистки временного файла
      }
    }
  }
}
