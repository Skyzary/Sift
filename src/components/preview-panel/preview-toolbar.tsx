import {
  BarChart3,
  Code2,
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

  return (
    <div className={styles.toolbar}>
      <div className={styles.toolbarLeft}>
        <span className={styles.toolbarTitle}>{title}</span>
        {!error && (
          <span className={styles.rowCount}>
            {isLoadingPreview
              ? "Загрузка..."
              : searchQuery.trim()
                ? `Строк: ${totalRows} / ${unfilteredRowsCount}`
                : `Строк: ${totalRows}`}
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
            width={175}
          />
        )}

        {viewMode === "table" && sortRulesCount > 0 && (
          <button
            type="button"
            className={styles.toggleBtn}
            onClick={onClearSort}
            title="Сбросить сортировку таблицы"
          >
            <RotateCcw size={12} />
            Сбросить сортировку ({sortRulesCount})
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

        {previewSql && (
          <button
            type="button"
            className={`${styles.toggleBtn} ${
              showSql ? styles.toggleBtnActive : ""
            }`}
            onClick={onToggleSql}
          >
            <Code2 size={13} />
            SQL
          </button>
        )}

        <select
          className={styles.exportSelect}
          value=""
          disabled={isExporting || isLoadingPreview || Boolean(error)}
          aria-label="Экспорт результата"
          onChange={(e) => {
            const fmt = e.target.value as ExportFormat | "";
            if (fmt) onExport(fmt);
          }}
        >
          <option value="">{isExporting ? "Экспорт..." : "Экспорт ▾"}</option>
          <option value="csv">CSV (.csv)</option>
          <option value="parquet">Parquet (.parquet)</option>
          <option value="json">JSON (.json)</option>
          <option value="xlsx">Excel (.xlsx)</option>
          <option value="duckdb">DuckDB (.duckdb)</option>
        </select>

        <button
          type="button"
          className={`${styles.toggleBtn} ${
            isFullscreen ? styles.toggleBtnActive : ""
          }`}
          onClick={onToggleFullscreen}
          title={isFullscreen ? "Свернуть" : "Открыть на весь экран"}
        >
          {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          {isFullscreen ? "Свернуть" : "На весь экран"}
        </button>
      </div>
    </div>
  );
}
