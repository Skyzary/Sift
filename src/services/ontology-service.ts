import DuckDBWorker from "@/engine/duckdb-worker";
import { compilePipelineToSql } from "@/engine/sql-compiler";
import { escapeIdentifier, escapeSqlString } from "@/engine/sql-utils";
import type {
  GraphEdge,
  GraphNode,
  ObjectFkLink,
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
  totalCount: number;
  objects: ObjectInstance[];
}

export type SearchAroundOperator =
  | "contains"
  | "equals"
  | "starts_with"
  | "not_equals"
  | "gt"
  | "gte"
  | "lt"
  | "lte";

export interface SearchAroundOptions {
  targetType?: string;
  property?: string;
  operator?: SearchAroundOperator;
  query?: string;
  limit?: number;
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
    const [outgoing, incoming] = await Promise.all([
      projectDb.manualLinks
        .where("[sourceType+sourcePk]")
        .equals([typeName, pk])
        .toArray(),
      projectDb.manualLinks
        .where("[targetType+targetPk]")
        .equals([typeName, pk])
        .toArray(),
    ]);
    return [...outgoing, ...incoming];
  },
};

export function sanitizeViewName(
  prefix: string,
  name: string,
  suffix?: string,
): string {
  const clean = name
    .trim()
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const cleanSuffix = suffix
    ? `_${suffix.replace(/[^a-zA-Z0-9_]+/g, "_")}`
    : "";
  return `${prefix}${clean || "unnamed"}${cleanSuffix}`;
}

function escapeLikePattern(q: string): string {
  return q.replace(/[%_\\]/g, "\\$&");
}

