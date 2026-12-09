import { z } from "zod";
import { projectDb, type AuditLogEntry } from "@/storage/project-db";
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

export class ActionService {
  private readonly ontologyService: OntologyService;

  constructor(ontologyService: OntologyService) {
    this.ontologyService = ontologyService;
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

    const allowedCols = new Set([
      meta.primaryKey,
      meta.titleColumn,
      ...meta.properties,
      ...meta.links.map((l) => l.foreignKey),
    ]);
    if (!allowedCols.has(property)) {
      throw new Error(
        `Свойство "${property}" отсутствует в типе "${typeName}"`,
      );
    }

    const current = await this.ontologyService.getObject(typeName, primaryKey);
    const oldValue = current?.properties[property] ?? "";

    await projectDb.auditLog.add({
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

    await projectDb.manualLinks.add({
      linkName,
      sourceType,
      sourcePk,
      targetType,
      targetPk,
    });

    await projectDb.auditLog.add({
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
    return projectDb.auditLog
      .orderBy("timestamp")
      .reverse()
      .limit(limit)
      .toArray();
  }
}
