import { useEffect, useState } from "react";
import {
  BookmarkPlus,
  ClipboardPaste,
  Copy,
  Group,
  Puzzle,
  Scissors,
  Search,
  Trash2,
  Ungroup,
} from "lucide-react";
import { NodeIcon } from "@/components/node-icon";
import type { NodeKind } from "@/engine/types";
import { getAllNodeDefinitions, type NodeCategory } from "@/store/node-meta";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";
import styles from "./context-menu.module.css";

export interface ContextMenuProps {
  x: number;
  y: number;
  sourceNodeId?: string;
  canPaste?: boolean;
  canGroup?: boolean;
  canSaveAsCustom?: boolean;
  activeGroupId?: string | null;
  availableGroups?: Array<{ id: string; label: string }>;
  customTemplates?: CustomNodeTemplate[];
  onCopy?: () => void;
  onCut?: () => void;
  onPaste?: () => void;
  onGroup?: () => void;
  onSaveAsCustom?: () => void;
  onAddToGroup?: (groupId: string) => void;
  onUngroup?: (groupId: string) => void;
  onSelectCustomTemplate?: (template: CustomNodeTemplate) => void;
  onRemoveCustomTemplate?: (id: string) => void;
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
  canSaveAsCustom,
  activeGroupId,
  availableGroups,
  customTemplates,
  onCopy,
  onCut,
  onPaste,
  onGroup,
  onSaveAsCustom,
  onAddToGroup,
  onUngroup,
  onSelectCustomTemplate,
  onRemoveCustomTemplate,
  onSelect,
  onClose,
}: ContextMenuProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    setQuery("");
  }, [x, y, sourceNodeId]);

  const normalized = query.trim().toLowerCase();

  const matchingTemplates = (customTemplates ?? []).filter(
    (tpl) =>
      !normalized ||
      tpl.name.toLowerCase().includes(normalized) ||
      tpl.description.toLowerCase().includes(normalized),
  );

  const defs = getAllNodeDefinitions().filter(
    (def) =>
      def.kind !== "source" &&
      def.kind !== "customNode" &&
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
            {canSaveAsCustom && onSaveAsCustom && (
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  onSaveAsCustom();
                  onClose();
                }}
              >
                <span className={styles.itemIcon}>
                  <BookmarkPlus size={14} />
                </span>
                <span className={styles.itemBody}>
                  <span className={styles.itemLabel}>
                    Сохранить как кастомную ноду
                  </span>
                  <span className={styles.itemDesc}>
                    Переиспользуемый шаблон в библиотеке
                  </span>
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

        {matchingTemplates.length > 0 && onSelectCustomTemplate && (
          <div className={styles.group}>
            <div className={styles.groupHeader}>Кастомные</div>
            {matchingTemplates.map((tpl) => (
              <div key={tpl.id} className={styles.templateRow}>
                <button
                  type="button"
                  className={styles.item}
                  onClick={() => {
                    onSelectCustomTemplate(tpl);
                    onClose();
                  }}
                >
                  <span className={styles.itemIcon}>
                    <Puzzle size={14} />
                  </span>
                  <span className={styles.itemBody}>
                    <span className={styles.itemLabel}>{tpl.name}</span>
                    <span className={styles.itemDesc}>
                      {tpl.description ||
                        `Шагов: ${tpl.nodes.length}${tpl.params.length > 0 ? `, пар.: ${tpl.params.length}` : ""}`}
                    </span>
                  </span>
                </button>
                {onRemoveCustomTemplate && (
                  <button
                    type="button"
                    className={styles.templateDeleteBtn}
                    title="Удалить шаблон"
                    aria-label={`Удалить шаблон ${tpl.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveCustomTemplate(tpl.id);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {grouped.length === 0 && matchingTemplates.length === 0 ? (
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
