import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getOPFSStorage } from "@/services";
import type { OpfsFileEntry } from "@/storage/opfs";
import { usePipelineStore } from "@/store/use-pipeline-store";
import {
  OpfsContextMenu,
  OpfsPropertiesModal,
  type OpfsContextMenuState,
} from "./opfs-dialogs";
import { OpfsItemsView } from "./opfs-items-view";
import { OpfsPreviewPane } from "./opfs-preview-pane";
import { OpfsToolbar } from "./opfs-toolbar";
import type { FileSortBy } from "./opfs-utils";
import { useOpfsFileActions } from "./use-opfs-file-actions";
import { useOpfsFolders } from "./use-opfs-folders";
import { useOpfsPreview } from "./use-opfs-preview";
import styles from "./opfs-explorer.module.css";

export function OpfsExplorer() {
  const [entries, setEntries] = useState<OpfsFileEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState<FileSortBy>("name-asc");
  const [fileSearch, setFileSearch] = useState("");
  const [contextMenu, setContextMenu] = useState<OpfsContextMenuState | null>(
    null,
  );
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nodes = usePipelineStore((s) => s.nodes);
  const importSourceFile = usePipelineStore((s) => s.importSourceFile);

  const usedFileNames = useMemo(() => {
    const set = new Set<string>();
    for (const node of nodes) {
      if (node.data.kind === "source" && node.data.fileName) {
        set.add(node.data.fileName);
      }
    }
    return set;
  }, [nodes]);

  const totalSize = useMemo(
    () => entries.reduce((acc, e) => acc + e.size, 0),
    [entries],
  );

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      setEntries(await getOPFSStorage().listFileEntries());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const preview = useOpfsPreview(bodyRef);
  const folders = useOpfsFolders(entries, sortBy, fileSearch);
  const actions = useOpfsFileActions({
    entries,
    folderState: folders.folderState,
    currentFolder: folders.currentFolder,
    usedFileNames,
    importSourceFile,
    refresh,
    setError,
    updateFolderState: folders.updateFolderState,
    handleMoveFile: folders.handleMoveFile,
    clearSelectionIfMatch: preview.clearSelectionIfMatch,
    renameSelectedIfMatch: preview.renameSelectedIfMatch,
  });

  return (
    <div
      className={styles.container}
      onClick={() => {
        if (contextMenu) setContextMenu(null);
      }}
    >
      <OpfsToolbar
        canGoBack={folders.canGoBack}
        canGoForward={folders.canGoForward}
        currentFolder={folders.currentFolder}
        entryCount={entries.length}
        totalSize={totalSize}
        searchQuery={fileSearch}
        onSearchChange={setFileSearch}
        sortBy={sortBy}
        viewMode={viewMode}
        clipboard={actions.clipboard}
        isCreatingFolder={folders.isCreatingFolder}
        newFolderName={folders.newFolderName}
        isLoading={isLoading}
        dragOverRoot={dragOverTarget === "__root__"}
        fileInputRef={fileInputRef}
        onGoBack={folders.goBack}
        onGoForward={folders.goForward}
        onNavigateRoot={() => folders.navigateTo(null)}
        onDropToRoot={(fileName) => folders.handleMoveFile(fileName, "")}
        onDragOverRootChange={(over) =>
          setDragOverTarget(over ? "__root__" : null)
        }
        onSortChange={setSortBy}
        onViewModeChange={setViewMode}
        onPaste={() => void actions.handlePaste()}
        onStartCreateFolder={() => folders.setIsCreatingFolder(true)}
        onCancelCreateFolder={() => {
          folders.setIsCreatingFolder(false);
          folders.setNewFolderName("");
        }}
        onNewFolderNameChange={folders.setNewFolderName}
        onConfirmCreateFolder={folders.handleCreateFolder}
        onRefresh={() => void refresh()}
        onUpload={actions.handleUpload}
      />

      {error && <div className={styles.error}>Ошибка: {error}</div>}

      <div ref={bodyRef} className={styles.body}>
        {!preview.isFullscreen && (
          <div
            className={styles.listPane}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu({
                x: e.clientX,
                y: e.clientY,
                target: { kind: "empty" },
              });
            }}
          >
            <OpfsItemsView
              viewMode={viewMode}
              isLoading={isLoading}
              currentFolder={folders.currentFolder}
              sortedFolders={folders.sortedFolders}
              visibleEntries={folders.visibleEntries}
              totalEntriesCount={entries.length}
              folderState={folders.folderState}
              fileCountByFolder={folders.fileCountByFolder}
              usedFileNames={usedFileNames}
              selectedName={preview.selectedName}
              renamingFolder={actions.renamingFolder}
              renamingFile={actions.renamingFile}
              renameDraft={actions.renameDraft}
              clipboard={actions.clipboard}
              dragOverTarget={dragOverTarget}
              onNavigateFolder={folders.navigateTo}
              onSelectFile={(name) => void preview.selectFile(name)}
              onContextMenu={setContextMenu}
              onDragOverTargetChange={setDragOverTarget}
              onMoveFile={folders.handleMoveFile}
              onStartRenameFolder={(f) => {
                actions.setRenamingFolder(f);
                actions.setRenameDraft(f);
              }}
              onStartRenameFile={(f) => {
                actions.setRenamingFile(f);
                actions.setRenameDraft(f);
              }}
              onRenameDraftChange={actions.setRenameDraft}
              onCommitRenameFolder={(old, next) => {
                actions.clearRename();
                folders.handleRenameFolder(old, next);
              }}
              onCommitRenameFile={(old, next) =>
                void actions.handleRenameFile(old, next)
              }
              onCancelRename={actions.clearRename}
              onCopy={(kind, name) =>
                actions.setClipboard({ kind, name, mode: "copy" })
              }
              onCut={(kind, name) =>
                actions.setClipboard({ kind, name, mode: "cut" })
              }
              onOpenProperties={actions.handleOpenProperties}
              onDownload={(name) => void actions.handleDownload(name)}
              onDeleteFolder={folders.handleDeleteFolder}
              onDeleteFile={(name) => void actions.handleDelete(name)}
            />
          </div>
        )}

        {!preview.isFullscreen && (
          <div
            className={styles.resizer}
            onMouseDown={preview.handleResizeStart}
            role="separator"
            aria-orientation="vertical"
            aria-label="Изменить ширину панели предпросмотра"
            title="Потяните, чтобы изменить ширину панели"
          />
        )}

        <OpfsPreviewPane
          selectedName={preview.selectedName}
          previewText={preview.previewText}
          previewTable={preview.previewTable}
          isLoadingPreview={preview.isLoadingPreview}
          isFullscreen={preview.isFullscreen}
          previewWidth={preview.previewWidth}
          onToggleFullscreen={preview.toggleFullscreen}
        />
      </div>

      {contextMenu && (
        <OpfsContextMenu
          menu={contextMenu}
          canPaste={actions.clipboard !== null}
          folderColor={
            contextMenu.target.kind === "folder"
              ? (folders.folderState.folderColorMap?.[
                  contextMenu.target.name
                ] ?? "")
              : ""
          }
          onSetFolderColor={folders.handleSetFolderColor}
          onClose={() => setContextMenu(null)}
          onRename={(kind, name) => {
            if (kind === "folder") actions.setRenamingFolder(name);
            else actions.setRenamingFile(name);
            actions.setRenameDraft(name);
          }}
          onCopy={(kind, name) =>
            actions.setClipboard({ kind, name, mode: "copy" })
          }
          onCut={(kind, name) =>
            actions.setClipboard({ kind, name, mode: "cut" })
          }
          onPaste={() => void actions.handlePaste()}
          onDownload={(name) => void actions.handleDownload(name)}
          onProperties={actions.handleOpenProperties}
          onDelete={(kind, name) => {
            if (kind === "folder") folders.handleDeleteFolder(name);
            else void actions.handleDelete(name);
          }}
        />
      )}

      {actions.propertiesInfo && (
        <OpfsPropertiesModal
          info={actions.propertiesInfo}
          onClose={() => actions.setPropertiesInfo(null)}
        />
      )}
    </div>
  );
}
