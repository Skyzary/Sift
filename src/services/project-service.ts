import {
  SerializedGraphSchema,
  serializeGraph,
  type SerializedGraph,
} from "@/engine/graph-schema";
import { projectDb, type SiftDB } from "@/storage/project-db";

const CURRENT_GRAPH_ID = "current";

export class ProjectService {
  private readonly db: Pick<SiftDB, "graphs" | "tables" | "transaction">;

  constructor(
    db: Pick<SiftDB, "graphs" | "tables" | "transaction"> = projectDb,
  ) {
    this.db = db;
  }

  async saveGraph(
    nodes: Parameters<typeof serializeGraph>[0],
    edges: Parameters<typeof serializeGraph>[1],
  ): Promise<void> {
    const graph = serializeGraph(nodes, edges);
    await this.db.graphs.put({
      id: CURRENT_GRAPH_ID,
      graph,
      updatedAt: Date.now(),
    });
  }

  async loadGraph(): Promise<SerializedGraph | null> {
    const record = await this.db.graphs.get(CURRENT_GRAPH_ID);
    if (!record) {
      return null;
    }
    const parsed = SerializedGraphSchema.safeParse(record.graph);
    if (!parsed.success) {
      console.warn(
        "[ProjectService] Stored graph failed schema validation:",
        parsed.error,
      );
      return null;
    }
    return parsed.data;
  }

  exportProjectJson(
    nodes: Parameters<typeof serializeGraph>[0],
    edges: Parameters<typeof serializeGraph>[1],
  ): string {
    return JSON.stringify(serializeGraph(nodes, edges), null, 2);
  }

  parseProjectJson(text: string): SerializedGraph {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error("Некорректный JSON-файл проекта");
    }

    const parsed = SerializedGraphSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error("Формат файла проекта не соответствует схеме Sift v1");
    }
    return parsed.data;
  }

  async clearProject(): Promise<void> {
    const tables = this.db.tables;
    await this.db.transaction("rw", tables, async () => {
      for (const table of tables) {
        await table.clear();
      }
    });
  }
}
