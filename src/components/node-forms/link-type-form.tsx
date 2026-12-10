import { useId } from "react";
import type { LinkTypeNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { usePipelineStore } from "@/store/use-pipeline-store";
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
        list={datalistId}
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
        list={datalistId}
        onChange={(targetObjectType) => onChange({ ...data, targetObjectType })}
      />

      <datalist id={datalistId}>
        {objectTypeNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <ColumnSelect
        label="Колонка целевого ключа"
        value={data.targetKey}
        columns={columns}
        onChange={(targetKey) => onChange({ ...data, targetKey })}
      />
    </div>
  );
}
