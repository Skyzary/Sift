import { useId } from "react";
import type { JoinKeyPair, JoinNodeData, JoinType } from "@/engine/types";
import { ColumnSelect, makeId, TextInput } from "./fields";
import type { NodeFormProps } from "./index";
import styles from "./node-forms.module.css";

const JOIN_TYPES: JoinType[] = [
  "INNER",
  "LEFT",
  "RIGHT",
  "FULL",
  "SEMI",
  "ANTI",
];

export type JoinFormProps = NodeFormProps<JoinNodeData>;

export function JoinForm({ data, inputSchemas, onChange }: JoinFormProps) {
  const joinTypeId = useId();
  const leftColumns = inputSchemas.left ?? [];
  const rightColumns = inputSchemas.right ?? [];
  const showsRightColumns =
    data.joinType !== "SEMI" && data.joinType !== "ANTI";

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
      {(leftColumns.length === 0 || rightColumns.length === 0) && (
        <div className={styles.hint}>
          Подключите оба входа: left ({leftColumns.length} кол.) и right (
          {rightColumns.length} кол.).
        </div>
      )}

      <div className={styles.field}>
        <label htmlFor={joinTypeId} className={styles.fieldLabel}>
          Тип соединения
        </label>
        <select
          id={joinTypeId}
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

      {showsRightColumns && (
        <TextInput
          label="Суффикс при коллизии имён (right)"
          value={data.rightSuffix}
          placeholder="_right"
          onChange={(rightSuffix) => onChange({ ...data, rightSuffix })}
        />
      )}

      {data.keys.map((pair, index) => (
        <div key={pair.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Ключ #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              aria-label={`Удалить ключ #${index + 1}`}
              title="Удалить пару ключей"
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
