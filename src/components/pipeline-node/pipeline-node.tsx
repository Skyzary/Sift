import { Handle, Position, type NodeProps } from "@xyflow/react";
import { X } from "lucide-react";
import { NodeIcon } from "@/components/node-icon";
import { getNodeDefinition, summarizeNode } from "@/store/node-meta";
import {
  usePipelineStore,
  type PipelineNode as PipelineFlowNode,
} from "@/store/use-pipeline-store";
import styles from "./pipeline-node.module.css";

function getHandleTop(index: number, total: number): string | undefined {
  if (total <= 1) {
    return undefined;
  }
  const pct = ((index + 1) / (total + 1)) * 100;
  return `${pct}%`;
}

export function PipelineNode({
  id,
  data,
  selected,
}: NodeProps<PipelineFlowNode>) {
  const removeNode = usePipelineStore((s) => s.removeNode);
  const def = getNodeDefinition(data.kind);
  const summary = summarizeNode(data);
  const nodeColor = typeof data.color === "string" ? data.color : undefined;

  return (
    <div
      className={`${styles.node} ${selected ? styles.selected : ""} ${nodeColor ? styles.colored : ""}`}
      style={nodeColor ? { ["--node-color" as string]: nodeColor } : undefined}
    >
      {def.inputs.map((handleId, index) => {
        const top = getHandleTop(index, def.inputs.length);
        return (
          <div key={`in-${handleId}`}>
            <Handle
              id={handleId}
              type="target"
              position={Position.Left}
              className={styles.handle}
              style={top ? { top } : undefined}
            />
            {def.inputs.length > 1 && top && (
              <span className={styles.handleLabelLeft} style={{ top }}>
                {handleId}
              </span>
            )}
          </div>
        );
      })}

      <div className={styles.header}>
        <span className={styles.badge} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <NodeIcon kind={data.kind} size={12} />
          {def.title}
        </span>
        <button
          type="button"
          title="Удалить ноду"
          className={styles.removeButton}
          onClick={(e) => {
            e.stopPropagation();
            void removeNode(id);
          }}
        >
          <X size={12} />
        </button>
      </div>

      <div className={styles.label} title={data.label}>
        {data.label}
      </div>
      <div className={styles.meta} title={summary}>
        {summary}
      </div>

      {def.outputs.map((handleId, index) => {
        const top = getHandleTop(index, def.outputs.length);
        return (
          <div key={`out-${handleId}`}>
            <Handle
              id={handleId}
              type="source"
              position={Position.Right}
              className={styles.handle}
              style={top ? { top } : undefined}
            />
            {def.outputs.length > 1 && top && (
              <span className={styles.handleLabelRight} style={{ top }}>
                {handleId}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default PipelineNode;
