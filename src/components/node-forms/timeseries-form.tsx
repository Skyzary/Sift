import type {
  PivotAggregate,
  TimeInterval,
  TimeSeriesNodeData,
  TimeSeriesOp,
} from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnMultiSelect, ColumnSelect, NumberInput } from "./fields";
import styles from "./node-forms.module.css";

const INTERVALS: TimeInterval[] = [
  "1 minute",
  "5 minutes",
  "15 minutes",
  "1 hour",
  "1 day",
  "1 week",
  "1 month",
];

const AGGS: PivotAggregate[] = ["SUM", "AVG", "MIN", "MAX", "COUNT"];

export interface TimeSeriesFormProps {
  data: TimeSeriesNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: TimeSeriesNodeData) => void;
}

export function TimeSeriesForm({
  data,
  inputSchemas,
  onChange,
}: TimeSeriesFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Операция</span>
        <select
          className={styles.select}
          value={data.operation}
          onChange={(e) =>
            onChange({ ...data, operation: e.target.value as TimeSeriesOp })
          }
        >
          <option value="resample">Ресемплинг (time_bucket)</option>
          <option value="moving_average">Скользящее среднее</option>
          <option value="delta">Временная дельта (LAG)</option>
          <option value="fill_forward">Заполнение пропусков (Fill Forward)</option>
        </select>
      </div>

      <ColumnSelect
        label="Колонка времени"
        value={data.timeColumn}
        columns={columns}
        onChange={(timeColumn) => onChange({ ...data, timeColumn })}
      />

      <ColumnMultiSelect
        label="Числовые колонки значений"
        selected={data.valueColumns}
        columns={columns}
        onChange={(valueColumns) => onChange({ ...data, valueColumns })}
      />

      <ColumnMultiSelect
        label="Партиционирование (опционально)"
        selected={data.partitionBy}
        columns={columns}
        onChange={(partitionBy) => onChange({ ...data, partitionBy })}
      />

      {data.operation === "resample" && (
        <>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>Интервал</span>
            <select
              className={styles.select}
              value={data.interval}
              onChange={(e) =>
                onChange({ ...data, interval: e.target.value as TimeInterval })
              }
            >
              {INTERVALS.map((iv) => (
                <option key={iv} value={iv}>
                  {iv}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>Агрегация</span>
            <select
              className={styles.select}
              value={data.aggregate}
              onChange={(e) =>
                onChange({
                  ...data,
                  aggregate: e.target.value as PivotAggregate,
                })
              }
            >
              {AGGS.map((agg) => (
                <option key={agg} value={agg}>
                  {agg}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {data.operation === "moving_average" && (
        <NumberInput
          label="Размер окна"
          value={data.windowSize}
          min={1}
          onChange={(windowSize) => onChange({ ...data, windowSize })}
        />
      )}
    </div>
  );
}
