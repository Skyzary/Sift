import {
  Copy,
  Download,
  Folder,
  Info,
  Pencil,
  Scissors,
  Trash2,
} from "lucide-react";
import type { OpfsFileEntry } from "@/storage/opfs";
import type { OpfsFolderState } from "@/utils/opfs-folders";
import type { OpfsContextMenuState } from "./opfs-dialogs";
import { FileTypeIcon, formatBytes, formatDate } from "./opfs-utils";
import styles from "./opfs-explorer.module.css";

interface OpfsItemsViewProps {
  viewMode: "grid" | "list";
  isLoading: boolean;
  currentFolder: string | null;
  sortedFolders: string[];
  visibleEntries: OpfsFileEntry[];
  totalEntriesCount: number;
  folderState: OpfsFolderState;
  fileCountByFolder: Map<string, number>;
  usedFileNames: Set<string>;
  selectedName: string | null;
  renamingFolder: string | null;
  renamingFile: string | null;
  renameDraft: string;
  clipboard: { kind: "file" | "folder"; name: string; mode: "copy" | "cut" } | null;
  dragOverTarget: string | null;
  onNavigateFolder: (folder: string) => void;
  onSelectFile: (name: string) => void;
  onContextMenu: (menu: OpfsContextMenuState) => void;
  onDragOverTargetChange: (target: string | null) => void;
  onMoveFile: (fileName: string, folder: string) => void;
  onStartRenameFolder: (folder: string) => void;
  onStartRenameFile: (fileName: string) => void;
  onRenameDraftChange: (draft: string) => void;
  onCommitRenameFolder: (oldName: string, draft: string) => void;
  onCommitRenameFile: (oldName: string, draft: string) => void;
  onCancelRename: () => void;
  onCopy: (kind: "file" | "folder", name: string) => void;
  onCut: (kind: "file" | "folder", name: string) => void;
  onOpenProperties: (kind: "file" | "folder", name: string) => void;
  onDownload: (name: string) => void;
  onDeleteFolder: (folder: string) => void;
  onDeleteFile: (name: string) => void;
}

