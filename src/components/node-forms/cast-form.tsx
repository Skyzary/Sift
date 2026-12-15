import type {
  CastNodeData,
  CastRule,
  CastTargetType,
} from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, makeId } from "./fields";
import styles from "./node-forms.module.css";

const CAST_TYPES: CastTargetType[] = [
  "VARCHAR",
  "BIGINT",
  "DOUBLE",
  "DATE",
  "TIMESTAMP",
  "BOOLEAN",
];

export interface CastFormProps {
  data: CastNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: CastNodeData) => void;
}

export function CastForm({ data, inputSchemas, onChange }: CastFormProps) {
  const columns = inputSchemas.in ?? [];

  const addCast = () => {
    const next: CastRule = {
      id: makeId("cast"),
      column: columns[0]?.column_name ?? "",
      type: "VARCHAR",
      tryCast: true,
    };
    onChange({ ...data, casts: [...data.casts, next] });
  };

  const updateCast = (id: string, patch: Partial<CastRule>) => {
    onChange({
      ...data,
      casts: data.casts.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const removeCast = (id: string) => {
    onChange({ ...data, casts: data.casts.filter((c) => c.id !== id) });
  };

  return (
    <div className={styles.section}>
      {data.casts.map((item, index) => (
        <div key={item.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Преобразование #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              aria-label="Удалить"
              onClick={() => removeCast(item.id)}
            >
              ×
            </button>
          </div>

          <ColumnSelect
            label="Колонка"
            value={item.column}
            columns={columns}
            onChange={(column) => updateCast(item.id, { column })}
          />

          <div className={styles.field}>
            <span className={styles.fieldLabel}>Целевой тип</span>
            <select
              className={styles.select}
              aria-label="Целевой тип"
              value={item.type}
              onChange={(e) =>
                updateCast(item.id, {
                  type: e.target.value as CastTargetType,
                })
              }
            >
              {CAST_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={item.tryCast}
              onChange={(e) =>
                updateCast(item.id, { tryCast: e.target.checked })
              }
            />
            Безопасный TRY_CAST (NULL при ошибке)
          </label>
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addCast}>
        + Добавить приведение типа
      </button>
    </div>
  );
}
