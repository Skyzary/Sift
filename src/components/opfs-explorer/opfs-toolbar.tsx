import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Folder,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Plus,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { ExpandableSearch } from "@/components/expandable-search/expandable-search";
import { formatBytes, type FileSortBy } from "./opfs-utils";
import styles from "./opfs-explorer.module.css";

interface OpfsToolbarProps {
  canGoBack: boolean;
  canGoForward: boolean;
  currentFolder: string | null;
  entryCount: number;
  totalSize: number;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  sortBy: FileSortBy;
  viewMode: "grid" | "list";
  clipboard: { kind: "file" | "folder"; name: string; mode: "copy" | "cut" } | null;
  isCreatingFolder: boolean;
  newFolderName: string;
  isLoading: boolean;
  dragOverRoot: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onGoBack: () => void;
  onGoForward: () => void;
  onNavigateRoot: () => void;
  onDropToRoot: (fileName: string) => void;
  onDragOverRootChange: (over: boolean) => void;
  onSortChange: (sort: FileSortBy) => void;
  onViewModeChange: (mode: "grid" | "list") => void;
  onPaste: () => void;
  onStartCreateFolder: () => void;
  onCancelCreateFolder: () => void;
  onNewFolderNameChange: (name: string) => void;
  onConfirmCreateFolder: () => void;
  onRefresh: () => void;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function OpfsToolbar({
  canGoBack,
  canGoForward,
  currentFolder,
  entryCount,
  totalSize,
  searchQuery,
  onSearchChange,
  sortBy,
  viewMode,
  clipboard,
  isCreatingFolder,
  newFolderName,
  isLoading,
  dragOverRoot,
  fileInputRef,
  onGoBack,
  onGoForward,
  onNavigateRoot,
  onDropToRoot,
  onDragOverRootChange,
  onSortChange,
  onViewModeChange,
  onPaste,
  onStartCreateFolder,
  onCancelCreateFolder,
  onNewFolderNameChange,
  onConfirmCreateFolder,
  onRefresh,
  onUpload,
}: OpfsToolbarProps) {
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isCreateMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        createMenuRef.current &&
        !createMenuRef.current.contains(e.target as Node)
      ) {
        setIsCreateMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [isCreateMenuOpen]);

