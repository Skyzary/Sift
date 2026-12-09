import OPFSStorage from "@/storage/opfs";
import DuckDBWorker from "@/engine/duckdb-worker";
import { DataSetService } from "./dataset-service";
export const opfsStorage = new OPFSStorage();
export const duckDB = new DuckDBWorker();
export const dataSetService = new DataSetService(opfsStorage, duckDB);
