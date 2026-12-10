import type { ComponentType } from "react";
import { FORM_REGISTRY, type NodeFormProps } from "@/components/node-forms";
import { getNodeDefinition } from "@/store/node-meta";
import { usePipelineStore } from "@/store/use-pipeline-store";
import styles from "./inspector-panel.module.css";

export function InspectorPanel() {
  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const selectedNodeData = usePipelineStore((s) =>
    s.selectedNodeId
      ? (s.nodes.find((n) => n.id === s.selectedNodeId)?.data ?? null)
      : null,
  );
  const inputSchemas = usePipelineStore((s) => s.inputSchemas);
  const updateNodeData = usePipelineStore((s) => s.updateNodeData);

  if (
    !selectedNodeId ||
    !selectedNodeData ||
    selectedNodeData.kind === "source"
  ) {
    return null;
  }

  const def = getNodeDefinition(selectedNodeData.kind);
  const FormComponent = FORM_REGISTRY[selectedNodeData.kind] as
    | ComponentType<NodeFormProps>
    | undefined;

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

      <div className={styles.body}>
        {FormComponent && (
          <FormComponent
            data={selectedNodeData}
            inputSchemas={inputSchemas}
            onChange={(next) => updateNodeData(selectedNodeId, () => next)}
          />
        )}
      </div>
    </aside>
  );
}

export default InspectorPanel;
