import type { DragEvent } from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { usePipelineStore } from "@/store/use-pipline-store";
import SourceNode from "@/components/source-node/source-node";
import styles from "./pipeline-canvas.module.css";

const nodeTypes = {
  source: SourceNode,
};

export function PipelineCanvas() {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const onNodesChange = usePipelineStore((s) => s.onNodesChange);
  const onEdgesChange = usePipelineStore((s) => s.onEdgesChange);
  const onConnect = usePipelineStore((s) => s.onConnect);
  const selectNode = usePipelineStore((s) => s.selectNode);
  const importSourceFile = usePipelineStore((s) => s.importSourceFile);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) {
      void importSourceFile(file);
    }
  };

  return (
    <div
      className={styles.wrapper}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={(_, node) => void selectNode(node.id)}
        onPaneClick={() => void selectNode(null)}
        fitView
      >
        <Background gap={16} size={1} />
        <Controls />
        <MiniMap />
      </ReactFlow>

      {nodes.length === 0 && (
        <div className={styles.dropHint}>
          Перетащите CSV, JSON или Parquet сюда (или нажмите «Импорт файла» сверху)
        </div>
      )}
    </div>
  );
}

export default PipelineCanvas;
