import type { ComponentType } from "react";
import { FORM_REGISTRY, type NodeFormProps } from "@/components/node-forms";
import { getNodeDefinition } from "@/store/node-meta";
import { usePipelineStore } from "@/store/use-pipeline-store";
import styles from "./inspector-panel.module.css";

const NODE_COLORS = [
  { value: "", label: "По умолчанию" },
  { value: "#38bdf8", label: "Голубой" },
  { value: "#8b5cf6", label: "Фиолетовый" },
  { value: "#10b981", label: "Изумрудный" },
  { value: "#f59e0b", label: "Янтарный" },
  { value: "#ec4899", label: "Розовый" },
  { value: "#ef4444", label: "Красный" },
] as const;

export function InspectorPanel() {
  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const selectedNodeData = usePipelineStore((s) =>
    s.selectedNodeId
      ? (s.nodes.find((n) => n.id === s.selectedNodeId)?.data ?? null)
      : null,
  );
  const inputSchemas = usePipelineStore((s) => s.inputSchemas);
  const updateNodeData = usePipelineStore((s) => s.updateNodeData);

  if (!selectedNodeId || !selectedNodeData) {
    return null;
  }

  const def = getNodeDefinition(selectedNodeData.kind);
  const FormComponent = FORM_REGISTRY[selectedNodeData.kind] as
    | ComponentType<NodeFormProps>
    | undefined;
  const currentColor =
    typeof selectedNodeData.color === "string" ? selectedNodeData.color : "";

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <input
          type="text"
          className={styles.titleInput}
          value={selectedNodeData.label}
          aria-label="Название ноды"
          onChange={(e) => {
            const label = e.target.value;
            updateNodeData(selectedNodeId, (prev) => ({ ...prev, label }));
          }}
        />
        <span className={styles.badge}>{def.title}</span>
      </div>

      <div className={styles.colorRow}>
        <span className={styles.colorLabel}>Цвет ноды</span>
        <div className={styles.colorDots} role="group" aria-label="Цвет ноды">
          {NODE_COLORS.map((c) => (
            <button
              key={c.value || "default"}
              type="button"
              className={`${styles.colorDot} ${
                currentColor === c.value ? styles.colorDotActive : ""
              } ${!c.value ? styles.colorDotDefault : ""}`}
              style={c.value ? { backgroundColor: c.value } : undefined}
              title={c.label}
              aria-label={c.label}
              onClick={() =>
                updateNodeData(selectedNodeId, (prev) => ({
                  ...prev,
                  color: c.value || undefined,
                }))
              }
            />
          ))}
        </div>
      </div>

      <div className={styles.body}>
        {selectedNodeData.kind === "source" ? (
          <div className={styles.sourceMeta}>
            Файл источника: <code>{selectedNodeData.fileName}</code>
          </div>
        ) : (
          FormComponent && (
            <FormComponent
              data={selectedNodeData}
              inputSchemas={inputSchemas}
              onChange={(next) => updateNodeData(selectedNodeId, () => next)}
            />
          )
        )}
      </div>
    </aside>
  );
}

export default InspectorPanel;