export function OpfsItemsView({
  viewMode,
  isLoading,
  currentFolder,
  sortedFolders,
  visibleEntries,
  totalEntriesCount,
  folderState,
  fileCountByFolder,
  usedFileNames,
  selectedName,
  renamingFolder,
  renamingFile,
  renameDraft,
  clipboard,
  dragOverTarget,
  onNavigateFolder,
  onSelectFile,
  onContextMenu,
  onDragOverTargetChange,
  onMoveFile,
  onStartRenameFolder,
  onStartRenameFile,
  onRenameDraftChange,
  onCommitRenameFolder,
  onCommitRenameFile,
  onCancelRename,
  onCopy,
  onCut,
  onOpenProperties,
  onDownload,
  onDeleteFolder,
  onDeleteFile,
}: OpfsItemsViewProps) {
  if (isLoading) {
    return <div className={styles.empty}>Загрузка списка файлов OPFS...</div>;
  }

  if (totalEntriesCount === 0 && folderState.folders.length === 0) {
    return (
      <div className={styles.empty}>
        В OPFS пока нет файлов. Загрузите CSV, JSON, Parquet или XLSX.
      </div>
    );
  }

  if (viewMode === "grid") {
    return (
      <div className={styles.grid}>
        {currentFolder === null &&
          sortedFolders.map((folder) => {
            const count = fileCountByFolder.get(folder) ?? 0;
            const isRenaming = renamingFolder === folder;
            const isCut =
              clipboard?.kind === "folder" &&
              clipboard.name === folder &&
              clipboard.mode === "cut";
            return (
              <div
                key={`folder-${folder}`}
                className={`${styles.tile} ${styles.folderTile} ${
                  dragOverTarget === folder ? styles.rowDropTarget : ""
                } ${isCut ? styles.cutItem : ""}`}
                onClick={() => {
                  if (!isRenaming) onNavigateFolder(folder);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: { kind: "folder", name: folder },
                  });
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  onDragOverTargetChange(folder);
                }}
                onDragLeave={() => onDragOverTargetChange(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  onDragOverTargetChange(null);
                  const fileName = e.dataTransfer.getData("text/plain");
                  if (fileName) onMoveFile(fileName, folder);
                }}
              >
                <div
                  className={styles.tileActions}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className={styles.tileActionBtn}
                    title="Переименовать папку"
                    onClick={() => onStartRenameFolder(folder)}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.tileActionBtn} ${styles.tileActionDanger}`}
                    title="Удалить папку"
                    onClick={() => onDeleteFolder(folder)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <div className={styles.tileIcon}>
                  <Folder
                    size={34}
                    className={styles.iconFolder}
                    style={
                      folderState.folderColorMap?.[folder]
                        ? {
                            color: folderState.folderColorMap[folder],
                            fill: folderState.folderColorMap[folder],
                            fillOpacity: 0.22,
                          }
                        : undefined
                    }
                  />
                </div>
                {isRenaming ? (
                  <input
                    type="text"
                    className={styles.folderInput}
                    style={{ width: "100%", textAlign: "center" }}
                    value={renameDraft}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onRenameDraftChange(e.target.value)}
                    onBlur={() => onCommitRenameFolder(folder, renameDraft)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onCommitRenameFolder(folder, renameDraft);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        onCancelRename();
                      }
                    }}
                  />
                ) : (
                  <div className={styles.tileName} title={folder}>
                    {folder}
                  </div>
                )}
                <div className={styles.tileMeta}>{count} шт.</div>
              </div>
            );
          })}

        {visibleEntries.map((entry) => {
          const isUsed = usedFileNames.has(entry.name);
          const isSelected = selectedName === entry.name;
          const isRenaming = renamingFile === entry.name;
          const isCut =
            clipboard?.kind === "file" &&
            clipboard.name === entry.name &&
            clipboard.mode === "cut";
          return (
            <div
              key={entry.name}
              draggable={!isRenaming}
              onDragStart={(e) =>
                e.dataTransfer.setData("text/plain", entry.name)
              }
              className={`${styles.tile} ${isSelected ? styles.tileSelected : ""} ${isCut ? styles.cutItem : ""}`}
              onClick={() => {
                if (!isRenaming) onSelectFile(entry.name);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: "file", name: entry.name },
                });
              }}
            >
              <div
                className={styles.tileActions}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className={styles.tileActionBtn}
                  title="Переименовать"
                  onClick={() => onStartRenameFile(entry.name)}
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  className={styles.tileActionBtn}
                  title="Свойства"
                  onClick={() => onOpenProperties("file", entry.name)}
                >
                  <Info size={12} />
                </button>
                <button
                  type="button"
                  className={`${styles.tileActionBtn} ${styles.tileActionDanger}`}
                  title="Удалить"
                  onClick={() => onDeleteFile(entry.name)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
              <div className={styles.tileIcon}>
                <FileTypeIcon name={entry.name} size={32} />
              </div>
              {isRenaming ? (
                <input
                  type="text"
                  className={styles.folderInput}
                  style={{ width: "100%", textAlign: "center" }}
                  value={renameDraft}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onRenameDraftChange(e.target.value)}
                  onBlur={() => onCommitRenameFile(entry.name, renameDraft)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onCommitRenameFile(entry.name, renameDraft);
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      onCancelRename();
                    }
                  }}
                />
              ) : (
                <div className={styles.tileName} title={entry.name}>
                  {entry.name}
                </div>
              )}
              <div className={styles.tileMeta}>
                {formatBytes(entry.size)}
                {isUsed && <span className={styles.tileDot} title="В пайплайне" />}
              </div>
            </div>
          );
        })}

        {currentFolder !== null && visibleEntries.length === 0 && (
          <div className={styles.empty}>
            Папка пуста. Перетащите сюда файлы или загрузите новые.
          </div>
        )}
      </div>
    );
  }

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th className={styles.th}>Имя</th>
          <th className={styles.th}>Размер</th>
          <th className={styles.th}>Изменён</th>
          <th className={styles.th}>Статус</th>
          <th className={styles.th} style={{ textAlign: "right" }}>
            Действия
          </th>
        </tr>
      </thead>
      <tbody>
        {currentFolder === null &&
          sortedFolders.map((folder) => {
            const count = fileCountByFolder.get(folder) ?? 0;
            const isRenaming = renamingFolder === folder;
            return (
              <tr
                key={`folder-${folder}`}
                className={`${styles.row} ${dragOverTarget === folder ? styles.rowDropTarget : ""}`}
                onClick={() => {
                  if (!isRenaming) onNavigateFolder(folder);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    target: { kind: "folder", name: folder },
                  });
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  onDragOverTargetChange(folder);
                }}
                onDragLeave={() => onDragOverTargetChange(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  onDragOverTargetChange(null);
                  const fileName = e.dataTransfer.getData("text/plain");
                  if (fileName) onMoveFile(fileName, folder);
                }}
              >
                <td className={`${styles.td} ${styles.folderName}`}>
                  <span className={styles.inlineIcon}>
                    <Folder
                      size={15}
                      className={styles.iconFolder}
                      style={
                        folderState.folderColorMap?.[folder]
                          ? {
                              color: folderState.folderColorMap[folder],
                              fill: folderState.folderColorMap[folder],
                              fillOpacity: 0.22,
                            }
                          : undefined
                      }
                    />
                    {isRenaming ? (
                      <input
                        type="text"
                        className={styles.folderInput}
                        value={renameDraft}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => onRenameDraftChange(e.target.value)}
                        onBlur={() => onCommitRenameFolder(folder, renameDraft)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            onCommitRenameFolder(folder, renameDraft);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            onCancelRename();
                          }
                        }}
                      />
                    ) : (
                      folder
                    )}
                  </span>
                </td>
                <td className={`${styles.td} ${styles.mono}`}>{count} шт.</td>
                <td className={`${styles.td} ${styles.mono}`}>—</td>
                <td className={styles.td}>
                  <span className={styles.badgeUnused}>Папка</span>
                </td>
                <td className={styles.td} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.iconButton}
                      title="Переименовать"
                      onClick={() => onStartRenameFolder(folder)}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconButton}
                      title="Свойства"
                      onClick={() => onOpenProperties("folder", folder)}
                    >
                      <Info size={13} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconButton} ${styles.dangerButton}`}
                      title="Удалить папку"
                      onClick={() => onDeleteFolder(folder)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}

        {visibleEntries.map((entry) => {
          const isUsed = usedFileNames.has(entry.name);
          const isSelected = selectedName === entry.name;
          const isRenaming = renamingFile === entry.name;
          const isCut =
            clipboard?.kind === "file" &&
            clipboard.name === entry.name &&
            clipboard.mode === "cut";
          const assignedFolder = folderState.fileFolderMap[entry.name] ?? "";
          return (
            <tr
              key={entry.name}
              draggable={!isRenaming}
              onDragStart={(e) =>
                e.dataTransfer.setData("text/plain", entry.name)
              }
              className={`${styles.row} ${isSelected ? styles.rowSelected : ""} ${isCut ? styles.cutItem : ""}`}
              onClick={() => {
                if (!isRenaming) onSelectFile(entry.name);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  target: { kind: "file", name: entry.name },
                });
              }}
            >
              <td className={`${styles.td} ${styles.fileName}`}>
                <span className={styles.inlineIcon}>
                  <FileTypeIcon name={entry.name} size={15} />
                  {isRenaming ? (
                    <input
                      type="text"
                      className={styles.folderInput}
                      value={renameDraft}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onRenameDraftChange(e.target.value)}
                      onBlur={() => onCommitRenameFile(entry.name, renameDraft)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          onCommitRenameFile(entry.name, renameDraft);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          onCancelRename();
                        }
                      }}
                    />
                  ) : (
                    entry.name
                  )}
                </span>
              </td>
              <td className={`${styles.td} ${styles.mono}`}>
                {formatBytes(entry.size)}
              </td>
              <td className={`${styles.td} ${styles.mono}`}>
                {formatDate(entry.lastModified)}
              </td>
              <td className={styles.td}>
                {isUsed ? (
                  <span className={styles.badgeUsed}>В пайплайне</span>
                ) : (
                  <span className={styles.badgeUnused}>Не используется</span>
                )}
              </td>
              <td className={styles.td} onClick={(e) => e.stopPropagation()}>
                <div className={styles.rowActions}>
                  {folderState.folders.length > 0 && (
                    <select
                      className={styles.moveSelect}
                      value={assignedFolder}
                      aria-label="Переместить в папку"
                      onChange={(e) => onMoveFile(entry.name, e.target.value)}
                    >
                      <option value="">Корень</option>
                      {folderState.folders.map((folder) => (
                        <option key={folder} value={folder}>
                          {folder}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className={styles.iconButton}
                    title="Переименовать"
                    onClick={() => onStartRenameFile(entry.name)}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    title="Копировать"
                    onClick={() => onCopy("file", entry.name)}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    title="Вырезать"
                    onClick={() => onCut("file", entry.name)}
                  >
                    <Scissors size={13} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    title="Свойства"
                    onClick={() => onOpenProperties("file", entry.name)}
                  >
                    <Info size={13} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconButton}
                    title="Скачать"
                    onClick={() => onDownload(entry.name)}
                  >
                    <Download size={13} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconButton} ${styles.dangerButton}`}
                    title="Удалить"
                    onClick={() => onDeleteFile(entry.name)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </td>
            </tr>
          );
        })}

        {currentFolder !== null && visibleEntries.length === 0 && (
          <tr>
            <td colSpan={5} className={styles.empty}>
              Папка пуста. Перетащите сюда файлы или загрузите новые.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
