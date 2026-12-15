import type { UnpivotNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnMultiSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

export interface UnpivotFormProps {
  data: UnpivotNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: UnpivotNodeData) => void;
}

export function UnpivotForm({
  data,
  inputSchemas,
  onChange,
}: UnpivotFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <ColumnMultiSelect
        label="Колонки для сворачивания"
        selected={data.columns}
        columns={columns}
        onChange={(next) => onChange({ ...data, columns: next })}
      />

      <TextInput
        label="Колонка имени (NAME)"
        value={data.nameColumn}
        onChange={(nameColumn) => onChange({ ...data, nameColumn })}
      />

      <TextInput
        label="Колонка значения (VALUE)"
        value={data.valueColumn}
        onChange={(valueColumn) => onChange({ ...data, valueColumn })}
      />

      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          checked={data.castToVarchar}
          onChange={(e) =>
            onChange({ ...data, castToVarchar: e.target.checked })
          }
        />
        Привести значения к VARCHAR перед UNPIVOT
      </label>
    </div>
  );
}
