import OPFSStorage from "@/storage/opfs";
import { duckdbWorker } from "@/engine/duckdb-worker";
import { DataSetService } from "./dataset-service";

let opfsStorageInstance: OPFSStorage | null = null;
let dataSetServiceInstance: DataSetService | null = null;

export const duckDB = duckdbWorker;

export function getOPFSStorage(): OPFSStorage {
  if (!opfsStorageInstance) {
    opfsStorageInstance = new OPFSStorage();
  }
  return opfsStorageInstance;
}

export function getDataSetService(): DataSetService {
  if (!dataSetServiceInstance) {
    dataSetServiceInstance = new DataSetService(getOPFSStorage(), duckDB);
  }
  return dataSetServiceInstance;
}

export function createDataSetService(
  storage: OPFSStorage = getOPFSStorage(),
  worker = duckDB,
): DataSetService {
  return new DataSetService(storage, worker);
}
