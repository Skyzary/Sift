import type { CleanNodeData, CleanRule } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, makeId, TextInput } from "./fields";
import styles from "./node-forms.module.css";

export interface CleanFormProps {
  data: CleanNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: CleanNodeData) => void;
}

export function CleanForm({ data, inputSchemas, onChange }: CleanFormProps) {
  const columns = inputSchemas.in ?? [];

  const addRule = () => {
    const next: CleanRule = {
      id: makeId("rule"),
      column: columns[0]?.column_name ?? "",
      trim: true,
      collapseSpaces: false,
      caseTransform: "none",
      coalesceValue: "",
    };
    onChange({ ...data, rules: [...data.rules, next] });
  };

  const updateRule = (ruleId: string, patch: Partial<CleanRule>) => {
    onChange({
      ...data,
      rules: data.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
    });
  };

  const removeRule = (ruleId: string) => {
    onChange({
      ...data,
      rules: data.rules.filter((r) => r.id !== ruleId),
    });
  };

  return (
    <div className={styles.section}>
      {data.rules.map((rule, index) => (
        <div key={rule.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Правило #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              aria-label="Удалить"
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

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={rule.trim}
              onChange={(e) => updateRule(rule.id, { trim: e.target.checked })}
            />
            Убрать пробелы (TRIM)
          </label>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={Boolean(rule.collapseSpaces)}
              onChange={(e) =>
                updateRule(rule.id, { collapseSpaces: e.target.checked })
              }
            />
            Сжать повторные пробелы
          </label>

          <select
            className={styles.select}
            value={rule.caseTransform}
            onChange={(e) =>
              updateRule(rule.id, {
                caseTransform: e.target.value as CleanRule["caseTransform"],
              })
            }
          >
            <option value="none">Регистр: без изменений</option>
            <option value="lower">Нижний регистр (LOWER)</option>
            <option value="upper">Верхний регистр (UPPER)</option>
            <option value="title">Заглавная буква (Title)</option>
          </select>

          <TextInput
            value={rule.coalesceValue}
            placeholder="Замена NULL (COALESCE)..."
            onChange={(coalesceValue) =>
              updateRule(rule.id, { coalesceValue })
            }
          />
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addRule}>
        + Добавить правило
      </button>
    </div>
  );
}
