import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  ChevronDown,
  Code2,
  Download,
  Maximize2,
  Minimize2,
  RotateCcw,
  Table2,
} from "lucide-react";
import { ExpandableSearch } from "@/components/expandable-search/expandable-search";
import type { ExportFormat } from "@/services/export-service";
import styles from "./preview-panel.module.css";

interface PreviewToolbarProps {
  title: string;
  error: string | null;
  isLoadingPreview: boolean;
  totalRows: number;
  unfilteredRowsCount: number;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  outputs: string[];
  previewOutput: string | null;
  onSelectOutput: (handleId: string) => void;
  viewMode: "table" | "chart";
  onViewModeChange: (mode: "table" | "chart") => void;
  sortRulesCount: number;
  onClearSort: () => void;
  previewSql: string | null;
  showSql: boolean;
  onToggleSql: () => void;
  isExporting: boolean;
  onExport: (format: ExportFormat) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

const EXPORT_OPTIONS: { format: ExportFormat; label: string }[] = [
  { format: "csv", label: "CSV (.csv)" },
  { format: "xlsx", label: "Excel (.xlsx)" },
  { format: "parquet", label: "Parquet (.parquet)" },
  { format: "json", label: "JSON (.json)" },
  { format: "duckdb", label: "DuckDB (.duckdb)" },
];

export function PreviewToolbar({
  title,
  error,
  isLoadingPreview,
  totalRows,
  unfilteredRowsCount,
  searchQuery,
  onSearchChange,
  outputs,
  previewOutput,
  onSelectOutput,
  viewMode,
  onViewModeChange,
  sortRulesCount,
  onClearSort,
  previewSql,
  showSql,
  onToggleSql,
  isExporting,
  onExport,
  isFullscreen,
  onToggleFullscreen,
}: PreviewToolbarProps) {
  const hasMultipleOutputs = outputs.length > 1;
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

  const exportDisabled = isExporting || isLoadingPreview || Boolean(error);

  return (
    <div className={styles.toolbar}>
      <div className={styles.toolbarLeft}>
        <span className={styles.toolbarTitle}>{title}</span>
        {!error && (
          <span className={styles.rowCount}>
            {isLoadingPreview
              ? "Загрузка…"
              : searchQuery.trim()
                ? `${totalRows} / ${unfilteredRowsCount}`
                : `${totalRows} строк`}
          </span>
        )}
      </div>

      <div className={styles.toolbarRight}>
        {hasMultipleOutputs && (
          <div className={styles.outputSwitch}>
            {outputs.map((handleId) => {
              const active = (previewOutput ?? outputs[0]) === handleId;
              return (
                <button
                  key={handleId}
                  type="button"
                  className={`${styles.toggleBtn} ${
                    active ? styles.toggleBtnActive : ""
                  }`}
                  onClick={() => onSelectOutput(handleId)}
                >
                  {handleId}
                </button>
              );
            })}
          </div>
        )}

        {viewMode === "table" && (
          <ExpandableSearch
            value={searchQuery}
            onChange={onSearchChange}
            placeholder="Поиск по таблице..."
            width={165}
          />
        )}

        {viewMode === "table" && sortRulesCount > 0 && (
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onClearSort}
            title={`Сбросить сортировку (${sortRulesCount})`}
            aria-label={`Сбросить сортировку (${sortRulesCount})`}
          >
            <RotateCcw size={13} />
          </button>
        )}

        <div className={styles.outputSwitch}>
          <button
            type="button"
            className={`${styles.toggleBtn} ${
              viewMode === "table" ? styles.toggleBtnActive : ""
            }`}
            onClick={() => onViewModeChange("table")}
          >
            <Table2 size={13} />
            Таблица
          </button>
          <button
            type="button"
            className={`${styles.toggleBtn} ${
              viewMode === "chart" ? styles.toggleBtnActive : ""
            }`}
            onClick={() => onViewModeChange("chart")}
          >
            <BarChart3 size={13} />
            Диаграмма
          </button>
        </div>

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

        <button
          type="button"
          className={`${styles.iconBtn} ${
            isFullscreen ? styles.toggleBtnActive : ""
          }`}
          onClick={onToggleFullscreen}
          title={isFullscreen ? "Свернуть" : "На весь экран"}
          aria-label={isFullscreen ? "Свернуть" : "На весь экран"}
        >
          {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      </div>
    </div>
  );
}
