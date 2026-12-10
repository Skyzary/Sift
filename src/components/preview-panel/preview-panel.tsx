import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChartView } from "@/components/chart-view/chart-view";
import { getNodeDefinition } from "@/store/node-meta";
import { usePipelineStore } from "@/store/use-pipeline-store";
import {
  filterTableRows,
  splitHighlightSegments,
} from "@/utils/table-search";
import {
  sortTableRows,
  toggleColumnSort,
  type TableSortRule,
} from "@/utils/table-sort";
import { PreviewToolbar } from "./preview-toolbar";
import { formatCellValue, parseEditedCellValue } from "./preview-utils";
import styles from "./preview-panel.module.css";

const ROW_HEIGHT = 30;
const OVERSCAN_ROWS = 15;
const DEFAULT_VIEWPORT_HEIGHT = 300;

export function PreviewPanel() {
  const [showSql, setShowSql] = useState(false);
  const [viewMode, setViewMode] = useState<"table" | "chart">("table");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sortState, setSortState] = useState<{
    key: string;
    rules: TableSortRule[];
  }>({ key: "", rules: [] });
  const [searchState, setSearchState] = useState<{
    key: string;
    query: string;
  }>({ key: "", query: "" });
  const [editingCell, setEditingCell] = useState<{
    rowIndex: number;
    columnName: string;
    columnType: string;
    draft: string;
  } | null>(null);
  const [editedCellsState, setEditedCellsState] = useState<{
    key: string;
    cells: Set<string>;
  }>({ key: "", cells: new Set() });

  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const selectedNodeData = usePipelineStore((s) =>
    s.selectedNodeId
      ? (s.nodes.find((n) => n.id === s.selectedNodeId)?.data ?? null)
      : null,
  );
  const previewRows = usePipelineStore((s) => s.previewRows);
  const previewSchema = usePipelineStore((s) => s.previewSchema);
  const previewSql = usePipelineStore((s) => s.previewSql);
  const previewOutput = usePipelineStore((s) => s.previewOutput);
  const setPreviewOutput = usePipelineStore((s) => s.setPreviewOutput);
  const isLoadingPreview = usePipelineStore((s) => s.isLoadingPreview);
  const isExporting = usePipelineStore((s) => s.isExporting);
  const exportSelected = usePipelineStore((s) => s.exportSelected);
  const updatePreviewCell = usePipelineStore((s) => s.updatePreviewCell);
  const error = usePipelineStore((s) => s.error);

  const tableWrapperRef = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] = useState<{
    nodeId: string | null;
    top: number;
  }>({ nodeId: null, top: 0 });
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_VIEWPORT_HEIGHT);

  const scrollTop =
    scrollState.nodeId === selectedNodeId ? scrollState.top : 0;

  useEffect(() => {
    if (tableWrapperRef.current) {
      tableWrapperRef.current.scrollTop = 0;
    }
  }, [selectedNodeId]);

  useEffect(() => {
    const el = tableWrapperRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setViewportHeight(entry.contentRect.height || DEFAULT_VIEWPORT_HEIGHT);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [selectedNodeId, isLoadingPreview, previewSchema.length]);

  const handleScroll = useCallback(() => {
    if (tableWrapperRef.current) {
      setScrollState({
        nodeId: selectedNodeId,
        top: tableWrapperRef.current.scrollTop,
      });
    }
  }, [selectedNodeId]);

  const sortKey = `${selectedNodeId ?? ""}:${previewOutput ?? ""}`;
  const sortRules = useMemo(
    () => (sortState.key === sortKey ? sortState.rules : []),
    [sortState, sortKey],
  );
  const searchQuery = searchState.key === sortKey ? searchState.query : "";
  const columnNames = useMemo(
    () => previewSchema.map((c) => c.column_name),
    [previewSchema],
  );

  const filteredRows = useMemo(
    () => filterTableRows(previewRows, columnNames, searchQuery),
    [previewRows, columnNames, searchQuery],
  );
  const sortedRows = useMemo(
    () => sortTableRows(filteredRows, sortRules),
    [filteredRows, sortRules],
  );
  const editedCells = useMemo(
    () =>
      editedCellsState.key === sortKey
        ? editedCellsState.cells
        : new Set<string>(),
    [editedCellsState, sortKey],
  );

  const handleSortClick = useCallback(
    (column: string, multi: boolean) => {
      setSortState((prev) => {
        const currentRules = prev.key === sortKey ? prev.rules : [];
        return {
          key: sortKey,
          rules: toggleColumnSort(currentRules, column, multi),
        };
      });
    },
    [sortKey],
  );

  const commitCellEdit = useCallback(() => {
    if (!editingCell) return;
    const parsed = parseEditedCellValue(
      editingCell.draft,
      editingCell.columnType,
    );
    updatePreviewCell(editingCell.rowIndex, editingCell.columnName, parsed);
    setEditedCellsState((prev) => {
      const next =
        prev.key === sortKey ? new Set(prev.cells) : new Set<string>();
      next.add(`${editingCell.rowIndex}:${editingCell.columnName}`);
      return { key: sortKey, cells: next };
    });
    setEditingCell(null);
  }, [editingCell, sortKey, updatePreviewCell]);

  if (!selectedNodeId || !selectedNodeData) {
    return (
      <div className={styles.panel}>
        {error ? (
          <div className={styles.error}>Ошибка: {error}</div>
        ) : (
          <div className={styles.status}>
            Выберите ноду на холсте, чтобы увидеть схему и первые 500 строк
          </div>
        )}
      </div>
    );
  }

  const def = getNodeDefinition(selectedNodeData.kind);
  const totalRows = sortedRows.length;
  const startIndex = Math.max(
    0,
    Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS,
  );
  const visibleCount =
    Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN_ROWS * 2;
  const endIndex = Math.min(totalRows, startIndex + visibleCount);

  const topSpacerHeight = startIndex * ROW_HEIGHT;
  const bottomSpacerHeight = Math.max(0, (totalRows - endIndex) * ROW_HEIGHT);
  const visibleRows = sortedRows.slice(startIndex, endIndex);

  return (
    <div
      className={`${styles.panel} ${isFullscreen ? styles.panelFullscreen : ""}`}
    >
      <PreviewToolbar
        title={selectedNodeData.label}
        error={error}
        isLoadingPreview={isLoadingPreview}
        totalRows={totalRows}
        unfilteredRowsCount={previewRows.length}
        searchQuery={searchQuery}
        onSearchChange={(q) => setSearchState({ key: sortKey, query: q })}
        outputs={def.outputs}
        previewOutput={previewOutput}
        onSelectOutput={(h) => void setPreviewOutput(h)}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        sortRulesCount={sortRules.length}
        onClearSort={() => setSortState({ key: sortKey, rules: [] })}
        previewSql={previewSql}
        showSql={showSql}
        onToggleSql={() => setShowSql((v) => !v)}
        isExporting={isExporting}
        onExport={(fmt) => void exportSelected(fmt)}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      />

      {showSql && previewSql && (
        <pre className={styles.sqlBlock}>{previewSql}</pre>
      )}

      {error ? (
        <div className={styles.error}>Ошибка: {error}</div>
      ) : isLoadingPreview ? (
        <div className={styles.status}>Загрузка данных...</div>
      ) : previewSchema.length === 0 ? (
        <div className={styles.status}>Нет данных для отображения</div>
      ) : viewMode === "chart" ? (
        <ChartView rows={previewRows} schema={previewSchema} />
      ) : (
        <div
          ref={tableWrapperRef}
          className={styles.tableWrapper}
          onScroll={handleScroll}
        >
          <table className={styles.table}>
            <thead>
              <tr>
                {previewSchema.map((col, colIndex) => {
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
                      key={`${col.column_name}-${colIndex}`}
                      className={`${styles.th} ${styles.thSortable} ${
                        activeRule ? styles.thSorted : ""
                      }`}
                      onClick={(e) =>
                        handleSortClick(col.column_name, e.shiftKey)
                      }
                      title="Клик — сортировка, Shift+клик — добавить уровень сортировки"
                    >
                      <div className={styles.thHeader}>
                        <span className={styles.colName}>{col.column_name}</span>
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
                      <div className={styles.colType}>{col.column_type}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {totalRows === 0 ? (
                <tr>
                  <td
                    colSpan={previewSchema.length}
                    className={styles.emptyRow}
                  >
                    {searchQuery.trim()
                      ? `Ничего не найдено по запросу «${searchQuery.trim()}»`
                      : "Набор данных не содержит строк"}
                  </td>
                </tr>
              ) : (
                <>
                  {topSpacerHeight > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={previewSchema.length}
                        style={{ height: topSpacerHeight, padding: 0, border: 0 }}
                      />
                    </tr>
                  )}
                  {visibleRows.map((row, offset) => {
                    const rowIndex = startIndex + offset;
                    const originalRowIndex = previewRows.indexOf(row);
                    return (
                      <tr
                        key={rowIndex}
                        className={styles.tr}
                        style={{ height: ROW_HEIGHT }}
                      >
                        {previewSchema.map((col, colIndex) => {
                          const formatted = formatCellValue(
                            row[col.column_name],
                          );
                          const isEditing =
                            editingCell !== null &&
                            editingCell.rowIndex === originalRowIndex &&
                            editingCell.columnName === col.column_name;
                          const isEdited = editedCells.has(
                            `${originalRowIndex}:${col.column_name}`,
                          );
                          return (
                            <td
                              key={`${col.column_name}-${colIndex}`}
                              className={`${styles.td} ${formatted.isNull ? styles.nullValue : ""} ${isEdited ? styles.tdEdited : ""} ${isEditing ? styles.tdEditing : ""}`}
                              title={
                                isEditing
                                  ? undefined
                                  : `${formatted.text} (двойной клик — редактировать)`
                              }
                              onDoubleClick={() => {
                                if (originalRowIndex < 0) return;
                                setEditingCell({
                                  rowIndex: originalRowIndex,
                                  columnName: col.column_name,
                                  columnType: col.column_type,
                                  draft: formatted.isNull ? "" : formatted.text,
                                });
                              }}
                            >
                              {isEditing ? (
                                <>
                                  <span
                                    className={styles.cellPlaceholder}
                                    aria-hidden="true"
                                  >
                                    {formatted.text}
                                  </span>
                                  <input
                                    type="text"
                                    size={1}
                                    className={styles.cellInput}
                                    value={editingCell.draft}
                                    autoFocus
                                    onChange={(e) =>
                                      setEditingCell((prev) =>
                                        prev
                                          ? { ...prev, draft: e.target.value }
                                          : null,
                                      )
                                    }
                                    onBlur={commitCellEdit}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        commitCellEdit();
                                      } else if (e.key === "Escape") {
                                        e.preventDefault();
                                        setEditingCell(null);
                                      }
                                    }}
                                  />
                                </>
                              ) : !formatted.isNull && searchQuery.trim() ? (
                                splitHighlightSegments(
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
                              ) : (
                                formatted.text
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  {bottomSpacerHeight > 0 && (
                    <tr aria-hidden="true">
                      <td
                        colSpan={previewSchema.length}
                        style={{
                          height: bottomSpacerHeight,
                          padding: 0,
                          border: 0,
                        }}
                      />
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default PreviewPanel;
