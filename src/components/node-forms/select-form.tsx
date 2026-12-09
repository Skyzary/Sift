import type { SelectNodeData, SelectRename } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnMultiSelect, ColumnSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export interface SelectFormProps {
  data: SelectNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: SelectNodeData) => void;
}

export function SelectForm({ data, inputSchemas, onChange }: SelectFormProps) {
  const columns = inputSchemas.in ?? [];

  const addRename = () => {
    const next: SelectRename = {
      id: makeId("ren"),
      from: columns[0]?.column_name ?? "",
      to: "",
    };
    onChange({ ...data, renames: [...data.renames, next] });
  };

  const updateRename = (id: string, patch: Partial<SelectRename>) => {
    onChange({
      ...data,
      renames: data.renames.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const removeRename = (id: string) => {
    onChange({
      ...data,
      renames: data.renames.filter((r) => r.id !== id),
    });
  };

  return (
    <div className={styles.section}>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Режим выбора</span>
        <select
          className={styles.select}
          value={data.mode}
          onChange={(e) =>
            onChange({
              ...data,
              mode: e.target.value as SelectNodeData["mode"],
            })
          }
        >
          <option value="keep">Оставить выбранные</option>
          <option value="drop">Исключить выбранные</option>
        </select>
      </div>

      <ColumnMultiSelect
        label={
          data.mode === "keep"
            ? "Колонки (пусто = все)"
            : "Колонки для исключения"
        }
        selected={data.columns}
        columns={columns}
        onChange={(next) => onChange({ ...data, columns: next })}
      />

      {data.renames.map((ren, index) => (
        <div key={ren.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Переименование #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeRename(ren.id)}
            >
              ×
            </button>
          </div>
          <ColumnSelect
            label="Из колонки"
            value={ren.from}
            columns={columns}
            onChange={(from) => updateRename(ren.id, { from })}
          />
          <TextInput
            label="Новое имя"
            value={ren.to}
            placeholder="new_name"
            onChange={(to) => updateRename(ren.id, { to })}
          />
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addRename}>
        + Переименовать колонку
      </button>
    </div>
  );
}