  return (
    <div className={styles.toolbar}>
      <div className={styles.toolbarLeft}>
        <div className={styles.navButtons}>
          <button
            type="button"
            className={styles.iconButton}
            disabled={!canGoBack}
            onClick={onGoBack}
            title="Назад"
            aria-label="Назад"
          >
            <ArrowLeft size={14} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            disabled={!canGoForward}
            onClick={onGoForward}
            title="Вперёд"
            aria-label="Вперёд"
          >
            <ArrowRight size={14} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            disabled={currentFolder === null}
            onClick={onNavigateRoot}
            title="Вверх (в корень)"
            aria-label="Вверх"
          >
            <ArrowUp size={14} />
          </button>
        </div>

        <div
          className={`${styles.pathBar} ${dragOverRoot ? styles.rowDropTarget : ""}`}
          onDragOver={(e) => {
            if (currentFolder !== null) {
              e.preventDefault();
              onDragOverRootChange(true);
            }
          }}
          onDragLeave={() => onDragOverRootChange(false)}
          onDrop={(e) => {
            e.preventDefault();
            onDragOverRootChange(false);
            const fileName = e.dataTransfer.getData("text/plain");
            if (fileName) onDropToRoot(fileName);
          }}
        >
          <button
            type="button"
            className={`${styles.pathSegment} ${
              currentFolder === null ? styles.pathSegmentActive : ""
            }`}
            onClick={onNavigateRoot}
          >
            <HardDrive size={13} />
            OPFS
          </button>
          {currentFolder && (
            <>
              <ChevronRight size={13} className={styles.pathChevron} />
              <span className={`${styles.pathSegment} ${styles.pathSegmentActive}`}>
                <Folder size={13} />
                {currentFolder}
              </span>
            </>
          )}
        </div>

        <span className={styles.stats}>
          {entryCount} ф. · {formatBytes(totalSize)}
        </span>
      </div>

      <div className={styles.toolbarRight}>
        <ExpandableSearch
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Поиск файлов и папок..."
          width={180}
        />

        <select
          className={styles.sortSelect}
          value={sortBy}
          aria-label="Сортировка файлов"
          onChange={(e) => onSortChange(e.target.value as FileSortBy)}
        >
          <option value="name-asc">Имя А–Я</option>
          <option value="name-desc">Имя Я–А</option>
          <option value="size-desc">Размер ↓</option>
          <option value="size-asc">Размер ↑</option>
          <option value="date-desc">Сначала новые</option>
          <option value="date-asc">Сначала старые</option>
        </select>

        <div className={styles.viewToggle} role="group" aria-label="Вид списка">
          <button
            type="button"
            className={`${styles.viewToggleBtn} ${
              viewMode === "grid" ? styles.viewToggleBtnActive : ""
            }`}
            onClick={() => onViewModeChange("grid")}
            title="Плитки"
            aria-label="Плитки"
          >
            <LayoutGrid size={14} />
          </button>
          <button
            type="button"
            className={`${styles.viewToggleBtn} ${
              viewMode === "list" ? styles.viewToggleBtnActive : ""
            }`}
            onClick={() => onViewModeChange("list")}
            title="Список"
            aria-label="Список"
          >
            <List size={14} />
          </button>
        </div>

        {clipboard && (
          <button
            type="button"
            className={styles.button}
            onClick={onPaste}
            title={`Вставить ${clipboard.name} (${clipboard.mode === "cut" ? "переместить" : "копия"})`}
          >
            <ClipboardPaste size={13} />
            Вставить
          </button>
        )}

        {isCreatingFolder ? (
          <div className={styles.newFolderForm}>
            <input
              type="text"
              className={styles.folderInput}
              value={newFolderName}
              onChange={(e) => onNewFolderNameChange(e.target.value)}
              placeholder="Имя папки..."
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onConfirmCreateFolder();
                } else if (e.key === "Escape") {
                  onCancelCreateFolder();
                }
              }}
            />
            <button
              type="button"
              className={`${styles.button} ${styles.primaryButton}`}
              onClick={onConfirmCreateFolder}
            >
              <Check size={13} />
              Создать
            </button>
            <button
              type="button"
              className={styles.button}
              onClick={onCancelCreateFolder}
            >
              <X size={13} />
            </button>
          </div>
        ) : (
          <div ref={createMenuRef} className={styles.createMenuWrap}>
            <button
              type="button"
              className={`${styles.button} ${styles.primaryButton}`}
              onClick={() => setIsCreateMenuOpen((v) => !v)}
              aria-expanded={isCreateMenuOpen}
              aria-haspopup="menu"
            >
              <Plus size={14} />
              Создать
              <ChevronDown size={13} />
            </button>
            {isCreateMenuOpen && (
              <div className={styles.createMenu} role="menu">
                <button
                  type="button"
                  className={styles.contextItem}
                  role="menuitem"
                  onClick={() => {
                    setIsCreateMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                >
                  <Upload size={13} />
                  Загрузить файл
                </button>
                <button
                  type="button"
                  className={styles.contextItem}
                  role="menuitem"
                  onClick={() => {
                    setIsCreateMenuOpen(false);
                    onStartCreateFolder();
                  }}
                >
                  <FolderPlus size={13} />
                  Создать папку
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          className={styles.iconButton}
          onClick={onRefresh}
          disabled={isLoading}
          title="Обновить"
          aria-label="Обновить"
        >
          <RefreshCw size={14} />
        </button>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".csv,.json,.parquet,.xlsx"
          className={styles.hiddenInput}
          onChange={onUpload}
        />
      </div>
    </div>
  );
}
