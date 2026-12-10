import { useId } from "react";
import type { ObjectFkLink, ObjectTypeNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { usePipelineStore } from "@/store/use-pipeline-store";
import { ColumnMultiSelect, ColumnSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export interface ObjectTypeFormProps {
  data: ObjectTypeNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: ObjectTypeNodeData) => void;
}

export function ObjectTypeForm({
  data,
  inputSchemas,
  onChange,
}: ObjectTypeFormProps) {
  const columns = inputSchemas.in ?? [];
  const datalistId = useId();
  const objectTypeNames = usePipelineStore((s) =>
    Array.from(
      new Set(
        s.nodes
          .filter((n) => n.data.kind === "objectType")
          .map((n) => (n.data.kind === "objectType" ? n.data.name.trim() : ""))
          .filter(Boolean),
      ),
    ),
  );

  const addLink = () => {
    const next: ObjectFkLink = {
      id: makeId("fk"),
      name: "related_to",
      foreignKey: columns[0]?.column_name ?? "",
      targetObjectType: "",
    };
    onChange({ ...data, links: [...data.links, next] });
  };

  const updateLink = (id: string, patch: Partial<ObjectFkLink>) => {
    onChange({
      ...data,
      links: data.links.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  };

  const removeLink = (id: string) => {
    onChange({ ...data, links: data.links.filter((l) => l.id !== id) });
  };

  return (
    <div className={styles.section}>
      <TextInput
        label="Имя типа объекта (Object Type)"
        value={data.name}
        placeholder="Customer"
        onChange={(name) => onChange({ ...data, name })}
      />

      <ColumnSelect
        label="Primary Key"
        value={data.primaryKey}
        columns={columns}
        onChange={(primaryKey) => onChange({ ...data, primaryKey })}
      />

      <ColumnSelect
        label="Заголовок (Title Column)"
        value={data.titleColumn}
        columns={columns}
        onChange={(titleColumn) => onChange({ ...data, titleColumn })}
      />

      <ColumnMultiSelect
        label="Свойства (Properties)"
        selected={data.properties}
        columns={columns}
        onChange={(properties) => onChange({ ...data, properties })}
      />

      {data.links.map((link, index) => (
        <div key={link.id} className={styles.card}>
          <div className={styles.cardHeader}>
            <span>Связь 1:N #{index + 1}</span>
            <button
              type="button"
              className={styles.removeButton}
              onClick={() => removeLink(link.id)}
            >
              ×
            </button>
          </div>

          <TextInput
            label="Имя связи"
            value={link.name}
            placeholder="placed_by"
            onChange={(name) => updateLink(link.id, { name })}
          />

          <ColumnSelect
            label="Внешний ключ (FK)"
            value={link.foreignKey}
            columns={columns}
            onChange={(foreignKey) => updateLink(link.id, { foreignKey })}
          />

          <TextInput
            label="Целевой Object Type"
            value={link.targetObjectType}
            placeholder="Customer"
            list={datalistId}
            onChange={(targetObjectType) =>
              updateLink(link.id, { targetObjectType })
            }
          />
        </div>
      ))}

      <datalist id={datalistId}>
        {objectTypeNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <button type="button" className={styles.addButton} onClick={addLink}>
        + Добавить связь (FK)
      </button>
    </div>
  );
}
