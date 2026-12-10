import type { JsonNodeData, JsonOpType, JsonOperation } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, makeId, nextUniqueAlias, TextInput } from "./fields";
import styles from "./node-forms.module.css";

export interface JsonFormProps {
  data: JsonNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: JsonNodeData) => void;
}

export function JsonForm({ data, inputSchemas, onChange }: JsonFormProps) {
  const columns = inputSchemas.in ?? [];

  const addOp = () => {
    const next: JsonOperation = {
      id: makeId("jsn"),
      op: "json_extract",
      column: columns[0]?.column_name ?? "",
      path: "$.key",
      alias: nextUniqueAlias(
        "extracted",
        data.operations.map((o) => o.alias),
      ),
    };
    onChange({ ...data, operations: [...data.operations, next] });
  };

  const updateOp = (id: string, patch: Partial<JsonOperation>) => {
    onChange({
      ...data,
      operations: data.operations.map((o) =>
        o.id === id ? { ...o, ...patch } : o,
      ),
    });
  };

  const removeOp = (id: string) => {
    onChange({
      ...data,
      operations: data.operations.filter((o) => o.id !== id),
    });
  };

  return (
    <div className={styles.section}>
      {data.operations.map((op, index) => (
        <div key={op.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Операция #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeOp(op.id)}
            >
              ×
            </button>
          </div>

          <select
            className={styles.select}
            value={op.op}
            onChange={(e) =>
              updateOp(op.id, { op: e.target.value as JsonOpType })
            }
          >
            <option value="json_extract">json_extract_string</option>
            <option value="unnest">UNNEST (список)</option>
            <option value="struct_flatten">Flatten (структура)</option>
          </select>

          <ColumnSelect
            label="Колонка"
            value={op.column}
            columns={columns}
            onChange={(column) => updateOp(op.id, { column })}
          />

          {op.op === "json_extract" && (
            <TextInput
              label="JSONPath"
              value={op.path}
              placeholder="$.user.name"
              onChange={(path) => updateOp(op.id, { path })}
            />
          )}

          {op.op !== "struct_flatten" && (
            <TextInput
              label="Псевдоним"
              value={op.alias}
              onChange={(alias) => updateOp(op.id, { alias })}
            />
          )}
        </div>
      ))}

      <button type="button" className={styles.addButton} onClick={addOp}>
        + Добавить операцию
      </button>
    </div>
  );
}
