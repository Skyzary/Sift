import {
  ClipboardPaste,
  Copy,
  Download,
  FileText,
  Folder,
  Info,
  Pencil,
  Scissors,
  Trash2,
  X,
} from "lucide-react";
import styles from "./opfs-explorer.module.css";

export interface OpfsContextMenuState {
  x: number;
  y: number;
  target:
    | { kind: "file"; name: string }
    | { kind: "folder"; name: string }
    | { kind: "empty" };
}

export interface OpfsPropertiesInfo {
  kind: "file" | "folder";
  name: string;
  folder: string;
  sizeBytes: number;
  sizeFormatted: string;
  lastModified?: string;
  itemCount?: number;
  inPipeline?: boolean;
}

export function OpfsContextMenu({
  menu,
  canPaste,
  onClose,
  onRename,
  onCopy,
  onCut,
  onPaste,
  onDownload,
  onProperties,
  onDelete,
}: {
  menu: OpfsContextMenuState;
  canPaste: boolean;
  onClose: () => void;
  onRename: (kind: "file" | "folder", name: string) => void;
  onCopy: (kind: "file" | "folder", name: string) => void;
  onCut: (kind: "file" | "folder", name: string) => void;
  onPaste: () => void;
  onDownload: (name: string) => void;
  onProperties: (kind: "file" | "folder", name: string) => void;
  onDelete: (kind: "file" | "folder", name: string) => void;
}) {
  const { target } = menu;
  return (
    <div
      className={styles.contextMenu}
      style={{ left: menu.x, top: menu.y }}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {target.kind !== "empty" && (
        <>
          <button
            type="button"
            className={styles.contextItem}
            onClick={() => {
              onRename(target.kind, target.name);
              onClose();
            }}
          >
            <Pencil size={13} />
            Переименовать
          </button>
          <button
            type="button"
            className={styles.contextItem}
            onClick={() => {
              onCopy(target.kind, target.name);
              onClose();
            }}
          >
            <Copy size={13} />
            Копировать
          </button>
          <button
            type="button"
            className={styles.contextItem}
            onClick={() => {
              onCut(target.kind, target.name);
              onClose();
            }}
          >
            <Scissors size={13} />
            Вырезать
          </button>
        </>
      )}

      {canPaste && (
        <button
          type="button"
          className={styles.contextItem}
          onClick={() => {
            onPaste();
            onClose();
          }}
        >
          <ClipboardPaste size={13} />
          Вставить сюда
        </button>
      )}

      {target.kind === "file" && (
        <button
          type="button"
          className={styles.contextItem}
          onClick={() => {
            onDownload(target.name);
            onClose();
          }}
        >
          <Download size={13} />
          Скачать
        </button>
      )}

      {target.kind !== "empty" && (
        <>
          <div className={styles.contextDivider} />
          <button
            type="button"
            className={styles.contextItem}
            onClick={() => {
              onProperties(target.kind, target.name);
              onClose();
            }}
          >
            <Info size={13} />
            Свойства
          </button>
          <button
            type="button"
            className={`${styles.contextItem} ${styles.contextItemDanger}`}
            onClick={() => {
              onDelete(target.kind, target.name);
              onClose();
            }}
          >
            <Trash2 size={13} />
            Удалить
          </button>
        </>
      )}
    </div>
  );
}

export function OpfsPropertiesModal({
  info,
  onClose,
}: {
  info: OpfsPropertiesInfo;
  onClose: () => void;
}) {
  return (
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Свойства"
      onClick={onClose}
    >
      <div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <div className={styles.modalTitleGroup}>
            <div
              className={`${styles.modalIconBadge} ${
                info.kind === "folder"
                  ? styles.modalIconFolder
                  : styles.modalIconFile
              }`}
            >
              {info.kind === "folder" ? (
                <Folder size={18} />
              ) : (
                <FileText size={18} />
              )}
            </div>
            <div className={styles.modalTitleText}>
              <div className={styles.modalTitle} title={info.name}>
                {info.name}
              </div>
              <div className={styles.modalSubtitle}>
                {info.kind === "folder" ? "Папка OPFS" : "Файл OPFS"}
              </div>
            </div>
          </div>
          <button
            type="button"
            className={styles.modalCloseBtn}
            onClick={onClose}
            aria-label="Закрыть"
          >
            <X size={15} />
          </button>
        </div>

        <dl className={styles.propGrid}>
          <div className={styles.propItem}>
            <dt>Расположение</dt>
            <dd>{info.folder}</dd>
          </div>

          <div className={styles.propItem}>
            <dt>Размер</dt>
            <dd className={styles.propMono}>
              {info.sizeFormatted} ({info.sizeBytes.toLocaleString()} Б)
            </dd>
          </div>

          {info.kind === "folder" ? (
            <div className={styles.propItem}>
              <dt>Файлов внутри</dt>
              <dd className={styles.propMono}>{info.itemCount ?? 0}</dd>
            </div>
          ) : (
            <>
              <div className={styles.propItem}>
                <dt>Изменён</dt>
                <dd className={styles.propMono}>{info.lastModified ?? "—"}</dd>
              </div>
              <div className={styles.propItem}>
                <dt>В пайплайне</dt>
                <dd>
                  {info.inPipeline ? (
                    <span className={styles.badgeUsed}>Используется</span>
                  ) : (
                    <span className={styles.badgeUnused}>Не используется</span>
                  )}
                </dd>
              </div>
            </>
          )}
        </dl>
      </div>
    </div>
  );
}
