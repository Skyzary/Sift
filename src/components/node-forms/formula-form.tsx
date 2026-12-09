import type { FormulaField, FormulaNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { TextInput } from "./fields";
import styles from "./node-forms.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export interface FormulaFormProps {
  data: FormulaNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: FormulaNodeData) => void;
}

export function FormulaForm({ data, inputSchemas, onChange }: FormulaFormProps) {
  const columns = inputSchemas.in ?? [];

  const addField = () => {
    const next: FormulaField = {
      id: makeId("fld"),
      name: `col_${data.fields.length + 1}`,
      expression: "",
    };
    onChange({ ...data, fields: [...data.fields, next] });
  };

  const updateField = (id: string, patch: Partial<FormulaField>) => {
    onChange({
      ...data,
      fields: data.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
    });
  };

  const removeField = (id: string) => {
    onChange({ ...data, fields: data.fields.filter((f) => f.id !== id) });
  };

  return (
    <div className={styles.section}>
      {columns.length > 0 && (
        <div className={styles.hint}>
          Доступные колонки: {columns.map((c) => `"${c.column_name}"`).join(", ")}
        </div>
      )}

      {data.fields.map((field, index) => (
        <div key={field.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Поле #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeField(field.id)}
            >
              ×
            </button>
          </div>

          <TextInput
            label="Имя колонки"
            value={field.name}
            placeholder="total"
            onChange={(name) => updateField(field.id, { name })}
          />

          <div className={styles.field}>
            <span className={styles.fieldLabel}>SQL-выражение</span>
            <textarea
              className={styles.textarea}
              placeholder='CASE WHEN "age" >= 18 THEN 1 ELSE 0 END'
              value={field.expression}
              onChange={(e) =>
                updateField(field.id, { expression: e.target.value })
              }
            />
          </div>
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addField}>
        + Добавить формулу
      </button>
    </div>
  );
}
