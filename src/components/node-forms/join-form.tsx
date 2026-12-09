import type { JoinKeyPair, JoinNodeData, JoinType } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

const JOIN_TYPES: JoinType[] = [
  "INNER",
  "LEFT",
  "RIGHT",
  "FULL",
  "SEMI",
  "ANTI",
];

export interface JoinFormProps {
  data: JoinNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: JoinNodeData) => void;
}

export function JoinForm({ data, inputSchemas, onChange }: JoinFormProps) {
  const leftColumns = inputSchemas.left ?? [];
  const rightColumns = inputSchemas.right ?? [];

  const addKey = () => {
    const next: JoinKeyPair = {
      id: makeId("jk"),
      left: leftColumns[0]?.column_name ?? "",
      right: rightColumns[0]?.column_name ?? "",
    };
    onChange({ ...data, keys: [...data.keys, next] });
  };

  const updateKey = (id: string, patch: Partial<JoinKeyPair>) => {
    onChange({
      ...data,
      keys: data.keys.map((k) => (k.id === id ? { ...k, ...patch } : k)),
    });
  };

  const removeKey = (id: string) => {
    onChange({
      ...data,
      keys: data.keys.filter((k) => k.id !== id),
    });
  };

  return (
    <div className={styles.section}>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Тип соединения</span>
        <select
          className={styles.select}
          value={data.joinType}
          onChange={(e) =>
            onChange({ ...data, joinType: e.target.value as JoinType })
          }
        >
          {JOIN_TYPES.map((jt) => (
            <option key={jt} value={jt}>
              {jt}
            </option>
          ))}
        </select>
      </div>

      <TextInput
        label="Суффикс при коллизии имён (right)"
        value={data.rightSuffix}
        placeholder="_right"
        onChange={(rightSuffix) => onChange({ ...data, rightSuffix })}
      />

      {data.keys.map((pair, index) => (
        <div key={pair.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Ключ #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeKey(pair.id)}
            >
              ×
            </button>
          </div>

          <ColumnSelect
            label="Левая колонка (left)"
            value={pair.left}
            columns={leftColumns}
            onChange={(left) => updateKey(pair.id, { left })}
          />

          <ColumnSelect
            label="Правая колонка (right)"
            value={pair.right}
            columns={rightColumns}
            onChange={(right) => updateKey(pair.id, { right })}
          />
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addKey}>
        + Добавить пару ключей
      </button>
    </div>
  );
}
