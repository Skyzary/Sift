import { useState } from "react";
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import AuditLogPanel from "@/components/audit-log-panel/audit-log-panel";
import ObjectInspector from "@/components/object-inspector/object-inspector";
import ObjectInstanceNode from "@/components/object-instance-node/object-instance-node";
import { useOntologyStore } from "@/store/use-ontology-store";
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

  const onNodesChange = useOntologyStore((s) => s.onNodesChange);
  const onEdgesChange = useOntologyStore((s) => s.onEdgesChange);
  const search = useOntologyStore((s) => s.search);
  const focusObject = useOntologyStore((s) => s.focusObject);

  const [selectedType, setSelectedType] = useState("");
  const [query, setQuery] = useState("");

  const activeType = selectedType || objectTypes[0]?.name || "";

  return (
    <div className={styles.root}>
      {error && <div className={styles.error}>Ошибка: {error}</div>}

      <div className={styles.main}>
        <aside className={styles.sidebar}>
          <div className={styles.sidebarControls}>
            <select
              className={styles.select}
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
              placeholder="Поиск объектов..."
              value={query}
              onChange={(e) => {
                const nextQ = e.target.value;
                setQuery(nextQ);
                if (activeType) {
                  void search(activeType, nextQ);
                }
              }}
            />
          </div>

          <div className={styles.results}>
            {objectTypes.length === 0 ? (
              <div className={styles.empty}>
                Добавьте ноду «Object Type» на пайплайн и переключитесь сюда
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
