import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { OntologyFlowNode } from "@/store/use-ontology-store";
import styles from "./object-instance-node.module.css";

export function ObjectInstanceNode({
  data,
  selected,
}: NodeProps<OntologyFlowNode>) {
  const { instance } = data;

  return (
    <div className={`${styles.node} ${selected ? styles.selected : ""}`}>
      <Handle id="in" type="target" position={Position.Left} className={styles.handle} />
      <span className={styles.badge}>{instance.typeName}</span>
      <div className={styles.title} title={instance.title}>
        {instance.title}
      </div>
      <div className={styles.pk}>PK: {instance.primaryKey}</div>
      <Handle id="out" type="source" position={Position.Right} className={styles.handle} />
    </div>
  );
}

export default ObjectInstanceNode;
