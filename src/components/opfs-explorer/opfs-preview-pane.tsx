import { useCallback, useMemo, useState } from "react";
import { Maximize2, Minimize2, RotateCcw } from "lucide-react";
import { ExpandableSearch } from "@/components/expandable-search/expandable-search";
import type { ColumnSchema } from "@/services/dataset-service";
import {
  filterTableRows,
  splitHighlightSegments,
} from "@/utils/table-search";
import {
  sortTableRows,
  toggleColumnSort,
  type TableSortRule,
} from "@/utils/table-sort";
import { formatCellValue, PREVIEW_ROW_LIMIT } from "./opfs-utils";
import styles from "./opfs-explorer.module.css";

interface OpfsPreviewPaneProps {
  selectedName: string | null;
  previewText: string | null;
  previewTable: {
    schema: ColumnSchema[];
    rows: Record<string, unknown>[];
  } | null;
  isLoadingPreview: boolean;
  isFullscreen: boolean;
  previewWidth: number;
  onToggleFullscreen: () => void;
}

export function OpfsPreviewPane({
  selectedName,
  previewText,
  previewTable,
  isLoadingPreview,
  isFullscreen,
  previewWidth,
  onToggleFullscreen,
}: OpfsPreviewPaneProps) {
  const [sortState, setSortState] = useState<{
    key: string;
    rules: TableSortRule[];
  }>({ key: "", rules: [] });
  const [searchState, setSearchState] = useState<{
    key: string;
    query: string;
  }>({ key: "", query: "" });

  const stateKey = selectedName ?? "";
  const sortRules = useMemo(
    () => (sortState.key === stateKey ? sortState.rules : []),
    [sortState, stateKey],
  );
  const searchQuery = searchState.key === stateKey ? searchState.query : "";

  const columnNames = useMemo(
    () => (previewTable ? previewTable.schema.map((c) => c.column_name) : []),
    [previewTable],
  );

  const filteredRows = useMemo(
    () =>
      previewTable
        ? filterTableRows(previewTable.rows, columnNames, searchQuery)
        : [],
    [previewTable, columnNames, searchQuery],
  );

  const sortedRows = useMemo(
    () => sortTableRows(filteredRows, sortRules),
    [filteredRows, sortRules],
  );

  const handleSortClick = useCallback(
    (column: string, multi: boolean) => {
      setSortState((prev) => {
        const current = prev.key === stateKey ? prev.rules : [];
        return {
          key: stateKey,
          rules: toggleColumnSort(current, column, multi),
        };
      });
    },
    [stateKey],
  );

  return (
    <aside
      className={`${styles.previewPane} ${isFullscreen ? styles.previewPaneFullscreen : ""}`}
      style={isFullscreen ? undefined : { width: previewWidth }}
    >
      <div className={styles.previewHeader}>
        <span className={styles.previewTitle} title={selectedName ?? undefined}>
          {selectedName ?? "Предпросмотр файла"}
        </span>
        <div className={styles.previewHeaderRight}>
          {previewTable && (
            <>
              <ExpandableSearch
                value={searchQuery}
                onChange={(q) => setSearchState({ key: stateKey, query: q })}
                placeholder="Поиск по таблице..."
                width={150}
              />

              {sortRules.length > 0 && (
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={() => setSortState({ key: stateKey, rules: [] })}
                  title="Сбросить сортировку"
                  aria-label="Сбросить сортировку"
                >
                  <RotateCcw size={13} />
                </button>
              )}

              <span className={styles.stats}>
                {searchQuery.trim()
                  ? `${sortedRows.length} / ${previewTable.rows.length}`
                  : `${previewTable.rows.length}${previewTable.rows.length >= PREVIEW_ROW_LIMIT ? "+" : ""}`}
              </span>
            </>
          )}
          {selectedName && (
            <button
              type="button"
              className={styles.button}
              onClick={onToggleFullscreen}
              title={isFullscreen ? "Свернуть" : "Открыть на весь экран"}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              {isFullscreen ? "Свернуть" : "На весь экран"}
            </button>
          )}
        </div>
      </div>

      {!selectedName ? (
        <div className={styles.empty}>
          Выберите файл слева, чтобы посмотреть его содержимое
        </div>
      ) : isLoadingPreview ? (
        <div className={styles.empty}>Чтение файла...</div>
      ) : previewTable ? (
        <div className={styles.previewTableWrap}>
          <table className={styles.previewTable}>
            <thead>
              <tr>
                {previewTable.schema.map((col, idx) => {
                  const ruleIndex = sortRules.findIndex(
                    (r) => r.column === col.column_name,
                  );
                  const activeRule =
                    ruleIndex >= 0 ? sortRules[ruleIndex] : null;
                  const sortArrow = activeRule
                    ? activeRule.direction === "asc"
                      ? "↑"
                      : "↓"
                    : "⇅";
                  return (
                    <th
                      key={`${col.column_name}-${idx}`}
                      className={`${styles.previewTh} ${styles.previewThSortable} ${
                        activeRule ? styles.previewThSorted : ""
                      }`}
                      onClick={(e) =>
                        handleSortClick(col.column_name, e.shiftKey)
                      }
                      title="Клик — сортировка, Shift+клик — добавить уровень"
                    >
                      <div className={styles.previewThHeader}>
                        <span className={styles.previewColName}>
                          {col.column_name}
                        </span>
                        <span
                          className={`${styles.sortIndicator} ${
                            activeRule ? styles.sortIndicatorActive : ""
                          }`}
                        >
                          {sortArrow}
                          {activeRule && sortRules.length > 1
                            ? ruleIndex + 1
                            : ""}
                        </span>
                      </div>
                      <div className={styles.previewColType}>
                        {col.column_type}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={previewTable.schema.length} className={styles.empty}>
                    {searchQuery.trim()
                      ? `Ничего не найдено по запросу «${searchQuery.trim()}»`
                      : "Таблица не содержит строк"}
                  </td>
                </tr>
              ) : (
                sortedRows.map((row, rowIdx) => (
                  <tr key={rowIdx} className={styles.previewTr}>
                    {previewTable.schema.map((col, colIdx) => {
                      const formatted = formatCellValue(row[col.column_name]);
                      return (
                        <td
                          key={`${col.column_name}-${colIdx}`}
                          className={`${styles.previewTd} ${formatted.isNull ? styles.nullValue : ""}`}
                          title={formatted.text}
                        >
                          {!formatted.isNull && searchQuery.trim()
                            ? splitHighlightSegments(
                                formatted.text,
                                searchQuery,
                              ).map((seg, i) =>
                                seg.match ? (
                                  <mark key={i} className={styles.highlight}>
                                    {seg.text}
                                  </mark>
                                ) : (
                                  <span key={i}>{seg.text}</span>
                                ),
                              )
                            : formatted.text}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <pre className={styles.previewContent}>{previewText}</pre>
      )}
    </aside>
  );
}
