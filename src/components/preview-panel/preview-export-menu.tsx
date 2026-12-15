import { useEffect, useRef, useState } from "react";
import { ChevronDown, Code2, Download } from "lucide-react";
import type { ExportFormat } from "@/services/export-service";
import styles from "./preview-panel.module.css";

interface PreviewExportMenuProps {
  isExporting: boolean;
  exportDisabled: boolean;
  onExport: (format: ExportFormat) => void;
  previewSql: string | null;
  showSql: boolean;
  onToggleSql: () => void;
}

const EXPORT_OPTIONS: { format: ExportFormat; label: string }[] = [
  { format: "csv", label: "CSV (.csv)" },
  { format: "xlsx", label: "Excel (.xlsx)" },
  { format: "parquet", label: "Parquet (.parquet)" },
  { format: "json", label: "JSON (.json)" },
  { format: "duckdb", label: "DuckDB (.duckdb)" },
];

export function PreviewExportMenu({
  isExporting,
  exportDisabled,
  onExport,
  previewSql,
  showSql,
  onToggleSql,
}: PreviewExportMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <div className={styles.menuWrapper} ref={menuRef}>
      <button
        type="button"
        className={`${styles.toggleBtn} ${
          showSql ? styles.toggleBtnActive : ""
        }`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
      >
        <Download size={13} />
        {isExporting ? "Экспорт…" : "Экспорт"}
        <ChevronDown size={12} />
      </button>
      {menuOpen && (
        <div className={styles.dropdownMenu} role="menu">
          {EXPORT_OPTIONS.map(({ format, label }) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              className={styles.dropdownItem}
              disabled={exportDisabled}
              onClick={() => {
                setMenuOpen(false);
                onExport(format);
              }}
            >
              <Download size={13} />
              {label}
            </button>
          ))}
          {previewSql && (
            <>
              <div className={styles.dropdownDivider} />
              <button
                type="button"
                role="menuitem"
                className={styles.dropdownItem}
                onClick={() => {
                  setMenuOpen(false);
                  onToggleSql();
                }}
              >
                <Code2 size={13} />
                {showSql ? "Скрыть SQL" : "Показать SQL"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
