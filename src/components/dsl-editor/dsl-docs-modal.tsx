import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, Copy, Plus, Search, X } from "lucide-react";
import {
  DSL_DOC_CATEGORIES,
  DSL_DOC_ENTRIES,
  type DslDocCategory,
} from "./dsl-docs-data";
import styles from "./dsl-docs-modal.module.css";

interface DslDocsModalProps {
  onClose: () => void;
  onInsertSnippet: (snippet: string) => void;
}

export function DslDocsModal({ onClose, onInsertSnippet }: DslDocsModalProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | DslDocCategory>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DSL_DOC_ENTRIES.filter((entry) => {
      if (category !== "all" && entry.category !== category) {
        return false;
      }
      if (!q) {
        return true;
      }
      const haystack = [
        entry.title,
        entry.keyword,
        entry.description,
        ...(entry.notes ?? []),
        entry.example,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [category, query]);

  const handleCopy = (id: string, example: string) => {
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(example).then(() => {
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1400);
    });
  };

  const handleInsert = (example: string) => {
    onInsertSnippet(example);
    onClose();
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="dsl-docs-modal-title"
      onClick={onClose}
    >
      <div
        className={styles.modal}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.header}>
          <div className={styles.headerTitleGroup}>
            <BookOpen size={16} />
            <h2 id="dsl-docs-modal-title" className={styles.headerTitle}>
              Справка по синтаксису Sift DSL
            </h2>
            <span className={styles.headerBadge}>22 ноды</span>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Закрыть справку"
            title="Закрыть (Esc)"
          >
            <X size={15} />
          </button>
        </div>

        <div className={styles.controls}>
          <div className={styles.searchWrap}>
            <Search size={14} className={styles.searchIcon} />
            <input
              type="search"
              className={styles.searchInput}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по нодам, операторам (например: filter, to be, join, window)..."
              autoFocus
            />
          </div>

          <div className={styles.tabs} role="tablist" aria-label="Категории">
            {DSL_DOC_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={category === cat.id}
                className={`${styles.tab} ${
                  category === cat.id ? styles.tabActive : ""
                }`}
                onClick={() => setCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.body}>
          {filteredEntries.length === 0 ? (
            <div className={styles.emptyState}>
              Ничего не найдено по запросу «{query.trim()}»
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <section key={entry.id} className={styles.card}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleGroup}>
                    <h3 className={styles.cardTitle}>{entry.title}</h3>
                    <span className={styles.keywordChip}>{entry.keyword}</span>
                  </div>
                  <div className={styles.cardActions}>
                    <button
                      type="button"
                      className={styles.actionButton}
                      onClick={() => handleCopy(entry.id, entry.example)}
                    >
                      {copiedId === entry.id ? (
                        <>
                          <Check size={12} />
                          Скопировано
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          Копировать
                        </>
                      )}
                    </button>
                    {entry.insertable && (
                      <button
                        type="button"
                        className={`${styles.actionButton} ${styles.actionButtonPrimary}`}
                        onClick={() => handleInsert(entry.example)}
                      >
                        <Plus size={12} />
                        Вставить
                      </button>
                    )}
                  </div>
                </div>

                <p className={styles.description}>{entry.description}</p>

                {entry.notes && entry.notes.length > 0 && (
                  <ul className={styles.notes}>
                    {entry.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                )}

                <pre className={styles.codeBlock}>
                  <code>{entry.example}</code>
                </pre>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default DslDocsModal;
