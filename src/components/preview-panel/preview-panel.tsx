import { useCallback, useEffect, useRef, useState } from "react";
import { usePipelineStore } from "@/store/use-pipeline-store";
import styles from "./preview-panel.module.css";

const ROW_HEIGHT = 30;
const OVERSCAN_ROWS = 15;
const DEFAULT_VIEWPORT_HEIGHT = 300;

function formatCellValue(value: unknown): { text: string; isNull: boolean } {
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

export function PreviewPanel() {
  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const previewRows = usePipelineStore((s) => s.previewRows);
  const previewSchema = usePipelineStore((s) => s.previewSchema);
  const isLoadingPreview = usePipelineStore((s) => s.isLoadingPreview);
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

  if (error) {
    return (
      <div className={styles.panel}>
        <div className={styles.error}>Ошибка: {error}</div>
      </div>
    );
  }

  if (!selectedNodeId) {
    return (
      <div className={styles.panel}>
        <div className={styles.status}>
          Выберите ноду на холсте, чтобы увидеть схему и первые 500 строк
        </div>
      </div>
    );
  }

  if (isLoadingPreview) {
    return (
      <div className={styles.panel}>
        <div className={styles.status}>Загрузка данных...</div>
      </div>
    );
  }

  if (previewSchema.length === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.status}>Нет данных для отображения</div>
      </div>
    );
  }

  const totalRows = previewRows.length;
  const startIndex = Math.max(
    0,
    Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS,
  );
  const visibleCount =
    Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN_ROWS * 2;
  const endIndex = Math.min(totalRows, startIndex + visibleCount);

  const topSpacerHeight = startIndex * ROW_HEIGHT;
  const bottomSpacerHeight = Math.max(0, (totalRows - endIndex) * ROW_HEIGHT);
  const visibleRows = previewRows.slice(startIndex, endIndex);

  return (
    <div className={styles.panel}>
      <div
        ref={tableWrapperRef}
        className={styles.tableWrapper}
        onScroll={handleScroll}
      >
        <table className={styles.table}>
          <thead>
            <tr>
              {previewSchema.map((col, colIndex) => (
                <th
                  key={`${col.column_name}-${colIndex}`}
                  className={styles.th}
                >
                  <div className={styles.colName}>{col.column_name}</div>
                  <div className={styles.colType}>{col.column_type}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {totalRows === 0 ? (
              <tr>
                <td
                  colSpan={previewSchema.length}
                  className={styles.emptyRow}
                >
                  Набор данных не содержит строк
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
                  return (
                    <tr
                      key={rowIndex}
                      className={styles.tr}
                      style={{ height: ROW_HEIGHT }}
                    >
                      {previewSchema.map((col, colIndex) => {
                        const formatted = formatCellValue(row[col.column_name]);
                        return (
                          <td
                            key={`${col.column_name}-${colIndex}`}
                            className={`${styles.td} ${formatted.isNull ? styles.nullValue : ""}`}
                            title={formatted.text}
                          >
                            {formatted.text}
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
    </div>
  );
}

export default PreviewPanel;
