import DuckDBWorker from "@/engine/duckdb-worker";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import { escapeIdentifier, escapeSqlString } from "@/engine/sql-utils";
import type {
  GraphEdge,
  GraphNode,
  LinkTypeNodeData,
  ObjectFkLink,
  ObjectTypeNodeData,
} from "@/engine/types";
import {
  projectDb,
  type AuditLogEntry,
  type ManualLinkRecord,
} from "@/storage/project-db";
import type { PipelineService } from "./pipeline-service";

export interface ObjectTypeMeta {
  name: string;
  viewName: string;
  primaryKey: string;
  titleColumn: string;
  properties: string[];
  links: ObjectFkLink[];
}

export interface LinkTypeMeta {
  name: string;
  viewName: string;
  sourceObjectType: string;
  sourceKey: string;
  targetObjectType: string;
  targetKey: string;
}

export interface ObjectInstance {
  typeName: string;
  primaryKey: string;
  title: string;
  properties: Record<string, string>;
}

export interface SearchAroundGroup {
  linkName: string;
  typeName: string;
  objects: ObjectInstance[];
}

export interface OntologyStorageAdapter {
  getAuditLogsForType: (typeName: string) => Promise<AuditLogEntry[]>;
  getManualLinksFor: (
    typeName: string,
    pk: string,
  ) => Promise<ManualLinkRecord[]>;
}

const defaultStorageAdapter: OntologyStorageAdapter = {
  getAuditLogsForType: (typeName) =>
    projectDb.auditLog.where("typeName").equals(typeName).toArray(),
  getManualLinksFor: async (typeName, pk) => {
    const outgoing = await projectDb.manualLinks
      .where("sourceType")
      .equals(typeName)
      .filter((l) => l.sourcePk === pk)
      .toArray();
    const incoming = await projectDb.manualLinks
      .where("targetType")
      .equals(typeName)
      .filter((l) => l.targetPk === pk)
      .toArray();
    return [...outgoing, ...incoming];
  },
};

export function sanitizeViewName(prefix: string, name: string): string {
  const clean = name.trim().replace(/[^a-zA-Z0-9_]+/g, "_");
  return `${prefix}${clean || "unnamed"}`;
}

function escapeLikePattern(q: string): string {
  return q.replace(/[%_\\]/g, "\\$&");
}

export type OntologyDuckAdapter = Pick<
  DuckDBWorker,
  "query" | "copyFileToBuffer" | "dropFile"
>;

export class OntologyService {
  private readonly duckDB: OntologyDuckAdapter;
  private readonly pipelineService: PipelineService;
  private readonly storage: OntologyStorageAdapter;

  private objectTypes = new Map<string, ObjectTypeMeta>();
  private linkTypes = new Map<string, LinkTypeMeta>();

  constructor(
    duckDB: OntologyDuckAdapter,
    pipelineService: PipelineService,
    storage: OntologyStorageAdapter = defaultStorageAdapter,
  ) {
    this.duckDB = duckDB;
    this.pipelineService = pipelineService;
    this.storage = storage;
  }

  getObjectTypes(): ObjectTypeMeta[] {
    return Array.from(this.objectTypes.values());
  }

  getObjectType(name: string): ObjectTypeMeta | undefined {
    return this.objectTypes.get(name);
  }

  getLinkTypes(): LinkTypeMeta[] {
    return Array.from(this.linkTypes.values());
  }

  async build(
    nodes: GraphNode[],
    edges: GraphEdge[],
  ): Promise<{ objectTypes: ObjectTypeMeta[]; linkTypes: LinkTypeMeta[] }> {
    const nextObjectTypes = new Map<string, ObjectTypeMeta>();
    const nextLinkTypes = new Map<string, LinkTypeMeta>();

    for (const node of nodes) {
      if (node.data.kind !== "objectType" && node.data.kind !== "linkType") {
        continue;
      }

      const materialized = await this.pipelineService.materializeForTarget(
        nodes,
        edges,
        node.id,
      );
      const inputColumns = await this.pipelineService.resolveInputColumns(
        nodes,
        edges,
        node.id,
        materialized,
      );
      const { sql } = compilePipelineToSql(nodes, edges, node.id, {
        inputColumns,
        materialized,
      });

      if (node.data.kind === "objectType") {
        const data = node.data as ObjectTypeNodeData;
        const viewName = sanitizeViewName("onto_", data.name);
        await this.duckDB.query(
          `CREATE OR REPLACE TEMP VIEW ${escapeIdentifier(viewName)} AS ${sql}`,
        );
        const meta: ObjectTypeMeta = {
          name: data.name.trim(),
          viewName,
          primaryKey: data.primaryKey.trim(),
          titleColumn: data.titleColumn.trim() || data.primaryKey.trim(),
          properties: data.properties,
          links: data.links,
        };
        nextObjectTypes.set(meta.name, meta);
      } else {
        const data = node.data as LinkTypeNodeData;
        const viewName = sanitizeViewName("onto_link_", data.name);
        await this.duckDB.query(
          `CREATE OR REPLACE TEMP VIEW ${escapeIdentifier(viewName)} AS ${sql}`,
        );
        const meta: LinkTypeMeta = {
          name: data.name.trim(),
          viewName,
          sourceObjectType: data.sourceObjectType.trim(),
          sourceKey: data.sourceKey.trim(),
          targetObjectType: data.targetObjectType.trim(),
          targetKey: data.targetKey.trim(),
        };
        nextLinkTypes.set(meta.name, meta);
      }
    }

    this.objectTypes = nextObjectTypes;
    this.linkTypes = nextLinkTypes;

    return {
      objectTypes: this.getObjectTypes(),
      linkTypes: this.getLinkTypes(),
    };
  }

