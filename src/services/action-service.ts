import { z } from "zod";
import {
  projectDb,
  type AuditLogEntry,
  type ManualLinkRecord,
} from "@/storage/project-db";
import type { OntologyService } from "./ontology-service";

const EditPropertySchema = z.object({
  typeName: z.string().trim().min(1, "Укажите тип объекта"),
  primaryKey: z.string().trim().min(1, "Укажите первичный ключ"),
  property: z.string().trim().min(1, "Укажите свойство"),
  newValue: z.string(),
});

const CreateLinkSchema = z.object({
  linkName: z.string().trim().min(1, "Укажите имя связи"),
  sourceType: z.string().trim().min(1, "Укажите исходный тип"),
  sourcePk: z.string().trim().min(1, "Укажите исходный ключ"),
  targetType: z.string().trim().min(1, "Укажите целевой тип"),
  targetPk: z.string().trim().min(1, "Укажите целевой ключ"),
});

export interface ActionStorageAdapter {
  addAuditLog: (entry: Omit<AuditLogEntry, "id">) => Promise<unknown>;
  addManualLink: (link: Omit<ManualLinkRecord, "id">) => Promise<unknown>;
  getAuditLog: (limit: number) => Promise<AuditLogEntry[]>;
}

const defaultActionStorage: ActionStorageAdapter = {
  addAuditLog: (entry) => projectDb.auditLog.add(entry),
  addManualLink: (link) => projectDb.manualLinks.add(link),
  getAuditLog: (limit) =>
    projectDb.auditLog.orderBy("timestamp").reverse().limit(limit).toArray(),
};

export class ActionService {
  private readonly ontologyService: OntologyService;
  private readonly storage: ActionStorageAdapter;

  constructor(
    ontologyService: OntologyService,
    storage: ActionStorageAdapter = defaultActionStorage,
  ) {
    this.ontologyService = ontologyService;
    this.storage = storage;
  }

  async editProperty(input: z.infer<typeof EditPropertySchema>): Promise<void> {
    const parsed = EditPropertySchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные");
    }

    const { typeName, primaryKey, property, newValue } = parsed.data;
    const meta = this.ontologyService.getObjectType(typeName);
    if (!meta) {
      throw new Error(`Тип объекта "${typeName}" не найден`);
    }

    if (property === meta.primaryKey) {
      throw new Error("Нельзя изменять первичный ключ (Primary Key)");
    }

    const allowedCols = new Set(
      [
        meta.titleColumn,
        ...meta.properties,
        ...meta.links.map((l) => l.foreignKey),
      ]
        .map((c) => c.trim())
        .filter((c) => c.length > 0 && c !== meta.primaryKey),
    );
    if (!allowedCols.has(property)) {
      throw new Error(
        `Свойство "${property}" отсутствует в типе "${typeName}"`,
      );
    }

    const current = await this.ontologyService.getObject(typeName, primaryKey);
    if (!current) {
      throw new Error(`Объект "${typeName}#${primaryKey}" не найден`);
    }
    const oldValue = current.properties[property] ?? "";

    await this.storage.addAuditLog({
      timestamp: Date.now(),
      actionType: "edit_property",
      typeName,
      primaryKey,
      property,
      oldValue,
      newValue,
    });
  }

  async createLink(input: z.infer<typeof CreateLinkSchema>): Promise<void> {
    const parsed = CreateLinkSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message ?? "Некорректные данные");
    }

    const { linkName, sourceType, sourcePk, targetType, targetPk } =
      parsed.data;

    if (!this.ontologyService.getObjectType(sourceType)) {
      throw new Error(`Исходный тип объекта "${sourceType}" не найден`);
    }
    if (!this.ontologyService.getObjectType(targetType)) {
      throw new Error(`Целевой тип объекта "${targetType}" не найден`);
    }

    const [sourceObj, targetObj] = await Promise.all([
      this.ontologyService.getObject(sourceType, sourcePk),
      this.ontologyService.getObject(targetType, targetPk),
    ]);
    if (!sourceObj) {
      throw new Error(`Исходный объект "${sourceType}#${sourcePk}" не найден`);
    }
    if (!targetObj) {
      throw new Error(`Целевой объект "${targetType}#${targetPk}" не найден`);
    }

    await this.storage.addManualLink({
      linkName,
      sourceType,
      sourcePk,
      targetType,
      targetPk,
    });

    await this.storage.addAuditLog({
      timestamp: Date.now(),
      actionType: "create_link",
      typeName: sourceType,
      primaryKey: sourcePk,
      linkName,
      targetType,
      targetPk,
    });
  }

  async getAuditLog(limit = 200): Promise<AuditLogEntry[]> {
    const safeLimit = Number.isFinite(limit)
      ? Math.max(1, Math.floor(limit))
      : 200;
    return this.storage.getAuditLog(safeLimit);
  }
}
