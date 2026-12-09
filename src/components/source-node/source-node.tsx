import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  usePipelineStore,
  type PipelineNode,
} from "@/store/use-pipline-store";
import styles from "./source-node.module.css";

export function SourceNode({ id, data, selected }: NodeProps<PipelineNode>) {
  const removeNode = usePipelineStore((state) => state.removeNode);

  return (
    <div className={`${styles.node} ${selected ? styles.selected : ""}`}>
      <div className={styles.header}>
        <span className={styles.badge}>Source</span>
        <button
          type="button"
          title="Удалить источник"
          className={styles.removeButton}
          onClick={(e) => {
            e.stopPropagation();
            void removeNode(id);
          }}
        >
          ×
        </button>
      </div>

      <div className={styles.label} title={data.fileName}>
        {data.label}
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className={styles.handle}
      />
    </div>
  );
}

export default SourceNode;
