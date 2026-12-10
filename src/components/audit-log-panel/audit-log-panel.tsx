import { useOntologyStore } from "@/store/use-ontology-store";
import styles from "./audit-log-panel.module.css";

export function AuditLogPanel() {
  const auditLog = useOntologyStore((s) => s.auditLog);

  return (
    <div className={styles.panel}>
      <div className={styles.header}>Журнал аудита Actions ({auditLog.length})</div>
      <div className={styles.list}>
        {auditLog.length === 0 ? (
          <div className={styles.empty}>Изменений пока нет</div>
        ) : (
          auditLog.map((entry, index) => (
            <div
              key={entry.id ?? `${entry.timestamp}-${index}`}
              className={styles.row}
            >
              <span className={styles.time}>
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
              {entry.actionType === "edit_property" ? (
                <span>
                  {entry.typeName}#{entry.primaryKey}: {entry.property} «
                  {entry.oldValue}» → «{entry.newValue}»
                </span>
              ) : (
                <span>
                  {entry.typeName}#{entry.primaryKey} —[{entry.linkName}]→{" "}
                  {entry.targetType}#{entry.targetPk}
                </span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default AuditLogPanel;
