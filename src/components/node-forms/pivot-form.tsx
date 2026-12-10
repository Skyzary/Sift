import type { PivotAggregate, PivotNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnMultiSelect, ColumnSelect, PIVOT_AGGREGATES } from "./fields";
import styles from "./node-forms.module.css";

export interface PivotFormProps {
  data: PivotNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: PivotNodeData) => void;
}

export function PivotForm({ data, inputSchemas, onChange }: PivotFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <ColumnSelect
        label="Колонка значений в столбцы (ON)"
        value={data.onColumn}
        columns={columns}
        onChange={(onColumn) => onChange({ ...data, onColumn })}
      />

      <ColumnSelect
        label="Колонка метрики (VALUE)"
        value={data.valueColumn}
        columns={columns}
        onChange={(valueColumn) => onChange({ ...data, valueColumn })}
      />

      <div className={styles.field}>
        <span className={styles.fieldLabel}>Агрегация</span>
        <select
          className={styles.select}
          value={data.aggregate}
          onChange={(e) =>
            onChange({ ...data, aggregate: e.target.value as PivotAggregate })
          }
        >
          {PIVOT_AGGREGATES.map((agg) => (
            <option key={agg} value={agg}>
              {agg}
            </option>
          ))}
        </select>
      </div>

      <ColumnMultiSelect
        label="Группировка (GROUP BY)"
        selected={data.groupBy}
        columns={columns}
        onChange={(groupBy) => onChange({ ...data, groupBy })}
      />
      <div className={styles.hint}>
        Если GROUP BY не выбран, DuckDB PIVOT автоматически группирует по всем
        остальным колонкам таблицы.
      </div>
    </div>
  );
}
