import type { CustomSqlNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import styles from "./node-forms.module.css";

export interface CustomSqlFormProps {
  data: CustomSqlNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: CustomSqlNodeData) => void;
}

export function CustomSqlForm({
  data,
  inputSchemas,
  onChange,
}: CustomSqlFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <div className={styles.hint}>
        Используйте <code>{"{{input}}"}</code> для ссылки на входящую таблицу.
        {columns.length > 0 &&
          ` Колонки: ${columns.map((c) => c.column_name).join(", ")}`}
      </div>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>SQL-запрос</span>
        <textarea
          className={styles.textarea}
          value={data.sql}
          placeholder="SELECT * FROM {{input}}"
          onChange={(e) => onChange({ ...data, sql: e.target.value })}
        />
      </div>

      {!data.sql.includes("{{input}}") && (
        <div className={styles.hint}>
          Запрос должен содержать плейсхолдер <code>{"{{input}}"}</code>.
        </div>
      )}
    </div>
  );
}
