import type { CustomJsNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import styles from "./node-forms.module.css";

export interface CustomJsFormProps {
  data: CustomJsNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: CustomJsNodeData) => void;
}

export function CustomJsForm({
  data,
  inputSchemas,
  onChange,
}: CustomJsFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <div className={styles.hint}>
        Тело функции с параметром <code>rows</code> (массив объектов). Должна
        вернуть массив объектов. Лимит: 200 000 строк.
        {columns.length > 0 &&
          ` Колонки: ${columns.map((c) => c.column_name).join(", ")}`}
      </div>

      <textarea
        className={styles.textarea}
        value={data.code}
        onChange={(e) => onChange({ ...data, code: e.target.value })}
      />
    </div>
  );
}
