import type { FuzzyAlgorithm, FuzzyNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, NumberInput, TextInput } from "./fields";
import styles from "./node-forms.module.css";

export interface FuzzyFormProps {
  data: FuzzyNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: FuzzyNodeData) => void;
}

export function FuzzyForm({ data, inputSchemas, onChange }: FuzzyFormProps) {
  const leftCols = inputSchemas.left ?? [];
  const rightCols = inputSchemas.right ?? [];

  return (
    <div className={styles.section}>
      <ColumnSelect
        label="Колонка слева (left)"
        value={data.leftColumn}
        columns={leftCols}
        onChange={(leftColumn) => onChange({ ...data, leftColumn })}
      />

      <ColumnSelect
        label="Колонка справа (right)"
        value={data.rightColumn}
        columns={rightCols}
        onChange={(rightColumn) => onChange({ ...data, rightColumn })}
      />

      <div className={styles.field}>
        <span className={styles.fieldLabel}>Алгоритм</span>
        <select
          className={styles.select}
          value={data.algorithm}
          onChange={(e) =>
            onChange({
              ...data,
              algorithm: e.target.value as FuzzyAlgorithm,
            })
          }
        >
          <option value="jaro_winkler">Jaro-Winkler</option>
          <option value="levenshtein">Levenshtein</option>
        </select>
      </div>

      <NumberInput
        label="Порог сходства (0–1)"
        value={data.threshold}
        min={0}
        max={1}
        step={0.05}
        onChange={(threshold) => onChange({ ...data, threshold })}
      />

      <label className={styles.checkboxLabel}>
        <input
          type="checkbox"
          checked={data.keepBestOnly}
          onChange={(e) =>
            onChange({ ...data, keepBestOnly: e.target.checked })
          }
        />
        Только лучшее совпадение на строку
      </label>

      <TextInput
        label="Суффикс коллизий (right)"
        value={data.rightSuffix}
        placeholder="_right"
        onChange={(rightSuffix) => onChange({ ...data, rightSuffix })}
      />

      <div className={styles.hint}>
        Нечёткое сопоставление сравнивает пары строк из обеих таблиц (O(|L| ×
        |R|)). На больших таблицах предварительно отфильтруйте данные.
      </div>
    </div>
  );
}
