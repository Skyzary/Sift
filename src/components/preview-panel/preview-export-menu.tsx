import type { ExportFormat } from "@/services/export-service";
import styles from "./preview-panel.module.css";

interface PreviewExportMenuProps {
  isExporting: boolean;
  disabled: boolean;
  onExport: (format: ExportFormat) => void;
}

const EXPORT_OPTIONS: ReadonlyArray<{ format: ExportFormat; label: string }> = [
  { format: "csv", label: "CSV (.csv)" },
  { format: "parquet", label: "Parquet (.parquet)" },
  { format: "json", label: "JSON (.json)" },
  { format: "xlsx", label: "Excel (.xlsx)" },
  { format: "duckdb", label: "DuckDB (.duckdb)" },
];

export function PreviewExportMenu({
  isExporting,
  disabled,
  onExport,
}: PreviewExportMenuProps) {
  return (
    <select
      className={styles.exportSelect}
      value=""
      disabled={disabled}
      aria-label="Экспорт результата"
      onChange={(e) => {
        const fmt = e.target.value as ExportFormat | "";
        if (fmt) onExport(fmt);
      }}
    >
      <option value="">{isExporting ? "Экспорт..." : "Экспорт ▾"}</option>
      {EXPORT_OPTIONS.map(({ format, label }) => (
        <option key={format} value={format}>
          {label}
        </option>
      ))}
    </select>
  );
}
