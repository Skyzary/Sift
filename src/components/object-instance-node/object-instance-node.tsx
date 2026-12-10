import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { OntologyFlowNode } from "@/store/use-ontology-store";
import styles from "./object-instance-node.module.css";

const ENTITY_COLORS = [
  "#8b5cf6", // violet
  "#10b981", // emerald
  "#f59e0b", // amber
  "#ec4899", // pink
  "#06b6d4", // cyan
  "#6366f1", // indigo
] as const;

function getEntityColor(typeName: string): string {
  let hash = 0;
  for (let i = 0; i < typeName.length; i += 1) {
    hash = (hash * 31 + typeName.charCodeAt(i)) | 0;
  }
  return ENTITY_COLORS[Math.abs(hash) % ENTITY_COLORS.length];
}

export function ObjectInstanceNode({
  data,
  selected,
}: NodeProps<OntologyFlowNode>) {
  const { instance } = data;
  const accentColor = getEntityColor(instance.typeName);
  const initial = (instance.title || instance.typeName || "?").trim().charAt(0).toUpperCase();

  return (
    <div
      className={`${styles.node} ${selected ? styles.selected : ""}`}
      style={{ ["--entity-color" as string]: accentColor }}
    >
      <Handle id="in" type="target" position={Position.Left} className={styles.handle} />
      <div className={styles.avatar} aria-hidden="true">
        {initial}
      </div>
      <div className={styles.content}>
        <span className={styles.badge}>{instance.typeName}</span>
        <div className={styles.title} title={instance.title}>
          {instance.title}
        </div>
        <div className={styles.pk} title={instance.primaryKey}>
          #{instance.primaryKey}
        </div>
      </div>
      <Handle id="out" type="source" position={Position.Right} className={styles.handle} />
    </div>
  );
}

export default ObjectInstanceNode;
