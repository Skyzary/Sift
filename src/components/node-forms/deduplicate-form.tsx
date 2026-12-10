import type { DeduplicateNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnMultiSelect, ColumnSelect } from "./fields";
import styles from "./node-forms.module.css";

export interface DeduplicateFormProps {
  data: DeduplicateNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: DeduplicateNodeData) => void;
}

export function DeduplicateForm({
  data,
  inputSchemas,
  onChange,
}: DeduplicateFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <ColumnMultiSelect
        label="Ключевые колонки (пусто = DISTINCT *)"
        selected={data.keys}
        columns={columns}
        onChange={(keys) => onChange({ ...data, keys })}
      />

      {data.keys.length > 0 && (
        <>
          <ColumnSelect
            label="Сортировка при выборе записи"
            value={data.orderBy}
            columns={columns}
            placeholder="Без дополнительной сортировки"
            onChange={(orderBy) => onChange({ ...data, orderBy })}
          />

          <div className={styles.field}>
            <span className={styles.fieldLabel}>Направление</span>
            <select
              className={styles.select}
              value={data.orderDir}
              onChange={(e) =>
                onChange({
                  ...data,
                  orderDir: e.target.value as "ASC" | "DESC",
                })
              }
            >
              <option value="ASC">По возрастанию (ASC)</option>
              <option value="DESC">По убыванию (DESC)</option>
            </select>
          </div>
        </>
      )}
    </div>
  );
}
