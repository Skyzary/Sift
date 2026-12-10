import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type EdgeTypes,
  type IsValidConnection,
  type NodeMouseHandler,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import ContextMenu from "@/components/context-menu/context-menu";
import PipelineNodeCard from "@/components/pipeline-node/pipeline-node";
import { SignalEdge } from "@/components/signal-edge/signal-edge";
import SourceNode from "@/components/source-node/source-node";
import { getAllNodeDefinitions } from "@/store/node-meta";
import {
  isValidPipelineConnection,
  usePipelineStore,
  type PipelineNode,
} from "@/store/use-pipeline-store";
import styles from "./pipeline-canvas.module.css";

const SUPPORTED_EXTENSIONS = [".csv", ".json", ".parquet", ".xlsx"] as const;
const MULTI_DROP_OFFSET_X = 260;

const isSupportedFile = (fileName: string): boolean => {
  const lower = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
};

const nodeTypes: NodeTypes = Object.fromEntries(
  getAllNodeDefinitions().map((def) => [
    def.kind,
    def.kind === "source" ? SourceNode : PipelineNodeCard,
  ]),
) as NodeTypes;

const edgeTypes: EdgeTypes = {
  default: SignalEdge,
  signal: SignalEdge,
};

const MENU_WIDTH = 220;
const MENU_HEIGHT = 160;
const MENU_PADDING = 8;

interface MenuState {
  x: number;
  y: number;
  flowPosition: { x: number; y: number };
  sourceNodeId?: string;
}

interface PipelineCanvasProps {
  onImportClick?: () => void;
}

function PipelineCanvasInner({ onImportClick }: PipelineCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const isRestoring = usePipelineStore((s) => s.isRestoring);
  const layoutVersion = usePipelineStore((s) => s.layoutVersion);
  const onNodesChange = usePipelineStore((s) => s.onNodesChange);
  const onEdgesChange = usePipelineStore((s) => s.onEdgesChange);
  const onConnect = usePipelineStore((s) => s.onConnect);
  const selectNode = usePipelineStore((s) => s.selectNode);
  const importSourceFile = usePipelineStore((s) => s.importSourceFile);
  const addTransformNode = usePipelineStore((s) => s.addTransformNode);

  const { screenToFlowPosition, fitView } = useReactFlow<PipelineNode>();
  const wasRestoringRef = useRef(false);

  const openMenu = useCallback(
    (event: MouseEvent | ReactMouseEvent, sourceNodeId?: string) => {
      event.preventDefault();
      const bounds = wrapperRef.current?.getBoundingClientRect();
      const rawX = bounds ? event.clientX - bounds.left : event.clientX;
      const rawY = bounds ? event.clientY - bounds.top : event.clientY;
      const maxX = bounds
        ? Math.max(MENU_PADDING, bounds.width - MENU_WIDTH - MENU_PADDING)
        : rawX;
      const maxY = bounds
        ? Math.max(MENU_PADDING, bounds.height - MENU_HEIGHT - MENU_PADDING)
        : rawY;
      const x = Math.min(Math.max(MENU_PADDING, rawX), maxX);
      const y = Math.min(Math.max(MENU_PADDING, rawY), maxY);
      const flowPosition = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      setMenu({ x, y, flowPosition, sourceNodeId });
    },
    [screenToFlowPosition],
  );

  useEffect(() => {
    if (!menu) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(null);
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-context-menu="true"]')) {
        return;
      }
      setMenu(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [menu]);

  const isValidConnection: IsValidConnection = useCallback(
    (connection) =>
      isValidPipelineConnection(nodes, edges, {
        source: connection.source,
        target: connection.target,
        targetHandle: connection.targetHandle ?? null,
      }),
    [nodes, edges],
  );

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

  const prevLayoutVersionRef = useRef(layoutVersion);

  useEffect(() => {
    if (layoutVersion === prevLayoutVersionRef.current) {
      return;
    }
    prevLayoutVersionRef.current = layoutVersion;
    if (layoutVersion > 0) {
      const rafId = requestAnimationFrame(() => {
        void fitView({ padding: 0.2, duration: 300 });
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [layoutVersion, fitView]);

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
      setMenu(null);
      void selectNode(node.id);
    },
    [selectNode],
  );

  const handlePaneClick = useCallback(() => {
    setMenu(null);
    void selectNode(null);
  }, [selectNode]);

  return (
    <div
      ref={wrapperRef}
      className={styles.wrapper}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        onMoveStart={() => setMenu(null)}
        onNodeDragStart={() => setMenu(null)}
        onPaneContextMenu={(event) => openMenu(event)}
        onNodeContextMenu={(event, node: PipelineNode) =>
          openMenu(event, node.id)
        }
        fitView
      >
        <Background gap={16} size={1} />
        <MiniMap />
        <Controls />
      </ReactFlow>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          sourceNodeId={menu.sourceNodeId}
          onSelect={(kind) =>
            void addTransformNode(
              kind,
              menu.sourceNodeId ? undefined : menu.flowPosition,
              menu.sourceNodeId,
            )
          }
          onClose={() => setMenu(null)}
        />
      )}

      {nodes.length === 0 && (
        <div className={styles.dropHint}>
          <p className={styles.dropHintText}>
            Перетащите CSV, JSON или Parquet сюда (или ПКМ для добавления нод)
          </p>
          {onImportClick && (
            <button
              type="button"
              className={styles.dropHintButton}
              onClick={onImportClick}
            >
              Импорт данных
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PipelineCanvas({ onImportClick }: PipelineCanvasProps) {
  return (
    <ReactFlowProvider>
      <PipelineCanvasInner onImportClick={onImportClick} />
    </ReactFlowProvider>
  );
}

export default PipelineCanvas;
