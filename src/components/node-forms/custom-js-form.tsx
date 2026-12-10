import { useEffect, useState } from "react";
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
  const [draft, setDraft] = useState(data.code);

  useEffect(() => {
    setDraft(data.code);
  }, [data.code]);

  const isDirty = draft !== data.code;

  const applyCode = () => {
    if (isDirty) {
      onChange({ ...data, code: draft });
    }
  };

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
        aria-label="Код JavaScript"
        placeholder="return rows.filter((row) => row.amount > 100);"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            applyCode();
          }
        }}
      />

      <button
        type="button"
        className={styles.addButton}
        disabled={!isDirty}
        onClick={applyCode}
      >
        Применить (Ctrl+Enter)
      </button>
    </div>
  );
}
