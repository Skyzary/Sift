import type { LinkTypeNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, TextInput } from "./fields";
import styles from "./node-forms.module.css";

export interface LinkTypeFormProps {
  data: LinkTypeNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: LinkTypeNodeData) => void;
}

export function LinkTypeForm({
  data,
  inputSchemas,
  onChange,
}: LinkTypeFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <TextInput
        label="Имя связи (Link Type)"
        value={data.name}
        placeholder="has_tag"
        onChange={(name) => onChange({ ...data, name })}
      />

      <TextInput
        label="Исходный Object Type"
        value={data.sourceObjectType}
        placeholder="Customer"
        onChange={(sourceObjectType) => onChange({ ...data, sourceObjectType })}
      />

      <ColumnSelect
        label="Колонка исходного ключа"
        value={data.sourceKey}
        columns={columns}
        onChange={(sourceKey) => onChange({ ...data, sourceKey })}
      />

      <TextInput
        label="Целевой Object Type"
        value={data.targetObjectType}
        placeholder="Tag"
        onChange={(targetObjectType) => onChange({ ...data, targetObjectType })}
      />

      <ColumnSelect
        label="Колонка целевого ключа"
        value={data.targetKey}
        columns={columns}
        onChange={(targetKey) => onChange({ ...data, targetKey })}
      />
    </div>
  );
}
