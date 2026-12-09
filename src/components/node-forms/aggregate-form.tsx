import type {
  AggregateFn,
  AggregateNodeData,
  AggregationSpec,
} from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnMultiSelect, ColumnSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

const AGG_FNS: AggregateFn[] = [
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
  "COUNT_DISTINCT",
  "LIST",
];

export interface AggregateFormProps {
  data: AggregateNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: AggregateNodeData) => void;
}

export function AggregateForm({
  data,
  inputSchemas,
  onChange,
}: AggregateFormProps) {
  const columns = inputSchemas.in ?? [];

  const addAgg = () => {
    const next: AggregationSpec = {
      id: makeId("agg"),
      column: columns[0]?.column_name ?? "",
      fn: "COUNT",
      alias: "",
    };
    onChange({ ...data, aggregations: [...data.aggregations, next] });
  };

  const updateAgg = (id: string, patch: Partial<AggregationSpec>) => {
    onChange({
      ...data,
      aggregations: data.aggregations.map((a) =>
        a.id === id ? { ...a, ...patch } : a,
      ),
    });
  };

  const removeAgg = (id: string) => {
    onChange({
      ...data,
      aggregations: data.aggregations.filter((a) => a.id !== id),
    });
  };

  return (
    <div className={styles.section}>
      <ColumnMultiSelect
        label="Группировка (GROUP BY)"
        selected={data.groupBy}
        columns={columns}
        onChange={(groupBy) => onChange({ ...data, groupBy })}
      />

      {data.aggregations.map((agg, index) => (
        <div key={agg.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Агрегация #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeAgg(agg.id)}
            >
              ×
            </button>
          </div>

          <select
            className={styles.select}
            value={agg.fn}
            onChange={(e) =>
              updateAgg(agg.id, { fn: e.target.value as AggregateFn })
            }
          >
            {AGG_FNS.map((fn) => (
              <option key={fn} value={fn}>
                {fn}
              </option>
            ))}
          </select>

          <ColumnSelect
            label="Колонка"
            value={agg.column}
            columns={columns}
            placeholder={agg.fn === "COUNT" ? "* (все строки)" : "Выберите..."}
            onChange={(column) => updateAgg(agg.id, { column })}
          />

          <TextInput
            label="Псевдоним (опционально)"
            value={agg.alias}
            placeholder="sum_amount"
            onChange={(alias) => updateAgg(agg.id, { alias })}
          />
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addAgg}>
        + Добавить агрегацию
      </button>
    </div>
  );
}
