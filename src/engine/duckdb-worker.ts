import * as duckdb from "@duckdb/duckdb-wasm";
import duckdb_wasm from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import mvp_worker from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import duckdb_wasm_eh from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import eh_worker from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";

const MANUAL_BUNDLES: duckdb.DuckDBBundles = {
  mvp: {
    mainModule: duckdb_wasm,
    mainWorker: mvp_worker,
  },
  eh: {
    mainModule: duckdb_wasm_eh,
    mainWorker: eh_worker,
  },
};

export default class DuckDBWorker {
  private db: duckdb.AsyncDuckDB | null = null;
  private conn: duckdb.AsyncDuckDBConnection | null = null;
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;

  /**
   * Инициализирует DuckDB-WASM в Web Worker.
   * Повторные и параллельные вызовы безопасно переиспользуют одну инициализацию.
   */
  async init(): Promise<void> {
    if (this.db && this.conn) {
      return;
    }

    if (!this.initPromise) {
      this.initPromise = this.createInstance().catch((error) => {
        this.initPromise = null;
        throw error;
      });
    }

    return this.initPromise;
  }

  private async createInstance(): Promise<void> {
    const bundle = await duckdb.selectBundle(MANUAL_BUNDLES);
    if (!bundle.mainWorker) {
      throw new Error("DuckDB worker bundle not found");
    }
    const worker = new Worker(bundle.mainWorker);
    const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
    const db = new duckdb.AsyncDuckDB(logger, worker);

    await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
    const conn = await db.connect();

    this.worker = worker;
    this.db = db;
    this.conn = conn;
  }

  private async ensureInitialized(): Promise<{
    db: duckdb.AsyncDuckDB;
    conn: duckdb.AsyncDuckDBConnection;
  }> {
    await this.init();
    if (!this.db || !this.conn) {
      throw new Error("DuckDB is not initialized");
    }
    return { db: this.db, conn: this.conn };
  }

  /**
   * Выполняет SQL-запрос и возвращает строки как массив обычных JS-объектов.
   */
  async query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    const { conn } = await this.ensureInitialized();
    const result = await conn.query(sql);
    return result.toArray().map((row) => row.toJSON() as T);
  }

  /**
   * Регистрирует файл из браузера (CSV, Parquet, JSON и т.д.) без полного копирования в память.
   */
  async registerFile(name: string, file: File): Promise<void> {
    const { db } = await this.ensureInitialized();
    await db.registerFileHandle(
      name,
      file,
      duckdb.DuckDBDataProtocol.BROWSER_FILEREADER,
      true,
    );
  }

  /**
   * Регистрирует бинарный буфер в виртуальной ФС DuckDB.
   */
  async registerBuffer(name: string, buffer: Uint8Array): Promise<void> {
    const { db } = await this.ensureInitialized();
    await db.registerFileBuffer(name, buffer);
  }

  /**
   * Регистрирует текстовый файл (например, JSON) в виртуальной ФС DuckDB.
   */
  async registerFileText(name: string, text: string): Promise<void> {
    const { db } = await this.ensureInitialized();
    await db.registerFileText(name, text);
  }

  /**
   * Копирует файл из виртуальной ФС DuckDB в Uint8Array.
   */
  async copyFileToBuffer(name: string): Promise<Uint8Array> {
    const { db } = await this.ensureInitialized();
    return db.copyFileToBuffer(name);
  }

  /**
   * Удаляет зарегистрированный файл из виртуальной ФС DuckDB.
   */
  async dropFile(name: string): Promise<void> {
    const { db } = await this.ensureInitialized();
    await db.dropFile(name);
  }

  /**
   * Закрывает соединение и завершает работу Web Worker.
   */
  async terminate(): Promise<void> {
    const conn = this.conn;
    const db = this.db;
    const worker = this.worker;

    this.conn = null;
    this.db = null;
    this.worker = null;
    this.initPromise = null;

    if (conn) {
      await conn.close();
    }
    if (db) {
      await db.terminate();
    }
    if (worker) {
      worker.terminate();
    }
  }
}

export const duckdbWorker = new DuckDBWorker();
