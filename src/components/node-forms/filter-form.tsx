import type {
  FilterCondition,
  FilterNodeData,
  FilterOperator,
} from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

const FILTER_OPERATORS: FilterOperator[] = [
  "=",
  "!=",
  ">",
  ">=",
  "<",
  "<=",
  "LIKE",
  "ILIKE",
  "IS NULL",
  "IS NOT NULL",
];

export interface FilterFormProps {
  data: FilterNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: FilterNodeData) => void;
}

export function FilterForm({ data, inputSchemas, onChange }: FilterFormProps) {
  const columns = inputSchemas.in ?? [];

  const addCondition = () => {
    const next: FilterCondition = {
      id: makeId("cond"),
      column: columns[0]?.column_name ?? "",
      operator: "=",
      value: "",
      combinator: "AND",
    };
    onChange({ ...data, conditions: [...data.conditions, next] });
  };

  const updateCondition = (
    condId: string,
    patch: Partial<FilterCondition>,
  ) => {
    onChange({
      ...data,
      conditions: data.conditions.map((c) =>
        c.id === condId ? { ...c, ...patch } : c,
      ),
    });
  };

  const removeCondition = (condId: string) => {
    onChange({
      ...data,
      conditions: data.conditions.filter((c) => c.id !== condId),
    });
  };

  return (
    <div className={styles.section}>
      {data.conditions.map((cond, index) => (
        <div key={cond.id}>
          {index > 0 && (
            <div className={styles.combinatorRow}>
              <div className={styles.combinatorToggle}>
                {(["AND", "OR"] as const).map((op) => {
                  const active = (cond.combinator ?? data.combinator) === op;
                  return (
                    <button
                      key={op}
                      type="button"
                      className={`${styles.combinatorBtn} ${
                        active ? styles.combinatorBtnActive : ""
                      }`}
                      onClick={() =>
                        updateCondition(cond.id, { combinator: op })
                      }
                    >
                      {op}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <span>Условие #{index + 1}</span>
              <button
                type="button"
                className={styles.removeButton}
                onClick={() => removeCondition(cond.id)}
              >
                ×
              </button>
            </div>

            <ColumnSelect
              value={cond.column}
              columns={columns}
              onChange={(column) => updateCondition(cond.id, { column })}
            />

            <select
              className={styles.select}
              value={cond.operator}
              onChange={(e) =>
                updateCondition(cond.id, {
                  operator: e.target.value as FilterOperator,
                })
              }
            >
              {FILTER_OPERATORS.map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>

            {cond.operator !== "IS NULL" && cond.operator !== "IS NOT NULL" && (
              <TextInput
                value={cond.value}
                placeholder="Значение..."
                onChange={(value) => updateCondition(cond.id, { value })}
              />
            )}
          </div>
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addCondition}>
        + Добавить условие
      </button>
    </div>
  );
}
