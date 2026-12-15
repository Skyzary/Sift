import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { X } from "lucide-react";
import { NodeIcon } from "@/components/node-icon";
import {
  usePipelineStore,
  type PipelineNode,
} from "@/store/use-pipeline-store";
import styles from "./source-node.module.css";

function SourceNodeComponent({ id, data, selected }: NodeProps<PipelineNode>) {
  const removeNode = usePipelineStore((state) => state.removeNode);

  if (data.kind !== "source") {
    return null;
  }

  const nodeColor = typeof data.color === "string" ? data.color : undefined;

  return (
    <div
      className={`${styles.node} ${selected ? styles.selected : ""} ${nodeColor ? styles.colored : ""}`}
      style={nodeColor ? { ["--node-color" as string]: nodeColor } : undefined}
    >
      <div className={styles.header}>
        <span className={styles.badge} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <NodeIcon kind="source" size={12} />
          Source
        </span>
        <button
          type="button"
          title="Удалить источник"
          aria-label="Удалить источник"
          className={`${styles.removeButton} nodrag`}
          onClick={(e) => {
            e.stopPropagation();
            void removeNode(id);
          }}
        >
          <X size={12} />
        </button>
      </div>

      <div className={styles.label} title={data.fileName}>
        {data.label}
      </div>

      <Handle
        id="out"
        type="source"
        position={Position.Right}
        className={styles.handle}
      />
    </div>
  );
}

export const SourceNode = memo(SourceNodeComponent);
SourceNode.displayName = "SourceNode";

export default SourceNode;
