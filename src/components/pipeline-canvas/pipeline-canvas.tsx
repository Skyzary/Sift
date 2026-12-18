import {
  useCallback,
  useEffect,
  useMemo,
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
  SelectionMode,
  useReactFlow,
  type EdgeTypes,
  type IsValidConnection,
  type Node,
  type NodeMouseHandler,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import { X } from "lucide-react";
import "@xyflow/react/dist/style.css";
import ContextMenu from "@/components/context-menu/context-menu";
import SaveCustomNodeModal from "@/components/custom-node-modal/save-custom-node-modal";
import PipelineNodeCard from "@/components/pipeline-node/pipeline-node";
import { SignalEdge } from "@/components/signal-edge/signal-edge";
import SourceNode from "@/components/source-node/source-node";
import { getAllNodeDefinitions } from "@/store/node-meta";
import { useCustomNodesStore } from "@/store/use-custom-nodes-store";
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

const GROUP_COLORS = [
  "#38bdf8",
  "#8b5cf6",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#ef4444",
] as const;

type GroupFrameNodeData = {
  label: string;
  groupId: string;
  color: string;
};

function GroupFrameNode({ data }: NodeProps<Node<GroupFrameNodeData>>) {
  const removeGroup = usePipelineStore((s) => s.removeGroup);
  const setGroupColor = usePipelineStore((s) => s.setGroupColor);
  return (
    <div
      className={styles.groupFrame}
      style={{ ["--group-color" as string]: data.color }}
    >
      <div className={styles.groupHeader}>
        <span className={styles.groupLabel}>{data.label}</span>
        <div className={styles.groupControls}>
          <div className={styles.groupColors} role="group" aria-label="Цвет группы">
            {GROUP_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`${styles.colorDot} ${
                  data.color === c ? styles.colorDotActive : ""
                }`}
                style={{ backgroundColor: c }}
                title="Выбрать цвет группы"
                aria-label={`Цвет ${c}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setGroupColor(data.groupId, c);
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className={styles.groupCloseBtn}
            title="Разгруппировать"
            aria-label="Разгруппировать"
            onClick={(e) => {
              e.stopPropagation();
              removeGroup(data.groupId);
            }}
          >
            <X size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}

const nodeTypes: NodeTypes = {
  ...Object.fromEntries(
    getAllNodeDefinitions().map((def) => [
      def.kind,
      def.kind === "source" ? SourceNode : PipelineNodeCard,
    ]),
  ),
  groupFrame: GroupFrameNode,
} as NodeTypes;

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
  selectedNodeIds: string[];
}

interface PipelineCanvasProps {
  onImportClick?: () => void;
}

function PipelineCanvasInner({ onImportClick }: PipelineCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [saveCustomNodes, setSaveCustomNodes] = useState<PipelineNode[] | null>(
    null,
  );
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const groups = usePipelineStore((s) => s.groups);
  const nodeClipboard = usePipelineStore((s) => s.nodeClipboard);
  const addCustomNodeFromTemplate = usePipelineStore(
    (s) => s.addCustomNodeFromTemplate,
  );
  const customTemplates = useCustomNodesStore((s) => s.templates);
  const saveCustomTemplate = useCustomNodesStore((s) => s.saveTemplate);
  const removeCustomTemplate = useCustomNodesStore((s) => s.removeTemplate);
  const copyNodes = usePipelineStore((s) => s.copyNodes);
  const cutNodes = usePipelineStore((s) => s.cutNodes);
  const pasteNodes = usePipelineStore((s) => s.pasteNodes);
  const createGroup = usePipelineStore((s) => s.createGroup);
  const addNodeToGroup = usePipelineStore((s) => s.addNodeToGroup);
  const removeGroup = usePipelineStore((s) => s.removeGroup);
  const undo = usePipelineStore((s) => s.undo);
  const redo = usePipelineStore((s) => s.redo);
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
    (
      event: MouseEvent | ReactMouseEvent,
      sourceNodeId?: string,
      explicitSelectedIds?: string[],
    ) => {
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
      const currentSelectedIds =
        explicitSelectedIds ??
        usePipelineStore
          .getState()
          .nodes.filter((n) => n.selected)
          .map((n) => n.id);
      setMenu({
        x,
        y,
        flowPosition,
        sourceNodeId,
        selectedNodeIds: currentSelectedIds,
      });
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!(e.metaKey || e.ctrlKey)) return;

      const selectedIds = nodes.filter((n) => n.selected).map((n) => n.id);
      const key = e.key.toLowerCase();
      if (key === "z" && e.shiftKey) {
        e.preventDefault();
        redo();
      } else if (key === "z") {
        e.preventDefault();
        undo();
      } else if (key === "y" && !e.shiftKey) {
        e.preventDefault();
        redo();
      } else if (key === "c" && selectedIds.length > 0) {
        e.preventDefault();
        copyNodes(selectedIds);
      } else if (key === "x" && selectedIds.length > 0) {
        e.preventDefault();
        cutNodes(selectedIds);
      } else if (key === "v" && nodeClipboard) {
        e.preventDefault();
        pasteNodes();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [nodes, nodeClipboard, copyNodes, cutNodes, pasteNodes, undo, redo]);

  const flowNodes = useMemo(() => {
    const groupNodes: Node[] = [];
    for (const group of groups) {
      const members = nodes.filter((n) => group.nodeIds.includes(n.id));
      if (members.length === 0) continue;
      const minX = Math.min(...members.map((n) => n.position.x));
      const minY = Math.min(...members.map((n) => n.position.y));
      const maxX = Math.max(
        ...members.map((n) => n.position.x + (n.measured?.width ?? 220)),
      );
      const maxY = Math.max(
        ...members.map((n) => n.position.y + (n.measured?.height ?? 86)),
      );
      const padX = 24;
      const padTop = 38;
      const padBottom = 22;
      const width = maxX - minX + padX * 2;
      const height = maxY - minY + padTop + padBottom;
      groupNodes.push({
        id: group.id,
        type: "groupFrame",
        position: { x: minX - padX, y: minY - padTop },
        data: { label: group.label, groupId: group.id, color: group.color },
        draggable: false,
        selectable: false,
        zIndex: 0,
        width,
        height,
        style: {
          width,
          height,
          pointerEvents: "none",
        },
      });
    }
    const elevatedNodes = nodes.map((n) => ({ ...n, zIndex: 1 }));
    return [...groupNodes, ...elevatedNodes];
  }, [groups, nodes]);

  return (
    <div
      ref={wrapperRef}
      className={styles.wrapper}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={flowNodes as PipelineNode[]}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        selectionOnDrag
        panOnScroll
        panOnDrag={[1, 2]}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={["Shift", "Meta", "Control"]}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        onMoveStart={() => setMenu(null)}
        onNodeDragStart={() => setMenu(null)}
        onPaneContextMenu={(event) => openMenu(event)}
        onSelectionContextMenu={(event, selectedNodes) =>
          openMenu(
            event,
            selectedNodes[0]?.id,
            selectedNodes.map((n) => n.id),
          )
        }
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
          canPaste={nodeClipboard !== null}
          canGroup={
            Boolean(menu.sourceNodeId) || menu.selectedNodeIds.length >= 2
          }
          canSaveAsCustom={(() => {
            const ids =
              menu.selectedNodeIds.length > 0
                ? menu.selectedNodeIds
                : menu.sourceNodeId
                  ? [menu.sourceNodeId]
                  : [];
            if (ids.length === 0) return false;
            const picked = nodes.filter((n) => ids.includes(n.id));
            return (
              picked.length > 0 &&
              picked.every((n) => n.data.kind !== "source")
            );
          })()}
          customTemplates={customTemplates}
          onSaveAsCustom={() => {
            const ids =
              menu.selectedNodeIds.length > 0
                ? menu.selectedNodeIds
                : menu.sourceNodeId
                  ? [menu.sourceNodeId]
                  : [];
            const picked = nodes.filter(
              (n) => ids.includes(n.id) && n.data.kind !== "source",
            );
            if (picked.length > 0) {
              setSaveCustomNodes(picked);
            }
          }}
          onSelectCustomTemplate={(tpl) =>
            void addCustomNodeFromTemplate(
              tpl,
              menu.sourceNodeId ? undefined : menu.flowPosition,
              menu.sourceNodeId,
            )
          }
          onRemoveCustomTemplate={(id) => void removeCustomTemplate(id)}
          activeGroupId={
            menu.sourceNodeId
              ? (groups.find((g) => g.nodeIds.includes(menu.sourceNodeId!))
                  ?.id ?? null)
              : null
          }
          availableGroups={
            menu.sourceNodeId
              ? groups
                  .filter((g) => !g.nodeIds.includes(menu.sourceNodeId!))
                  .map((g) => ({ id: g.id, label: g.label }))
              : []
          }
          onAddToGroup={(groupId) => {
            if (menu.sourceNodeId) {
              addNodeToGroup(groupId, menu.sourceNodeId);
            }
          }}
          onCopy={() => {
            const targetIds =
              menu.selectedNodeIds.length > 0
                ? menu.selectedNodeIds
                : menu.sourceNodeId
                  ? [menu.sourceNodeId]
                  : [];
            copyNodes(targetIds);
          }}
          onCut={() => {
            const targetIds =
              menu.selectedNodeIds.length > 0
                ? menu.selectedNodeIds
                : menu.sourceNodeId
                  ? [menu.sourceNodeId]
                  : [];
            cutNodes(targetIds);
          }}
          onPaste={() => pasteNodes(menu.flowPosition)}
          onGroup={() => {
            const targetIds =
              menu.selectedNodeIds.length >= 2
                ? menu.selectedNodeIds
                : menu.sourceNodeId
                  ? [menu.sourceNodeId]
                  : [];
            createGroup(targetIds);
          }}
          onUngroup={removeGroup}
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

      {saveCustomNodes && (
        <SaveCustomNodeModal
          selectedNodes={saveCustomNodes}
          edges={edges}
          onSave={async (tpl) => {
            await saveCustomTemplate(tpl);
          }}
          onClose={() => setSaveCustomNodes(null)}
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
