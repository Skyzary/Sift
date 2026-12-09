import { usePipelineStore } from "@/store/use-pipline-store";
import styles from "./preview-panel.module.css";

export function PreviewPanel() {
  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const previewRows = usePipelineStore((s) => s.previewRows);
  const previewSchema = usePipelineStore((s) => s.previewSchema);
  const isLoadingPreview = usePipelineStore((s) => s.isLoadingPreview);
  const error = usePipelineStore((s) => s.error);

  if (error) {
    return (
      <div className={styles.panel}>
        <div className={styles.error}>Ошибка: {error}</div>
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

  if (!selectedNodeId) {
    return (
      <div className={styles.panel}>
        <div className={styles.status}>
          Выберите ноду на холсте, чтобы увидеть схему и первые 500 строк
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              {previewSchema.map((col) => (
                <th key={col.column_name} className={styles.th}>
                  <div className={styles.colName}>{col.column_name}</div>
                  <div className={styles.colType}>{col.column_type}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewRows.map((row, rowIndex) => (
              <tr key={rowIndex} className={styles.tr}>
                {previewSchema.map((col) => {
                  const value = row[col.column_name];
                  return (
                    <td key={col.column_name} className={styles.td}>
                      {value === null || value === undefined
                        ? ""
                        : String(value)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default PreviewPanel;
