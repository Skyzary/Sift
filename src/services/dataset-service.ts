import OPFSStorage from "@/storage/opfs";
import DuckDBWorker from "@/engine/duckdb-worker";

export interface ColumnSchema {
  column_name: string;
  column_type: string;
  null: string;
}

export class DataSetService {
  private readonly opfsStorage: OPFSStorage;
  private readonly duckDB: DuckDBWorker;

  constructor(opfsStorage: OPFSStorage, duckDB: DuckDBWorker) {
    this.duckDB = duckDB;
    this.opfsStorage = opfsStorage;
  }

  private escapeSqlString(value: string): string {
    return value.replace(/'/g, "''");
  }

  async importFile(name: string, file: File): Promise<void> {
    const savedFile = await this.opfsStorage.saveFile(name, file);
    await this.duckDB.registerFile(name, savedFile);
  }

  async restoreFile(name: string): Promise<boolean> {
    const file = await this.opfsStorage.readFile(name);
    if (!file) {
      return false;
    }
    await this.duckDB.registerFile(name, file);
    return true;
  }

  async restoreAll(): Promise<string[]> {
    const files = await this.opfsStorage.listFiles();
    const restored: string[] = [];
    for (const name of files) {
      const ok = await this.restoreFile(name);
      if (ok) {
        restored.push(name);
      }
    }
    return restored;
  }

  async removeFile(name: string): Promise<boolean> {
    try {
      await this.duckDB.dropFile(name);
    } catch {
      // Файл мог не быть зарегистрирован в текущей сессии DuckDB
    }
    return this.opfsStorage.deleteFile(name);
  }

  async getPreview<T = Record<string, unknown>>(
    name: string,
    limit = 500,
  ): Promise<T[]> {
    const safeName = this.escapeSqlString(name);
    const safeLimit = Math.max(0, Math.floor(limit));
    return this.duckDB.query<T>(
      `SELECT * FROM '${safeName}' LIMIT ${safeLimit}`,
    );
  }

  async getSchema(name: string): Promise<ColumnSchema[]> {
    const safeName = this.escapeSqlString(name);
    return this.duckDB.query<ColumnSchema>(
      `DESCRIBE SELECT * FROM '${safeName}'`,
    );
  }

  async listFiles(): Promise<string[]> {
    return this.opfsStorage.listFiles();
  }
}
