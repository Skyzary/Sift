import { useEffect, useState } from "react";
import { NodeIcon } from "@/components/node-icon";
import type { NodeKind } from "@/engine/types";
import { getAllNodeDefinitions, type NodeCategory } from "@/store/node-meta";
import styles from "./context-menu.module.css";

export interface ContextMenuProps {
  x: number;
  y: number;
  sourceNodeId?: string;
  onSelect: (kind: Exclude<NodeKind, "source">) => void;
  onClose: () => void;
}

const CATEGORY_ORDER: NodeCategory[] = [
  "Базовые",
  "Объединение",
  "Продвинутые",
  "Онтология",
];

export function ContextMenu({
  x,
  y,
  sourceNodeId,
  onSelect,
  onClose,
}: ContextMenuProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    setQuery("");
  }, [x, y, sourceNodeId]);

  const normalized = query.trim().toLowerCase();

  const defs = getAllNodeDefinitions().filter(
    (def) =>
      def.kind !== "source" &&
      (!normalized ||
        def.title.toLowerCase().includes(normalized) ||
        def.description.toLowerCase().includes(normalized)),
  );

  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    items: defs.filter((d) => d.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <div
      data-context-menu="true"
      role="menu"
      className={styles.menu}
      style={{ left: x, top: y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className={styles.title}>
        {sourceNodeId ? "Добавить после ноды" : "Добавить трансформацию"}
      </div>
      <input
        type="text"
        className={styles.searchInput}
        placeholder="Поиск ноды..."
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "Enter" && defs.length > 0) {
            e.preventDefault();
            onSelect(defs[0].kind as Exclude<NodeKind, "source">);
            onClose();
          }
        }}
      />

      {grouped.length === 0 ? (
        <div className={styles.empty}>Ничего не найдено</div>
      ) : (
        grouped.map((group) => (
          <div key={group.category}>
            <div className={styles.groupHeader}>{group.category}</div>
            {group.items.map((def) => (
              <button
                key={def.kind}
                type="button"
                className={styles.item}
                onClick={() => {
                  onSelect(def.kind as Exclude<NodeKind, "source">);
                  onClose();
                }}
              >
                <span
                  className={styles.itemLabel}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <NodeIcon kind={def.kind} size={13} />
                  {def.title}
                </span>
                <span className={styles.itemDesc}>{def.description}</span>
              </button>
            ))}
          </div>
        ))
      )}
    </div>
  );
}

export default ContextMenu;