function toArrayBufferView(buffer: Uint8Array): Uint8Array<ArrayBuffer> {
  if (buffer.buffer instanceof ArrayBuffer) {
    return buffer as Uint8Array<ArrayBuffer>;
  }
  return new Uint8Array(buffer);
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

  async reset(): Promise<void> {
    const viewNames = [
      ...Array.from(this.objectTypes.values(), (t) => t.viewName),
      ...Array.from(this.linkTypes.values(), (l) => l.viewName),
    ];
    this.objectTypes.clear();
    this.linkTypes.clear();
    await Promise.all(
      viewNames.map((viewName) =>
        this.duckDB
          .query(`DROP VIEW IF EXISTS ${escapeIdentifier(viewName)}`)
          .catch(() => {}),
      ),
    );
  }

  async build(
    nodes: GraphNode[],
    edges: GraphEdge[],
  ): Promise<{ objectTypes: ObjectTypeMeta[]; linkTypes: LinkTypeMeta[] }> {
    const nextObjectTypes = new Map<string, ObjectTypeMeta>();
    const nextLinkTypes = new Map<string, LinkTypeMeta>();

    try {
      let nodeIndex = 0;
      for (const node of nodes) {
        if (node.data.kind !== "objectType" && node.data.kind !== "linkType") {
          continue;
        }
        nodeIndex += 1;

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

        const suffix = `${nodeIndex}_${node.id}`;

        if (node.data.kind === "objectType") {
          const data = node.data;
          const name = data.name.trim();
          if (nextObjectTypes.has(name)) {
            throw new Error(`Дублирующееся имя Object Type: "${name}"`);
          }
          const viewName = sanitizeViewName("onto_obj_", name, suffix);
          await this.duckDB.query(
            `CREATE OR REPLACE TEMP VIEW ${escapeIdentifier(viewName)} AS ${sql}`,
          );
          const meta: ObjectTypeMeta = {
            name,
            viewName,
            primaryKey: data.primaryKey.trim(),
            titleColumn: data.titleColumn.trim() || data.primaryKey.trim(),
            properties: data.properties,
            links: data.links,
          };
          nextObjectTypes.set(meta.name, meta);
        } else {
          const data = node.data;
          const name = data.name.trim();
          if (nextLinkTypes.has(name)) {
            throw new Error(`Дублирующееся имя Link Type: "${name}"`);
          }
          const viewName = sanitizeViewName("onto_link_", name, suffix);
          await this.duckDB.query(
            `CREATE OR REPLACE TEMP VIEW ${escapeIdentifier(viewName)} AS ${sql}`,
          );
          const meta: LinkTypeMeta = {
            name,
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
    } catch (error) {
      this.objectTypes = new Map();
      this.linkTypes = new Map();
      throw error;
    }
  }

  private async getOverridesMap(
    typeName: string,
  ): Promise<Map<string, Record<string, string>>> {
    const entries = await this.storage.getAuditLogsForType(typeName);
    entries.sort(
      (a, b) => a.timestamp - b.timestamp || (a.id ?? 0) - (b.id ?? 0),
    );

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
        if (k === meta.primaryKey) {
          continue;
        }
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

  private hydrateRows(
    meta: ObjectTypeMeta,
    rows: Record<string, unknown>[],
    overridesMap: Map<string, Record<string, string>>,
  ): ObjectInstance[] {
    return rows.map((row) => {
      const pk = String(row[meta.primaryKey] ?? "");
      return this.toInstance(meta, row, overridesMap.get(pk));
    });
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

    const safeLimit = Number.isFinite(limit)
      ? Math.max(1, Math.floor(limit))
      : 50;
    const view = escapeIdentifier(meta.viewName);
    const titleCol = escapeIdentifier(meta.titleColumn);
    const pkCol = escapeIdentifier(meta.primaryKey);
    const trimmed = query.trim();

    if (trimmed.length === 0) {
      const [rows, overridesMap] = await Promise.all([
        this.duckDB.query<Record<string, unknown>>(
          `SELECT * FROM ${view} LIMIT ${safeLimit}`,
        ),
        this.getOverridesMap(typeName),
      ]);
      return this.hydrateRows(meta, rows, overridesMap);
    }

    const overridesMap = await this.getOverridesMap(typeName);
    const lowerQuery = trimmed.toLowerCase();

    const matchingOverridePks: string[] = [];
    const excludedOverridePks: string[] = [];

    for (const [pk, overrides] of overridesMap.entries()) {
      if (meta.titleColumn in overrides) {
        const overriddenTitle = overrides[meta.titleColumn] ?? "";
        if (overriddenTitle.toLowerCase().includes(lowerQuery)) {
          matchingOverridePks.push(pk);
        }
        // Exclude from SQL ILIKE so we neither duplicate matching overrides
        // nor include rows whose original title matched but overridden title doesn't.
        excludedOverridePks.push(pk);
      }
    }

    const overrideInstances =
      matchingOverridePks.length > 0
        ? await this.fetchByPks(
            typeName,
            matchingOverridePks.slice(0, safeLimit),
            overridesMap,
          )
        : [];

    const remaining = safeLimit - overrideInstances.length;
    if (remaining <= 0) {
      return overrideInstances.slice(0, safeLimit);
    }

    const likeClause = `CAST(${titleCol} AS VARCHAR) ILIKE ${escapeSqlString(`%${escapeLikePattern(trimmed)}%`)} ESCAPE '\\'`;
    const excludeClause =
      excludedOverridePks.length > 0
        ? ` AND CAST(${pkCol} AS VARCHAR) NOT IN (${excludedOverridePks.map(escapeSqlString).join(", ")})`
        : "";

    const rows = await this.duckDB.query<Record<string, unknown>>(
      `SELECT * FROM ${view} WHERE ${likeClause}${excludeClause} LIMIT ${remaining}`,
    );

    return [
      ...overrideInstances,
      ...this.hydrateRows(meta, rows, overridesMap),
    ].slice(0, safeLimit);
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
    preloadedOverrides?: Map<string, Record<string, string>>,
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
      preloadedOverrides
        ? Promise.resolve(preloadedOverrides)
        : this.getOverridesMap(typeName),
    ]);

    return this.hydrateRows(meta, rows, overridesMap);
  }

  private async queryLinkTypePks(
    viewName: string,
    matchCol: string,
    selectCol: string,
    primaryKey: string,
  ): Promise<string[]> {
    const view = escapeIdentifier(viewName);
    const rows = await this.duckDB.query<Record<string, unknown>>(
      `SELECT DISTINCT CAST(${escapeIdentifier(selectCol)} AS VARCHAR) AS k FROM ${view} WHERE CAST(${escapeIdentifier(matchCol)} AS VARCHAR) = ${escapeSqlString(primaryKey)}`,
    );
    return rows.map((r) => String(r.k ?? "")).filter(Boolean);
  }

  async searchAround(
    typeName: string,
    primaryKey: string,
    options?: SearchAroundOptions,
  ): Promise<SearchAroundGroup[]> {
    const meta = this.objectTypes.get(typeName);
    if (!meta) {
      return [];
    }

    const instance = await this.getObject(typeName, primaryKey);
    if (!instance) {
      return [];
    }

    const MAX_SEARCH_AROUND_LIMIT = 500;
    const rawLimit = options?.limit ?? 50;
    const limit = Number.isFinite(rawLimit)
      ? Math.min(MAX_SEARCH_AROUND_LIMIT, Math.max(1, Math.floor(rawLimit)))
      : 50;
    const targetTypeFilter = (options?.targetType ?? "").trim();
    const propertyFilter = (options?.property ?? "").trim();
    const operator: SearchAroundOperator = options?.operator ?? "contains";
    const normalizedQuery = (options?.query ?? "").trim().toLowerCase();

    const overridesCache = new Map<
      string,
      Map<string, Record<string, string>>
    >();
    const getCachedOverrides = async (
      targetType: string,
    ): Promise<Map<string, Record<string, string>>> => {
      let cached = overridesCache.get(targetType);
      if (!cached) {
        cached = await this.getOverridesMap(targetType);
        overridesCache.set(targetType, cached);
      }
      return cached;
    };

    const queryNum =
      normalizedQuery !== "" ? Number(normalizedQuery) : Number.NaN;
    const isNumericQuery =
      normalizedQuery !== "" && Number.isFinite(queryNum);

    const compareValues = (rawVal: string): number | null => {
      const trimmedVal = rawVal.trim();
      if (trimmedVal === "" || normalizedQuery === "") {
        return null;
      }
      if (isNumericQuery) {
        const aNum = Number(trimmedVal);
        if (!Number.isFinite(aNum)) {
          return null;
        }
        return aNum - queryNum;
      }
      const val = trimmedVal.toLowerCase();
      if (val < normalizedQuery) return -1;
      if (val > normalizedQuery) return 1;
      return 0;
    };

    const matchesValue = (rawVal: string): boolean => {
      const val = rawVal.toLowerCase();
      switch (operator) {
        case "equals":
          return val === normalizedQuery;
        case "starts_with":
          return val.startsWith(normalizedQuery);
        case "not_equals":
          return rawVal.trim() !== "" && val !== normalizedQuery;
        case "gt": {
          const cmp = compareValues(rawVal);
          return cmp !== null && cmp > 0;
        }
        case "gte": {
          const cmp = compareValues(rawVal);
          return cmp !== null && cmp >= 0;
        }
        case "lt": {
          const cmp = compareValues(rawVal);
          return cmp !== null && cmp < 0;
        }
        case "lte": {
          const cmp = compareValues(rawVal);
          return cmp !== null && cmp <= 0;
        }
        case "contains":
        default:
          return val.includes(normalizedQuery);
      }
    };

    const filterAndSlice = (
      rawObjects: ObjectInstance[],
    ): { totalCount: number; objects: ObjectInstance[] } => {
      const shouldFilter =
        normalizedQuery !== "" ||
        (propertyFilter !== "" &&
          (operator === "equals" || operator === "not_equals"));

      const matched = shouldFilter
        ? rawObjects.filter((obj) => {
            if (propertyFilter) {
              if (!Object.hasOwn(obj.properties, propertyFilter)) {
                return false;
              }
              const rawVal = obj.properties[propertyFilter];
              if (normalizedQuery === "") {
                return operator === "equals"
                  ? rawVal.trim() === ""
                  : rawVal.trim() !== "";
              }
              return matchesValue(rawVal);
            }

            const fields = [
              obj.title,
              obj.primaryKey,
              ...Object.values(obj.properties),
            ];
            if (operator === "not_equals") {
              return !fields.some((v) => v.toLowerCase() === normalizedQuery);
            }
            return fields.some((v) => matchesValue(v));
          })
        : rawObjects;
      return {
        totalCount: matched.length,
        objects: matched.slice(0, limit),
      };
    };

    const groups: SearchAroundGroup[] = [];

    // 1. Outgoing FK links from this Object Type
    for (const link of meta.links) {
      if (targetTypeFilter && link.targetObjectType !== targetTypeFilter) {
        continue;
      }
      const fkVal = instance.properties[link.foreignKey];
      if (!fkVal) {
        continue;
      }
      const overridesMap = await getCachedOverrides(link.targetObjectType);
      const raw = await this.fetchByPks(
        link.targetObjectType,
        [fkVal],
        overridesMap,
      );
      const { totalCount, objects } = filterAndSlice(raw);
      if (objects.length > 0) {
        groups.push({
          linkName: link.name,
          typeName: link.targetObjectType,
          totalCount,
          objects,
        });
      }
    }

    // 2. Incoming FK links from other Object Types (respecting FK overrides)
    for (const otherMeta of this.objectTypes.values()) {
      if (targetTypeFilter && otherMeta.name !== targetTypeFilter) {
        continue;
      }
      const matchingLinks = otherMeta.links.filter(
        (link) => link.targetObjectType === typeName && link.foreignKey.trim(),
      );
      if (matchingLinks.length === 0) {
        continue;
      }

      const overridesMap = await getCachedOverrides(otherMeta.name);
      const view = escapeIdentifier(otherMeta.viewName);
      const pkCol = escapeIdentifier(otherMeta.primaryKey);

      for (const link of matchingLinks) {
        const fkName = link.foreignKey;
        const fkCol = escapeIdentifier(fkName);

        const overriddenMatchPks: string[] = [];
        const overriddenExcludePks: string[] = [];
        for (const [pk, ov] of overridesMap.entries()) {
          if (fkName in ov) {
            if (ov[fkName] === primaryKey) {
              overriddenMatchPks.push(pk);
            }
            overriddenExcludePks.push(pk);
          }
        }

        const overrideObjects =
          overriddenMatchPks.length > 0
            ? await this.fetchByPks(
                otherMeta.name,
                overriddenMatchPks,
                overridesMap,
              )
            : [];

        const excludeClause =
          overriddenExcludePks.length > 0
            ? ` AND CAST(${pkCol} AS VARCHAR) NOT IN (${overriddenExcludePks.map(escapeSqlString).join(", ")})`
            : "";
        const rows = await this.duckDB.query<Record<string, unknown>>(
          `SELECT * FROM ${view} WHERE CAST(${fkCol} AS VARCHAR) = ${escapeSqlString(primaryKey)}${excludeClause}`,
        );
        const sqlObjects = this.hydrateRows(otherMeta, rows, overridesMap);

        const raw = [...overrideObjects, ...sqlObjects];
        const { totalCount, objects } = filterAndSlice(raw);
        if (objects.length > 0) {
          groups.push({
            linkName: link.name,
            typeName: otherMeta.name,
            totalCount,
            objects,
          });
        }
      }
    }

    // 3. M:N Link Types in both directions (deduplicating self-referencing link types)
    for (const lt of this.linkTypes.values()) {
      const isSource = lt.sourceObjectType === typeName;
      const isTarget = lt.targetObjectType === typeName;
      if (!isSource && !isTarget) {
        continue;
      }

      if (isSource && isTarget) {
        if (targetTypeFilter && typeName !== targetTypeFilter) {
          continue;
        }
        const [outPks, inPks] = await Promise.all([
          this.queryLinkTypePks(
            lt.viewName,
            lt.sourceKey,
            lt.targetKey,
            primaryKey,
          ),
          this.queryLinkTypePks(
            lt.viewName,
            lt.targetKey,
            lt.sourceKey,
            primaryKey,
          ),
        ]);
        const overridesMap = await getCachedOverrides(typeName);
        const raw = await this.fetchByPks(
          typeName,
          [...outPks, ...inPks],
          overridesMap,
        );
        const { totalCount, objects } = filterAndSlice(raw);
        if (objects.length > 0) {
          groups.push({ linkName: lt.name, typeName, totalCount, objects });
        }
        continue;
      }

      if (isSource) {
        if (targetTypeFilter && lt.targetObjectType !== targetTypeFilter) {
          continue;
        }
        const pks = await this.queryLinkTypePks(
          lt.viewName,
          lt.sourceKey,
          lt.targetKey,
          primaryKey,
        );
        const overridesMap = await getCachedOverrides(lt.targetObjectType);
        const raw = await this.fetchByPks(
          lt.targetObjectType,
          pks,
          overridesMap,
        );
        const { totalCount, objects } = filterAndSlice(raw);
        if (objects.length > 0) {
          groups.push({
            linkName: lt.name,
            typeName: lt.targetObjectType,
            totalCount,
            objects,
          });
        }
      } else if (isTarget) {
        if (targetTypeFilter && lt.sourceObjectType !== targetTypeFilter) {
          continue;
        }
        const pks = await this.queryLinkTypePks(
          lt.viewName,
          lt.targetKey,
          lt.sourceKey,
          primaryKey,
        );
        const overridesMap = await getCachedOverrides(lt.sourceObjectType);
        const raw = await this.fetchByPks(
          lt.sourceObjectType,
          pks,
          overridesMap,
        );
        const { totalCount, objects } = filterAndSlice(raw);
        if (objects.length > 0) {
          groups.push({
            linkName: lt.name,
            typeName: lt.sourceObjectType,
            totalCount,
            objects,
          });
        }
      }
    }

    // 4. Manual Links in IndexedDB (grouped by linkName + targetType to avoid N+1)
    const manualLinks = await this.storage.getManualLinksFor(
      typeName,
      primaryKey,
    );
    const manualBatches = new Map<
      string,
      { linkName: string; targetType: string; pks: string[] }
    >();
    for (const ml of manualLinks) {
      const isOutgoing =
        ml.sourceType === typeName && ml.sourcePk === primaryKey;
      const targetType = isOutgoing ? ml.targetType : ml.sourceType;
      if (targetTypeFilter && targetType !== targetTypeFilter) {
        continue;
      }
      const targetPk = isOutgoing ? ml.targetPk : ml.sourcePk;
      const key = `${ml.linkName}\0${targetType}`;
      const batch = manualBatches.get(key) ?? {
        linkName: ml.linkName,
        targetType,
        pks: [],
      };
      batch.pks.push(targetPk);
      manualBatches.set(key, batch);
    }

    for (const batch of manualBatches.values()) {
      const overridesMap = await getCachedOverrides(batch.targetType);
      const raw = await this.fetchByPks(
        batch.targetType,
        batch.pks,
        overridesMap,
      );
      const { totalCount, objects } = filterAndSlice(raw);
      if (objects.length > 0) {
        groups.push({
          linkName: batch.linkName,
          typeName: batch.targetType,
          totalCount,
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

    // Check table name uniqueness across ObjectTypes and LinkTypes
    const seenTableNames = new Set<string>();
    for (const ot of this.objectTypes.values()) {
      const key = ot.name.toLowerCase();
      if (seenTableNames.has(key)) {
        throw new Error(
          `Конфликт имени таблицы при экспорте: "${ot.name}"`,
        );
      }
      seenTableNames.add(key);
    }
    for (const lt of this.linkTypes.values()) {
      const key = lt.name.toLowerCase();
      if (seenTableNames.has(key)) {
        throw new Error(
          `Конфликт имени таблицы при экспорте: Link Type "${lt.name}" совпадает с именем Object Type`,
        );
      }
      seenTableNames.add(key);
    }

    const ts = Date.now();
    const uniqueSuffix = Math.random().toString(36).slice(2, 8);
    const fileName = `sift_ontology_${ts}.duckdb`;
    const dbAlias = `sift_onto_${ts}_${uniqueSuffix}`;
    const alias = escapeIdentifier(dbAlias);
    let attached = false;

    try {
      await this.duckDB.query(
        `ATTACH ${escapeSqlString(fileName)} AS ${alias}`,
      );
      attached = true;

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
      attached = false;

      const buffer = await this.duckDB.copyFileToBuffer(fileName);
      return {
        fileName,
        blob: new Blob([toArrayBufferView(buffer)], {
          type: "application/octet-stream",
        }),
      };
    } finally {
      if (attached) {
        try {
          await this.duckDB.query(`DETACH IF EXISTS ${alias}`);
        } catch {
          // Игнорируем ошибку отключения временной БД
        }
      }
      try {
        await this.duckDB.dropFile(fileName);
      } catch {
        // Игнорируем ошибку очистки
      }
    }
  }
}
