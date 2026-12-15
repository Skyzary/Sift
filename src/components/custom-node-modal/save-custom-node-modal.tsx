import { useEffect, useState, type FormEvent } from "react";
import type { Edge, Node } from "@xyflow/react";
import { Plus, Puzzle, Trash2, X } from "lucide-react";
import { NodeIcon } from "@/components/node-icon";
import { extractParamNamesFromNodes } from "@/engine/nodes/custom-node";
import type { CustomNodeParam, PipelineNodeData } from "@/engine/types";
import {
  buildTemplateFromNodes,
  type CustomNodeTemplate,
} from "@/store/use-custom-nodes-store";
import styles from "./save-custom-node-modal.module.css";

interface SaveCustomNodeModalProps {
  selectedNodes: Node<PipelineNodeData>[];
  edges: Edge[];
  onSave: (template: CustomNodeTemplate) => Promise<void>;
  onClose: () => void;
}

export function SaveCustomNodeModal({
  selectedNodes,
  edges,
  onSave,
  onClose,
}: SaveCustomNodeModalProps) {
  const defaultName =
    selectedNodes.length === 1
      ? selectedNodes[0].data.label
      : `custom_${selectedNodes[0]?.data.kind ?? "node"}`;

  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState("");
  const [params, setParams] = useState<CustomNodeParam[]>(() => {
    const detected = extractParamNamesFromNodes(
      selectedNodes.map((n) => ({ id: n.id, data: n.data })),
    );
    return detected.map((paramName) => ({ name: paramName, defaultValue: "" }));
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleAddParam = () => {
    setParams((prev) => [...prev, { name: "", defaultValue: "" }]);
  };

  const handleUpdateParam = (
    idx: number,
    patch: Partial<CustomNodeParam>,
  ) => {
    setParams((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveParam = (idx: number) => {
    setParams((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const template = buildTemplateFromNodes(selectedNodes, edges, {
        name,
        description,
        params: params.filter((p) => p.name.trim().length > 0),
      });
      void onSave(template).then(() => onClose());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-custom-node-title"
      onClick={onClose}
    >
      <form
        className={styles.modal}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className={styles.header}>
          <div className={styles.titleGroup}>
            <Puzzle size={16} />
            <h2 id="save-custom-node-title" className={styles.title}>
              Сохранить как кастомную ноду
            </h2>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Закрыть"
          >
            <X size={15} />
          </button>
        </div>

        <div className={styles.body}>
          <label className={styles.field}>
            <span className={styles.label}>Название шаблона</span>
            <input
              type="text"
              className={`${styles.input} ${styles.inputMono}`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="active_filter"
              autoFocus
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Описание (опционально)</span>
            <input
              type="text"
              className={styles.input}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Например: Фильтрация оплаченных заказов"
            />
          </label>

          <div className={styles.field}>
            <span className={styles.label}>
              Включённые ноды ({selectedNodes.length})
            </span>
            <div className={styles.nodeChips}>
              {selectedNodes.map((n) => (
                <span key={n.id} className={styles.nodeChip}>
                  <NodeIcon kind={n.data.kind} size={12} />
                  {n.data.label}
                </span>
              ))}
            </div>
          </div>

          <div className={styles.field}>
            <div className={styles.sectionHeader}>
              <span className={styles.label}>Параметры шаблона</span>
              <button
                type="button"
                className={styles.smallButton}
                onClick={handleAddParam}
              >
                <Plus size={12} />
                Добавить параметр
              </button>
            </div>
            <p className={styles.hint}>
              Используйте $имя_параметра в значениях фильтров, формул или очистки
              — параметры будут подставляться в каждом экземпляре ноды.
            </p>
            {params.map((p, idx) => (
              <div key={idx} className={styles.paramRow}>
                <input
                  type="text"
                  className={`${styles.input} ${styles.inputMono}`}
                  value={p.name}
                  placeholder="min_amount"
                  onChange={(e) =>
                    handleUpdateParam(idx, { name: e.target.value })
                  }
                />
                <input
                  type="text"
                  className={`${styles.input} ${styles.inputMono}`}
                  value={p.defaultValue}
                  placeholder="По умолчанию (100)"
                  onChange={(e) =>
                    handleUpdateParam(idx, { defaultValue: e.target.value })
                  }
                />
                <button
                  type="button"
                  className={styles.removeParamButton}
                  onClick={() => handleRemoveParam(idx)}
                  aria-label="Удалить параметр"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>

          {error && <div className={styles.error}>{error}</div>}
        </div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onClose}
          >
            Отмена
          </button>
          <button type="submit" className={styles.primaryButton}>
            Сохранить шаблон
          </button>
        </div>
      </form>
    </div>
  );
}

export default SaveCustomNodeModal;
