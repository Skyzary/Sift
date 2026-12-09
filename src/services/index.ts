import OPFSStorage from "@/storage/opfs";
import { duckdbWorker } from "@/engine/duckdb-worker";
import { projectDb, type SiftDB } from "@/storage/project-db";
import { DataSetService } from "./dataset-service";
import { ExportService } from "./export-service";
import { PipelineService } from "./pipeline-service";
import { ProjectService } from "./project-service";

let opfsStorageInstance: OPFSStorage | null = null;
let dataSetServiceInstance: DataSetService | null = null;
let pipelineServiceInstance: PipelineService | null = null;
let projectServiceInstance: ProjectService | null = null;
let exportServiceInstance: ExportService | null = null;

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

export function getPipelineService(): PipelineService {
  if (!pipelineServiceInstance) {
    pipelineServiceInstance = new PipelineService(duckDB);
  }
  return pipelineServiceInstance;
}

export function createPipelineService(worker = duckDB): PipelineService {
  return new PipelineService(worker);
}

export function getProjectService(): ProjectService {
  if (!projectServiceInstance) {
    projectServiceInstance = new ProjectService(projectDb);
  }
  return projectServiceInstance;
}

export function createProjectService(db: SiftDB = projectDb): ProjectService {
  return new ProjectService(db);
}

export function getExportService(): ExportService {
  if (!exportServiceInstance) {
    exportServiceInstance = new ExportService(duckDB, getPipelineService());
  }
  return exportServiceInstance;
}

export function createExportService(
  worker = duckDB,
  pipeline = getPipelineService(),
): ExportService {
  return new ExportService(worker, pipeline);
}
