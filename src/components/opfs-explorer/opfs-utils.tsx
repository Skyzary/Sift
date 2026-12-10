import {
  Database,
  FileJson,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import styles from "./opfs-explorer.module.css";

export type FileSortBy =
  | "name-asc"
  | "name-desc"
  | "size-desc"
  | "size-asc"
  | "date-desc"
  | "date-asc";

export const PREVIEW_MAX_BYTES = 16_384;
export const PREVIEW_ROW_LIMIT = 100;

const TABULAR_EXTENSIONS = [".csv", ".parquet", ".json"];
const TEXT_EXTENSIONS = [".csv", ".json", ".txt", ".sql", ".tsv", ".md"];

export function isTabularFile(name: string): boolean {
  const lower = name.toLowerCase();
  return TABULAR_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isTextFile(name: string): boolean {
  const lower = name.toLowerCase();
  return TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDate(timestamp: number): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleString();
}

export function formatCellValue(value: unknown): { text: string; isNull: boolean } {
  if (value === null || value === undefined) {
    return { text: "NULL", isNull: true };
  }
  if (typeof value === "object") {
    try {
      return {
        text: JSON.stringify(value, (_, v: unknown) =>
          typeof v === "bigint" ? v.toString() : v,
        ),
        isNull: false,
      };
    } catch {
      return { text: String(value), isNull: false };
    }
  }
  return { text: String(value), isNull: false };
}

export function makeUniqueFileName(
  baseName: string,
  existingNames: Set<string>,
): string {
  const dotIdx = baseName.lastIndexOf(".");
  const stem = dotIdx > 0 ? baseName.slice(0, dotIdx) : baseName;
  const ext = dotIdx > 0 ? baseName.slice(dotIdx) : "";
  let candidate = `${stem}_copy${ext}`;
  let i = 2;
  while (existingNames.has(candidate)) {
    candidate = `${stem}_copy_${i}${ext}`;
    i += 1;
  }
  return candidate;
}

export function FileTypeIcon({
  name,
  size = 16,
}: {
  name: string;
  size?: number;
}) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".xlsx")) {
    return <FileSpreadsheet size={size} className={styles.iconCsv} />;
  }
  if (lower.endsWith(".json")) {
    return <FileJson size={size} className={styles.iconJson} />;
  }
  if (lower.endsWith(".parquet") || lower.endsWith(".duckdb")) {
    return <Database size={size} className={styles.iconDb} />;
  }
  return <FileText size={size} className={styles.iconText} />;
}
