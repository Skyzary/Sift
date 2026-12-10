import { useEffect, useRef, useState } from "react";
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import AuditLogPanel from "@/components/audit-log-panel/audit-log-panel";
import ObjectInspector from "@/components/object-inspector/object-inspector";
import ObjectInstanceNode from "@/components/object-instance-node/object-instance-node";
import {
  useOntologyStore,
  type OntologyFlowNode,
} from "@/store/use-ontology-store";
import { useUiStore } from "@/store/use-ui-store";
import styles from "./ontology-explorer.module.css";

const ontologyNodeTypes: NodeTypes = {
  objectInstance: ObjectInstanceNode,
};

function OntologyExplorerInner() {
  const objectTypes = useOntologyStore((s) => s.objectTypes);
  const searchResults = useOntologyStore((s) => s.searchResults);
  const nodes = useOntologyStore((s) => s.nodes);
  const edges = useOntologyStore((s) => s.edges);
  const error = useOntologyStore((s) => s.error);
  const loading = useOntologyStore((s) => s.loading);
  const layoutVersion = useOntologyStore((s) => s.layoutVersion);
  const setActiveView = useUiStore((s) => s.setActiveView);
  const { fitView } = useReactFlow<OntologyFlowNode>();

  const onNodesChange = useOntologyStore((s) => s.onNodesChange);
  const onEdgesChange = useOntologyStore((s) => s.onEdgesChange);
  const search = useOntologyStore((s) => s.search);
  const focusObject = useOntologyStore((s) => s.focusObject);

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

  const [selectedType, setSelectedType] = useState("");
  const [query, setQuery] = useState("");
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeType = selectedType || objectTypes[0]?.name || "";

  useEffect(() => {
    return () => {
      if (searchTimerRef.current !== null) {
        clearTimeout(searchTimerRef.current);
      }
    };
  }, []);

  return (
    <div className={styles.root}>
      {error && (
        <div className={styles.error} role="alert">
          <span>Ошибка: {error}</span>
          <button
            type="button"
            className={styles.errorClose}
            aria-label="Скрыть ошибку"
            onClick={() => useOntologyStore.setState({ error: null })}
          >
            ×
          </button>
        </div>
      )}

      <div className={styles.main}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarControls}>
            <select
              className={styles.select}
              aria-label="Тип объекта"
              value={activeType}
              onChange={(e) => {
                const nextType = e.target.value;
                setSelectedType(nextType);
                void search(nextType, query);
              }}
            >
              {objectTypes.length === 0 ? (
                <option value="">Нет типов объектов</option>
              ) : (
                objectTypes.map((ot) => (
                  <option key={ot.name} value={ot.name}>
                    {ot.name}
                  </option>
                ))
              )}
            </select>

            <input
              type="text"
              className={styles.input}
              aria-label="Поиск объектов"
              placeholder="Поиск объектов..."
              value={query}
              onChange={(e) => {
                const nextQ = e.target.value;
                setQuery(nextQ);
                if (searchTimerRef.current !== null) {
                  clearTimeout(searchTimerRef.current);
                }
                if (activeType) {
                  searchTimerRef.current = setTimeout(() => {
                    searchTimerRef.current = null;
                    void search(activeType, nextQ);
                  }, 200);
                }
              }}
            />
          </div>

          <div className={styles.results}>
            {loading && objectTypes.length === 0 ? (
              <div className={styles.empty}>Загрузка онтологии…</div>
            ) : objectTypes.length === 0 ? (
              <div className={styles.empty}>
                <p className={styles.emptyText}>
                  Добавьте ноду «Object Type» на пайплайн и переключитесь сюда
                </p>
                <button
                  type="button"
                  className={styles.emptyAction}
                  onClick={() => setActiveView("pipeline")}
                >
                  Перейти в пайплайн
                </button>
              </div>
            ) : searchResults.length === 0 ? (
              <div className={styles.empty}>Объекты не найдены</div>
            ) : (
              searchResults.map((inst) => (
                <button
                  key={`${inst.typeName}:${inst.primaryKey}`}
                  type="button"
                  className={styles.resultItem}
                  onClick={() => void focusObject(inst)}
                >
                  <div className={styles.resultTitle}>{inst.title}</div>
                  <div className={styles.resultPk}>
                    {inst.typeName} · {inst.primaryKey}
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>

        <div className={styles.canvas}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={ontologyNodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={(_, node) => void focusObject(node.data.instance)}
            fitView
          >
            <Background gap={16} size={1} />
            <Controls />
          </ReactFlow>
        </div>

        <ObjectInspector />
      </div>

      <AuditLogPanel />
    </div>
  );
}

export function OntologyExplorer() {
  return (
    <ReactFlowProvider>
      <OntologyExplorerInner />
    </ReactFlowProvider>
  );
}

export default OntologyExplorer;
