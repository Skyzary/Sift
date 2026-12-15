import { ExternalLink, Eye, EyeOff, Trash2 } from "lucide-react";
import type { KeyStorageMode } from "@/store/use-ai-store";
import styles from "./dsl-ai-generator.module.css";

interface DslAiKeyCardProps {
  hasSavedKey: boolean;
  keyDraft: string;
  storageDraft: KeyStorageMode;
  showKey: boolean;
  onKeyDraftChange: (value: string) => void;
  onStorageDraftChange: (mode: KeyStorageMode) => void;
  onToggleShowKey: () => void;
  onSave: () => void;
  onClear: () => void;
  onCancel: () => void;
}

export function DslAiKeyCard({
  hasSavedKey,
  keyDraft,
  storageDraft,
  showKey,
  onKeyDraftChange,
  onStorageDraftChange,
  onToggleShowKey,
  onSave,
  onClear,
  onCancel,
}: DslAiKeyCardProps) {
  return (
    <div className={styles.keyCard}>
      <div className={styles.keyHeader}>
        <span className={styles.keyTitle}>Ваш Gemini API-ключ</span>
        <a
          className={styles.keyLink}
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noopener noreferrer"
        >
          Google AI Studio
          <ExternalLink size={10} />
        </a>
      </div>

      <div className={styles.keyInputRow}>
        <div className={styles.keyInputWrap}>
          <input
            type={showKey ? "text" : "password"}
            className={styles.keyInput}
            value={keyDraft}
            onChange={(e) => onKeyDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSave();
              }
            }}
            placeholder="AIza..."
            autoComplete="off"
            spellCheck={false}
            aria-label="Gemini API-ключ"
          />
          <button
            type="button"
            className={styles.eyeButton}
            onClick={onToggleShowKey}
            title={showKey ? "Скрыть ключ" : "Показать ключ"}
            aria-label={showKey ? "Скрыть ключ" : "Показать ключ"}
          >
            {showKey ? <EyeOff size={12} /> : <Eye size={12} />}
          </button>
        </div>
      </div>

      <div className={styles.storageRow}>
        <label className={styles.storageLabel}>
          <input
            type="checkbox"
            checked={storageDraft === "local"}
            onChange={(e) =>
              onStorageDraftChange(e.target.checked ? "local" : "session")
            }
          />
          Запомнить в браузере (иначе — только на сессию)
        </label>
      </div>

      <p className={styles.keyNote}>
        Ключ хранится локально в браузере и отправляется напрямую в Google
        Gemini API.
      </p>

      <div className={styles.keyActions}>
        {hasSavedKey && (
          <button
            type="button"
            className={styles.ghostDangerButton}
            onClick={onClear}
          >
            <Trash2 size={11} />
            Удалить
          </button>
        )}
        {hasSavedKey && (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onCancel}
          >
            Отмена
          </button>
        )}
        <button
          type="button"
          className={styles.primaryButton}
          disabled={!keyDraft.trim()}
          onClick={onSave}
        >
          Сохранить ключ
        </button>
      </div>
    </div>
  );
}
