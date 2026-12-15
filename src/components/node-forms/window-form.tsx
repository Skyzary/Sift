import type {
  WindowFn,
  WindowFunctionSpec,
  WindowNodeData,
  WindowOrderSpec,
} from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import {
  ColumnMultiSelect,
  ColumnSelect,
  makeId,
  nextUniqueAlias,
  NumberInput,
  TextInput,
} from "./fields";
import styles from "./node-forms.module.css";

const WINDOW_FNS: WindowFn[] = [
  "ROW_NUMBER",
  "RANK",
  "DENSE_RANK",
  "LAG",
  "LEAD",
  "CUMULATIVE_SUM",
  "MOVING_AVG",
];

export interface WindowFormProps {
  data: WindowNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: WindowNodeData) => void;
}

export function WindowForm({ data, inputSchemas, onChange }: WindowFormProps) {
  const columns = inputSchemas.in ?? [];

  const addOrder = () => {
    const next: WindowOrderSpec = {
      id: makeId("ord"),
      column: columns[0]?.column_name ?? "",
      dir: "ASC",
    };
    onChange({ ...data, orderBy: [...data.orderBy, next] });
  };

  const updateOrder = (id: string, patch: Partial<WindowOrderSpec>) => {
    onChange({
      ...data,
      orderBy: data.orderBy.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    });
  };

  const removeOrder = (id: string) => {
    onChange({ ...data, orderBy: data.orderBy.filter((o) => o.id !== id) });
  };

  const addFn = () => {
    const next: WindowFunctionSpec = {
      id: makeId("wfn"),
      fn: "ROW_NUMBER",
      column: columns[0]?.column_name ?? "",
      offset: 1,
      alias: nextUniqueAlias(
        "win",
        data.functions.map((f) => f.alias),
      ),
    };
    onChange({ ...data, functions: [...data.functions, next] });
  };

  const updateFn = (id: string, patch: Partial<WindowFunctionSpec>) => {
    onChange({
      ...data,
      functions: data.functions.map((f) =>
        f.id === id ? { ...f, ...patch } : f,
      ),
    });
  };

  const removeFn = (id: string) => {
    onChange({
      ...data,
      functions: data.functions.filter((f) => f.id !== id),
    });
  };

  return (
    <div className={styles.section}>
      <ColumnMultiSelect
        label="PARTITION BY"
        selected={data.partitionBy}
        columns={columns}
        onChange={(partitionBy) => onChange({ ...data, partitionBy })}
      />

      {data.orderBy.map((ord, index) => (
        <div key={ord.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>ORDER BY #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeOrder(ord.id)}
            >
              ×
            </button>
          </div>
          <ColumnSelect
            value={ord.column}
            columns={columns}
            onChange={(column) => updateOrder(ord.id, { column })}
          />
          <select
            className={styles.select}
            value={ord.dir}
            onChange={(e) =>
              updateOrder(ord.id, { dir: e.target.value as "ASC" | "DESC" })
            }
          >
            <option value="ASC">ASC</option>
            <option value="DESC">DESC</option>
          </select>
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addOrder}>
        + Добавить сортировку
      </button>

      {data.orderBy.filter((o) => o.column.trim().length > 0).length === 0 &&
        data.functions.some(
          (f) =>
            f.fn === "RANK" ||
            f.fn === "DENSE_RANK" ||
            f.fn === "LAG" ||
            f.fn === "LEAD",
        ) && (
          <div className={styles.hint}>
            Для функций RANK, DENSE_RANK, LAG и LEAD необходимо указать
            сортировку (ORDER BY).
          </div>
        )}

      {data.functions.map((fn, index) => {
        const needsCol =
          fn.fn !== "ROW_NUMBER" && fn.fn !== "RANK" && fn.fn !== "DENSE_RANK";
        const needsOffset =
          fn.fn === "LAG" || fn.fn === "LEAD" || fn.fn === "MOVING_AVG";
        return (
          <div key={fn.id} className={styles.card}>
            <div className={styles.cardHeader}>
              <span>Функция #{index + 1}</span>
              <button
                type="button"
                className={styles.removeButton}
                onClick={() => removeFn(fn.id)}
              >
                ×
              </button>
            </div>
            <select
              className={styles.select}
              value={fn.fn}
              onChange={(e) =>
                updateFn(fn.id, { fn: e.target.value as WindowFn })
              }
            >
              {WINDOW_FNS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            {needsCol && (
              <ColumnSelect
                label="Колонка"
                value={fn.column}
                columns={columns}
                onChange={(column) => updateFn(fn.id, { column })}
              />
            )}
            {needsOffset && (
              <NumberInput
                label={fn.fn === "MOVING_AVG" ? "Размер окна" : "Смещение"}
                value={fn.offset}
                min={1}
                onChange={(offset) => updateFn(fn.id, { offset })}
              />
            )}
            <TextInput
              label="Псевдоним"
              value={fn.alias}
              onChange={(alias) => updateFn(fn.id, { alias })}
            />
          </div>
        );
      })}

      <button type="button" className={styles.addButton} onClick={addFn}>
        + Добавить оконную функцию
      </button>
    </div>
  );
}
