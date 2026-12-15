import Dexie, { type Table } from "dexie";
import type { SerializedGraph } from "@/engine/graph-schema";
import type {
  CustomNodeParam,
  CustomNodeSubgraphEdge,
  CustomNodeSubgraphNode,
} from "@/engine/types";

export interface CustomNodeTemplateRecord {
  id: string;
  name: string;
  description: string;
  params: CustomNodeParam[];
  nodes: CustomNodeSubgraphNode[];
  edges: CustomNodeSubgraphEdge[];
  entryNodeId: string;
  exitNodeId: string;
  exitOutputHandle?: string;
  updatedAt: number;
}

export interface StoredGraphRecord {
  id: string;
  graph: SerializedGraph;
  updatedAt: number;
}

export interface AuditLogEntry {
  id?: number;
  timestamp: number;
  actionType: "edit_property" | "create_link";
  typeName: string;
  primaryKey: string;
  property?: string;
  oldValue?: string;
  newValue?: string;
  linkName?: string;
  targetType?: string;
  targetPk?: string;
}

export interface ManualLinkRecord {
  id?: number;
  linkName: string;
  sourceType: string;
  sourcePk: string;
  targetType: string;
  targetPk: string;
}

export class SiftDB extends Dexie {
  graphs!: Table<StoredGraphRecord, string>;
  auditLog!: Table<AuditLogEntry, number>;
  manualLinks!: Table<ManualLinkRecord, number>;
  customNodeTemplates!: Table<CustomNodeTemplateRecord, string>;

  constructor() {
    super("sift-db");
    this.version(1).stores({
      graphs: "id",
    });
    this.version(2).stores({
      graphs: "id",
      auditLog: "++id, timestamp, typeName, primaryKey",
      manualLinks: "++id, sourceType, sourcePk, targetType, targetPk",
    });
    this.version(3).stores({
      graphs: "id",
      auditLog: "++id, timestamp, typeName, primaryKey, [typeName+primaryKey]",
      manualLinks:
        "++id, sourceType, sourcePk, targetType, targetPk, [sourceType+sourcePk], [targetType+targetPk]",
    });
    this.version(4).stores({
      graphs: "id",
      auditLog: "++id, timestamp, typeName, primaryKey, [typeName+primaryKey]",
      manualLinks:
        "++id, sourceType, sourcePk, targetType, targetPk, [sourceType+sourcePk], [targetType+targetPk]",
      customNodeTemplates: "id, name, updatedAt",
    });
  }

  async clearOntologyData(): Promise<void> {
    await Promise.all([this.auditLog.clear(), this.manualLinks.clear()]);
  }
}

export const projectDb = new SiftDB();
