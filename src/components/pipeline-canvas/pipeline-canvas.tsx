import { useCallback, useEffect, useRef, type DragEvent } from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  usePipelineStore,
  type PipelineNode,
} from "@/store/use-pipeline-store";
import SourceNode from "@/components/source-node/source-node";
import styles from "./pipeline-canvas.module.css";

const SUPPORTED_EXTENSIONS = [".csv", ".json", ".parquet"] as const;
const MULTI_DROP_OFFSET_X = 260;

const isSupportedFile = (fileName: string): boolean => {
  const lower = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
};

const nodeTypes = {
  source: SourceNode,
};

function PipelineCanvasInner() {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const isRestoring = usePipelineStore((s) => s.isRestoring);
  const onNodesChange = usePipelineStore((s) => s.onNodesChange);
  const onEdgesChange = usePipelineStore((s) => s.onEdgesChange);
  const onConnect = usePipelineStore((s) => s.onConnect);
  const selectNode = usePipelineStore((s) => s.selectNode);
  const importSourceFile = usePipelineStore((s) => s.importSourceFile);

  const { screenToFlowPosition, fitView } = useReactFlow<PipelineNode>();
  const wasRestoringRef = useRef(false);

  useEffect(() => {
    if (isRestoring) {
      wasRestoringRef.current = true;
      return;
    }
    if (wasRestoringRef.current && nodes.length > 0) {
      wasRestoringRef.current = false;
      void fitView();
    }
  }, [isRestoring, nodes.length, fitView]);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) {
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      if (!e.dataTransfer.types.includes("Files")) {
        return;
      }
      e.preventDefault();
      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) {
        return;
      }

      const validFiles = files.filter((file) => isSupportedFile(file.name));
      const invalidFiles = files.filter((file) => !isSupportedFile(file.name));

      if (invalidFiles.length > 0) {
        const names = invalidFiles.map((f) => f.name).join(", ");
        usePipelineStore.setState({
          error: `Неподдерживаемый формат файла: ${names}. Поддерживаются только ${SUPPORTED_EXTENSIONS.join(", ")}.`,
        });
      }

      if (validFiles.length === 0) {
        return;
      }

      const basePosition = screenToFlowPosition({
        x: e.clientX,
        y: e.clientY,
      });

      validFiles.forEach((file, index) => {
        const position = {
          x: basePosition.x + index * MULTI_DROP_OFFSET_X,
          y: basePosition.y,
        };
        void importSourceFile(file, position);
      });
    },
    [importSourceFile, screenToFlowPosition],
  );

  const handleNodeClick: NodeMouseHandler<PipelineNode> = useCallback(
    (_, node) => {
      void selectNode(node.id);
    },
    [selectNode],
  );

  const handlePaneClick = useCallback(() => {
    void selectNode(null);
  }, [selectNode]);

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
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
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

export function PipelineCanvas() {
  return (
    <ReactFlowProvider>
      <PipelineCanvasInner />
    </ReactFlowProvider>
  );
}

export default PipelineCanvas;
