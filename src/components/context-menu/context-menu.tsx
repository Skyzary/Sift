import { useEffect, useState } from "react";
import {
  ClipboardPaste,
  Copy,
  Group,
  Scissors,
  Search,
  Ungroup,
} from "lucide-react";
import { NodeIcon } from "@/components/node-icon";
import type { NodeKind } from "@/engine/types";
import { getAllNodeDefinitions, type NodeCategory } from "@/store/node-meta";
import styles from "./context-menu.module.css";

export interface ContextMenuProps {
  x: number;
  y: number;
  sourceNodeId?: string;
  canPaste?: boolean;
  canGroup?: boolean;
  activeGroupId?: string | null;
  availableGroups?: Array<{ id: string; label: string }>;
  onCopy?: () => void;
  onCut?: () => void;
  onPaste?: () => void;
  onGroup?: () => void;
  onAddToGroup?: (groupId: string) => void;
  onUngroup?: (groupId: string) => void;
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
  canPaste,
  canGroup,
  activeGroupId,
  availableGroups,
  onCopy,
  onCut,
  onPaste,
  onGroup,
  onAddToGroup,
  onUngroup,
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
      <div className={styles.header}>
        <div className={styles.title}>
          {sourceNodeId ? "Добавить после ноды" : "Добавить трансформацию"}
        </div>
        <div className={styles.searchWrap}>
          <Search size={13} className={styles.searchIcon} />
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
        </div>
      </div>

      <div className={styles.list}>
        {(sourceNodeId || canPaste || canGroup || activeGroupId) && (
          <div className={styles.group}>
            <div className={styles.groupHeader}>Действия</div>
            {sourceNodeId && onCopy && (
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  onCopy();
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <Copy size={14} />
                </span>
                <span className={styles.itemBody}>
                  <span className={styles.itemLabel}>Копировать</span>
                  <span className={styles.itemDesc}>⌘C / Ctrl+C</span>
                </span>
              </button>
            )}
            {sourceNodeId && onCut && (
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  onCut();
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <Scissors size={14} />
                </span>
                <span className={styles.itemBody}>
                  <span className={styles.itemLabel}>Вырезать</span>
                  <span className={styles.itemDesc}>⌘X / Ctrl+X</span>
                </span>
              </button>
            )}
            {canPaste && onPaste && (
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  onPaste();
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <ClipboardPaste size={14} />
                </span>
                <span className={styles.itemBody}>
                  <span className={styles.itemLabel}>Вставить</span>
                  <span className={styles.itemDesc}>⌘V / Ctrl+V</span>
                </span>
              </button>
            )}
            {canGroup && onGroup && (
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  onGroup();
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <Group size={14} />
                </span>
                <span className={styles.itemBody}>
                  <span className={styles.itemLabel}>Объединить в группу</span>
                  <span className={styles.itemDesc}>Визуальная рамка вокруг нод</span>
                </span>
              </button>
            )}
            {sourceNodeId &&
              onAddToGroup &&
              availableGroups &&
              availableGroups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={styles.item}
                  onClick={() => {
                    onAddToGroup(g.id);
                    onClose();
                  }}
                >
                  <span className={styles.itemIcon}>
                    <Group size={14} />
                  </span>
                  <span className={styles.itemBody}>
                    <span className={styles.itemLabel}>
                      Добавить в «{g.label}»
                    </span>
                    <span className={styles.itemDesc}>
                      Включить ноду в существующую группу
                    </span>
                  </span>
                </button>
              ))}
            {activeGroupId && onUngroup && (
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  onUngroup(activeGroupId);
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <Ungroup size={14} />
                </span>
                <span className={styles.itemBody}>
                  <span className={styles.itemLabel}>Разгруппировать</span>
                  <span className={styles.itemDesc}>Убрать рамку группы</span>
                </span>
              </button>
            )}
          </div>
        )}

        {grouped.length === 0 ? (
          <div className={styles.empty}>Ничего не найдено</div>
        ) : (
          grouped.map((group) => (
            <div key={group.category} className={styles.group}>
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
                  <span className={styles.itemIcon}>
                    <NodeIcon kind={def.kind} size={14} />
                  </span>
                  <span className={styles.itemBody}>
                    <span className={styles.itemLabel}>{def.title}</span>
                    <span className={styles.itemDesc}>{def.description}</span>
                  </span>
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default ContextMenu;
