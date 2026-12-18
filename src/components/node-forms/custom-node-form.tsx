import { useState } from "react";
import { BookmarkCheck, BookmarkPlus, Layers2 } from "lucide-react";
import { NodeIcon } from "@/components/node-icon";
import type { CustomNodeData } from "@/engine/types";
import { getNodeDefinition } from "@/store/node-meta";
import { useCustomNodesStore } from "@/store/use-custom-nodes-store";
import { usePipelineStore } from "@/store/use-pipeline-store";
import type { NodeFormProps } from "./index";
import styles from "./custom-node-form.module.css";

export function CustomNodeForm({
  data,
  onChange,
}: NodeFormProps<CustomNodeData>) {
  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const unpackCustomNode = usePipelineStore((s) => s.unpackCustomNode);
  const saveTemplate = useCustomNodesStore((s) => s.saveTemplate);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleParamChange = (paramName: string, value: string) => {
    onChange({
      ...data,
      paramValues: {
        ...data.paramValues,
        [paramName]: value,
      },
    });
  };

  const handleSaveToLibrary = () => {
    const name = data.templateName.trim() || data.label.trim();
    if (!name || data.nodes.length === 0) return;
    void saveTemplate({
      id: `tpl-${Date.now()}`,
      name,
      description: data.description,
      params: data.params.map((p) => ({ ...p })),
      nodes: structuredClone(data.nodes),
      edges: structuredClone(data.edges),
      entryNodeId: data.entryNodeId,
      exitNodeId: data.exitNodeId,
      ...(data.exitOutputHandle
        ? { exitOutputHandle: data.exitOutputHandle }
        : {}),
      updatedAt: Date.now(),
    }).then(() => {
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1600);
    });
  };

  return (
    <div className={styles.container}>
      <div className={styles.metaCard}>
        <div className={styles.templateRow}>
          <span className={styles.templateName}>
            {data.templateName || "Без шаблона"}
          </span>
          <span className={styles.stepCount}>
            Шагов: {data.nodes.length}
          </span>
        </div>
        {data.description && (
          <p className={styles.description}>{data.description}</p>
        )}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionTitle}>Параметры</div>
        {data.params.length === 0 ? (
          <p className={styles.emptyHint}>
            У шаблона нет параметров. Используйте $param внутри правил нод, чтобы
            сделать их настраиваемыми.
          </p>
        ) : (
          data.params.map((param) => (
            <label key={param.name} className={styles.paramField}>
              <span className={styles.paramLabel}>
                <span className={styles.paramToken}>${param.name}</span>
                {param.defaultValue !== "" && (
                  <span className={styles.paramDefault}>
                    по умолч.: {param.defaultValue}
                  </span>
                )}
              </span>
              <input
                type="text"
                className={styles.paramInput}
                value={data.paramValues[param.name] ?? param.defaultValue}
                placeholder={param.defaultValue || "Значение..."}
                onChange={(e) => handleParamChange(param.name, e.target.value)}
              />
            </label>
          ))
        )}
      </div>

      <div className={styles.section}>
        <div className={styles.sectionTitle}>Внутренний пайплайн</div>
        <ul className={styles.stepsList}>
          {data.nodes.map((sub) => {
            const subDef = getNodeDefinition(sub.data.kind);
            return (
              <li key={sub.id} className={styles.stepItem}>
                <NodeIcon kind={sub.data.kind} size={13} />
                <span className={styles.stepLabel}>{sub.data.label}</span>
                <span className={styles.stepKind}>{subDef.title}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.actionButton}
          onClick={handleSaveToLibrary}
        >
          {savedNotice ? (
            <>
              <BookmarkCheck size={13} />
              Сохранено в библиотеку
            </>
          ) : (
            <>
              <BookmarkPlus size={13} />
              Сохранить шаблон в библиотеку
            </>
          )}
        </button>

        {selectedNodeId && data.nodes.length > 0 && (
          <button
            type="button"
            className={styles.actionButton}
            onClick={() => unpackCustomNode(selectedNodeId)}
          >
            <Layers2 size={13} />
            Распаковать в обычные ноды
          </button>
        )}
      </div>
    </div>
  );
}
