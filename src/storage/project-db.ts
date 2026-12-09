import Dexie, { type Table } from "dexie";
import type { SerializedGraph } from "@/engine/graph-schema";

export interface StoredGraphRecord {
  id: string;
  graph: SerializedGraph;
  updatedAt: number;
}

export class SiftDB extends Dexie {
  graphs!: Table<StoredGraphRecord, string>;

  constructor() {
    super("sift-db");
    this.version(1).stores({
      graphs: "id",
    });
  }
}

export const projectDb = new SiftDB();
