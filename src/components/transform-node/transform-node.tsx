import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  usePipelineStore,
  type PipelineNode,
} from "@/store/use-pipeline-store";
import styles from "./transform-node.module.css";

export function TransformNode({ id, data, selected }: NodeProps<PipelineNode>) {
  const removeNode = usePipelineStore((s) => s.removeNode);

  if (data.kind === "source") {
    return null;
  }

  const badge = data.kind === "filter" ? "Filter" : "Clean";
  const summary =
    data.kind === "filter"
      ? `Условий: ${data.conditions.length} (${data.combinator})`
      : `Правил: ${data.rules.length}`;

  return (
    <div className={`${styles.node} ${selected ? styles.selected : ""}`}>
      <Handle
        type="target"
        position={Position.Left}
        className={styles.handle}
      />

      <div className={styles.header}>
        <span className={styles.badge}>{badge}</span>
        <button
          type="button"
          title="Удалить ноду"
          className={styles.removeButton}
          onClick={(e) => {
            e.stopPropagation();
            void removeNode(id);
          }}
        >
          ×
        </button>
      </div>

      <div className={styles.label}>{data.label}</div>
      <div className={styles.meta}>{summary}</div>

      <Handle
        type="source"
        position={Position.Right}
        className={styles.handle}
      />
    </div>
  );
}

export default TransformNode;
