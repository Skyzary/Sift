import type { UnionNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import styles from "./node-forms.module.css";

export interface UnionFormProps {
  data: UnionNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: UnionNodeData) => void;
}

export function UnionForm({ data, inputSchemas, onChange }: UnionFormProps) {
  const leftCols = inputSchemas.left?.length ?? 0;
  const rightCols = inputSchemas.right?.length ?? 0;

  return (
    <div className={styles.section}>
      <div className={styles.hint}>
        Колонок: left = {leftCols}, right = {rightCols}. Объединение идёт по
        совпадению имён (BY NAME).
      </div>

      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          checked={data.distinct}
          onChange={(e) => onChange({ ...data, distinct: e.target.checked })}
        />
        Удалять дубликаты строк (UNION вместо UNION ALL)
      </label>
    </div>
  );
}