  private async getOverridesMap(
    typeName: string,
  ): Promise<Map<string, Record<string, string>>> {
    const entries = await this.storage.getAuditLogsForType(typeName);
    entries.sort((a, b) => a.timestamp - b.timestamp);

    const map = new Map<string, Record<string, string>>();
    for (const entry of entries) {
      if (
        entry.actionType === "edit_property" &&
        entry.property &&
        entry.newValue !== undefined
      ) {
        const current = map.get(entry.primaryKey) ?? {};
        current[entry.property] = entry.newValue;
        map.set(entry.primaryKey, current);
      }
    }
    return map;
  }

  private toInstance(
    meta: ObjectTypeMeta,
    row: Record<string, unknown>,
    overrides: Record<string, string> | undefined,
  ): ObjectInstance {
    const properties: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      properties[k] = v === null || v === undefined ? "" : String(v);
    }
    if (overrides) {
      for (const [k, v] of Object.entries(overrides)) {
        properties[k] = v;
      }
    }
    const pk = properties[meta.primaryKey] ?? "";
    const title = properties[meta.titleColumn] || pk;
    return {
      typeName: meta.name,
      primaryKey: pk,
      title,
      properties,
    };
  }

  async searchObjects(
    typeName: string,
    query: string,
    limit = 50,
  ): Promise<ObjectInstance[]> {
    const meta = this.objectTypes.get(typeName);
    if (!meta) {
      return [];
    }

    const safeLimit = Math.max(1, Math.floor(limit));
    const view = escapeIdentifier(meta.viewName);
    const titleCol = escapeIdentifier(meta.titleColumn);
    const trimmed = query.trim();

    const sql =
      trimmed.length > 0
        ? `SELECT * FROM ${view} WHERE CAST(${titleCol} AS VARCHAR) ILIKE ${escapeSqlString(`%${escapeLikePattern(trimmed)}%`)} ESCAPE '\\' LIMIT ${safeLimit}`
        : `SELECT * FROM ${view} LIMIT ${safeLimit}`;

    const [rows, overridesMap] = await Promise.all([
      this.duckDB.query<Record<string, unknown>>(sql),
      this.getOverridesMap(typeName),
    ]);

    return rows.map((row) => {
      const pk = String(row[meta.primaryKey] ?? "");
      return this.toInstance(meta, row, overridesMap.get(pk));
    });
  }

  async getObject(
    typeName: string,
    primaryKey: string,
  ): Promise<ObjectInstance | null> {
    const meta = this.objectTypes.get(typeName);
    if (!meta) {
      return null;
    }

    const view = escapeIdentifier(meta.viewName);
    const pkCol = escapeIdentifier(meta.primaryKey);
    const rows = await this.duckDB.query<Record<string, unknown>>(
      `SELECT * FROM ${view} WHERE CAST(${pkCol} AS VARCHAR) = ${escapeSqlString(primaryKey)} LIMIT 1`,
    );

    if (rows.length === 0) {
      return null;
    }

    const overridesMap = await this.getOverridesMap(typeName);
    return this.toInstance(meta, rows[0], overridesMap.get(primaryKey));
  }

  private async fetchByPks(
    typeName: string,
    pks: string[],
  ): Promise<ObjectInstance[]> {
    const meta = this.objectTypes.get(typeName);
    if (!meta || pks.length === 0) {
      return [];
    }

    const uniquePks = Array.from(new Set(pks.filter(Boolean)));
    if (uniquePks.length === 0) {
      return [];
    }

    const view = escapeIdentifier(meta.viewName);
    const pkCol = escapeIdentifier(meta.primaryKey);
    const inList = uniquePks.map(escapeSqlString).join(", ");

    const [rows, overridesMap] = await Promise.all([
      this.duckDB.query<Record<string, unknown>>(
        `SELECT * FROM ${view} WHERE CAST(${pkCol} AS VARCHAR) IN (${inList})`,
      ),
      this.getOverridesMap(typeName),
    ]);

    return rows.map((row) => {
      const pk = String(row[meta.primaryKey] ?? "");
      return this.toInstance(meta, row, overridesMap.get(pk));
    });
  }

  async searchAround(
    typeName: string,
    primaryKey: string,
  ): Promise<SearchAroundGroup[]> {
    const meta = this.objectTypes.get(typeName);
    if (!meta) {
      return [];
    }

    const instance = await this.getObject(typeName, primaryKey);
    if (!instance) {
      return [];
    }

    const groups: SearchAroundGroup[] = [];

    // 1. Outgoing FK links from this Object Type
    for (const link of meta.links) {
      const fkVal = instance.properties[link.foreignKey];
      if (!fkVal) {
        continue;
      }
      const objects = await this.fetchByPks(link.targetObjectType, [fkVal]);
      if (objects.length > 0) {
        groups.push({
          linkName: link.name,
          typeName: link.targetObjectType,
          objects,
        });
      }
    }

    // 2. Incoming FK links from other Object Types
    for (const otherMeta of this.objectTypes.values()) {
      for (const link of otherMeta.links) {
        if (link.targetObjectType !== typeName) {
          continue;
        }
        const view = escapeIdentifier(otherMeta.viewName);
        const fkCol = escapeIdentifier(link.foreignKey);
        const rows = await this.duckDB.query<Record<string, unknown>>(
          `SELECT * FROM ${view} WHERE CAST(${fkCol} AS VARCHAR) = ${escapeSqlString(primaryKey)} LIMIT 50`,
        );
        if (rows.length > 0) {
          const overridesMap = await this.getOverridesMap(otherMeta.name);
          groups.push({
            linkName: link.name,
            typeName: otherMeta.name,
            objects: rows.map((row) => {
              const pk = String(row[otherMeta.primaryKey] ?? "");
              return this.toInstance(otherMeta, row, overridesMap.get(pk));
            }),
          });
        }
      }
    }

    // 3. M:N Link Types in both directions
    for (const lt of this.linkTypes.values()) {
      const view = escapeIdentifier(lt.viewName);
      if (lt.sourceObjectType === typeName) {
        const srcCol = escapeIdentifier(lt.sourceKey);
        const tgtCol = escapeIdentifier(lt.targetKey);
        const rows = await this.duckDB.query<Record<string, unknown>>(
          `SELECT CAST(${tgtCol} AS VARCHAR) AS k FROM ${view} WHERE CAST(${srcCol} AS VARCHAR) = ${escapeSqlString(primaryKey)} LIMIT 50`,
        );
        const objects = await this.fetchByPks(
          lt.targetObjectType,
          rows.map((r) => String(r.k ?? "")),
        );
        if (objects.length > 0) {
          groups.push({
            linkName: lt.name,
            typeName: lt.targetObjectType,
            objects,
          });
        }
      }
      if (lt.targetObjectType === typeName) {
        const srcCol = escapeIdentifier(lt.sourceKey);
        const tgtCol = escapeIdentifier(lt.targetKey);
        const rows = await this.duckDB.query<Record<string, unknown>>(
          `SELECT CAST(${srcCol} AS VARCHAR) AS k FROM ${view} WHERE CAST(${tgtCol} AS VARCHAR) = ${escapeSqlString(primaryKey)} LIMIT 50`,
        );
        const objects = await this.fetchByPks(
          lt.sourceObjectType,
          rows.map((r) => String(r.k ?? "")),
        );
        if (objects.length > 0) {
          groups.push({
            linkName: lt.name,
            typeName: lt.sourceObjectType,
            objects,
          });
        }
      }
    }

    // 4. Manual Links in IndexedDB
    const manualLinks = await this.storage.getManualLinksFor(
      typeName,
      primaryKey,
    );
    for (const ml of manualLinks) {
      const targetType =
        ml.sourceType === typeName && ml.sourcePk === primaryKey
          ? ml.targetType
          : ml.sourceType;
      const targetPk =
        ml.sourceType === typeName && ml.sourcePk === primaryKey
          ? ml.targetPk
          : ml.sourcePk;
      const objects = await this.fetchByPks(targetType, [targetPk]);
      if (objects.length > 0) {
        groups.push({
          linkName: ml.linkName,
          typeName: targetType,
          objects,
        });
      }
    }

    return groups;
  }

  async exportOntologyDuckDb(
    nodes: GraphNode[],
    edges: GraphEdge[],
  ): Promise<{ fileName: string; blob: Blob }> {
    await this.build(nodes, edges);
    const fileName = `sift_ontology_${Date.now()}.duckdb`;
    const alias = escapeIdentifier("sift_onto");

    try {
      await this.duckDB.query(
        `ATTACH ${escapeSqlString(fileName)} AS ${alias}`,
      );

      for (const ot of this.objectTypes.values()) {
        await this.duckDB.query(
          `CREATE TABLE ${alias}.${escapeIdentifier(ot.name)} AS SELECT * FROM ${escapeIdentifier(ot.viewName)}`,
        );
      }
      for (const lt of this.linkTypes.values()) {
        await this.duckDB.query(
          `CREATE TABLE ${alias}.${escapeIdentifier(lt.name)} AS SELECT * FROM ${escapeIdentifier(lt.viewName)}`,
        );
      }

      await this.duckDB.query(`DETACH ${alias}`);

      const buffer = await this.duckDB.copyFileToBuffer(fileName);
      const copy = new Uint8Array(buffer.byteLength);
      copy.set(buffer);
      return {
        fileName,
        blob: new Blob([copy], { type: "application/octet-stream" }),
      };
    } finally {
      try {
        await this.duckDB.dropFile(fileName);
      } catch {
        // Игнорируем ошибку очистки
      }
    }
  }
}
