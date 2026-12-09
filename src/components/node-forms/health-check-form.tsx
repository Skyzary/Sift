import type {
  HealthCheckNodeData,
  HealthRule,
  HealthRuleType,
} from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export interface HealthCheckFormProps {
  data: HealthCheckNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: HealthCheckNodeData) => void;
}

export function HealthCheckForm({
  data,
  inputSchemas,
  onChange,
}: HealthCheckFormProps) {
  const columns = inputSchemas.in ?? [];

  const addRule = () => {
    const next: HealthRule = {
      id: makeId("hc"),
      column: columns[0]?.column_name ?? "",
      rule: "not_null",
      pattern: "",
      min: "",
      max: "",
      values: "",
    };
    onChange({ ...data, rules: [...data.rules, next] });
  };

  const updateRule = (id: string, patch: Partial<HealthRule>) => {
    onChange({
      ...data,
      rules: data.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const removeRule = (id: string) => {
    onChange({ ...data, rules: data.rules.filter((r) => r.id !== id) });
  };

  return (
    <div className={styles.section}>
      <div className={styles.hint}>
        Валидные строки идут в выход <code>valid</code>, аномальные — в{" "}
        <code>quarantine</code> с колонкой <code>quarantine_reason</code>.
      </div>

      {data.rules.map((rule, index) => (
        <div key={rule.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Проверка #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeRule(rule.id)}
            >
              ×
            </button>
          </div>

          <ColumnSelect
            value={rule.column}
            columns={columns}
            onChange={(column) => updateRule(rule.id, { column })}
          />

          <select
            className={styles.select}
            value={rule.rule}
            onChange={(e) =>
              updateRule(rule.id, {
                rule: e.target.value as HealthRuleType,
              })
            }
          >
            <option value="not_null">Не NULL (not_null)</option>
            <option value="unique">Уникальность (unique)</option>
            <option value="regex">Регулярное выражение (regex)</option>
            <option value="range">Диапазон (range)</option>
            <option value="one_of">Список значений (one_of)</option>
          </select>

          {rule.rule === "regex" && (
            <TextInput
              label="RegExp"
              value={rule.pattern}
              placeholder="^[A-Za-z0-9._%+-]+@.+$"
              onChange={(pattern) => updateRule(rule.id, { pattern })}
            />
          )}

          {rule.rule === "range" && (
            <div className={styles.row}>
              <TextInput
                label="Min"
                value={rule.min}
                placeholder="0"
                onChange={(min) => updateRule(rule.id, { min })}
              />
              <TextInput
                label="Max"
                value={rule.max}
                placeholder="100"
                onChange={(max) => updateRule(rule.id, { max })}
              />
            </div>
          )}

          {rule.rule === "one_of" && (
            <TextInput
              label="Значения (через запятую)"
              value={rule.values}
              placeholder="paid,pending,refunded"
              onChange={(values) => updateRule(rule.id, { values })}
            />
          )}
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addRule}>
        + Добавить проверку
      </button>
    </div>
  );
}
