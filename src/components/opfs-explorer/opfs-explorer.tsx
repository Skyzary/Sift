import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDataSetService, getOPFSStorage } from "@/services";
import type { ColumnSchema } from "@/services/dataset-service";
import type { OpfsFileEntry } from "@/storage/opfs";
import { usePipelineStore } from "@/store/use-pipeline-store";
import { downloadBlob } from "@/utils/download";
import {
  loadOpfsFolderState,
  saveOpfsFolderState,
  type OpfsFolderState,
} from "@/utils/opfs-folders";
import {
  OpfsContextMenu,
  OpfsPropertiesModal,
  type OpfsContextMenuState,
  type OpfsPropertiesInfo,
} from "./opfs-dialogs";
import { OpfsItemsView } from "./opfs-items-view";
import { OpfsPreviewPane } from "./opfs-preview-pane";
import { OpfsToolbar } from "./opfs-toolbar";
import {
  formatBytes,
  formatDate,
  isTabularFile,
  isTextFile,
  makeUniqueFileName,
  PREVIEW_MAX_BYTES,
  PREVIEW_ROW_LIMIT,
  type FileSortBy,
} from "./opfs-utils";
import styles from "./opfs-explorer.module.css";

export function OpfsExplorer() {
  const [entries, setEntries] = useState<OpfsFileEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewTable, setPreviewTable] = useState<{
    schema: ColumnSchema[];
    rows: Record<string, unknown>[];
  } | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(460);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [folderState, setFolderState] = useState<OpfsFolderState>(() =>
    loadOpfsFolderState(),
  );
  const [history, setHistory] = useState<Array<string | null>>([null]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [sortBy, setSortBy] = useState<FileSortBy>("name-asc");
  const [fileSearch, setFileSearch] = useState("");
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [clipboard, setClipboard] = useState<{
    kind: "file" | "folder";
    name: string;
    mode: "copy" | "cut";
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<OpfsContextMenuState | null>(
    null,
  );
  const [propertiesInfo, setPropertiesInfo] =
    useState<OpfsPropertiesInfo | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nodes = usePipelineStore((s) => s.nodes);
  const importSourceFile = usePipelineStore((s) => s.importSourceFile);

  const currentFolder = history[historyIndex] ?? null;
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  const navigateTo = useCallback(
    (target: string | null) => {
      if (target === currentFolder) return;
      setHistory((prev) => [...prev.slice(0, historyIndex + 1), target]);
      setHistoryIndex((prev) => prev + 1);
    },
    [currentFolder, historyIndex],
  );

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

  const updateFolderState = useCallback(
    (updater: (prev: OpfsFolderState) => OpfsFolderState) => {
      setFolderState((prev) => {
        const next = updater(prev);
        saveOpfsFolderState(next);
        return next;
      });
    },
    [],
  );

  const handleCreateFolder = useCallback(() => {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setIsCreatingFolder(false);
      return;
    }
    updateFolderState((prev) => {
      if (prev.folders.includes(trimmed)) return prev;
      return {
        ...prev,
        folders: [...prev.folders, trimmed].sort((a, b) => a.localeCompare(b)),
      };
    });
    setNewFolderName("");
    setIsCreatingFolder(false);
  }, [newFolderName, updateFolderState]);

  const handleDeleteFolder = useCallback(
    (folderName: string) => {
      updateFolderState((prev) => {
        const nextMap = { ...prev.fileFolderMap };
        for (const [file, folder] of Object.entries(nextMap)) {
          if (folder === folderName) delete nextMap[file];
        }
        const nextColors = { ...(prev.folderColorMap ?? {}) };
        delete nextColors[folderName];
        return {
          folders: prev.folders.filter((f) => f !== folderName),
          fileFolderMap: nextMap,
          folderColorMap: nextColors,
        };
      });
      if (currentFolder === folderName) navigateTo(null);
    },
    [currentFolder, navigateTo, updateFolderState],
  );

  const handleRenameFolder = useCallback(
    (oldName: string, nextNameRaw: string) => {
      const nextName = nextNameRaw.trim();
      setRenamingFolder(null);
      setRenameDraft("");
      if (
        !nextName ||
        nextName === oldName ||
        folderState.folders.includes(nextName)
      ) {
        return;
      }
      updateFolderState((prev) => {
        const nextMap = { ...prev.fileFolderMap };
        for (const [file, folder] of Object.entries(nextMap)) {
          if (folder === oldName) nextMap[file] = nextName;
        }
        const nextColors = { ...(prev.folderColorMap ?? {}) };
        if (nextColors[oldName]) {
          nextColors[nextName] = nextColors[oldName];
          delete nextColors[oldName];
        }
        return {
          folders: prev.folders.map((f) => (f === oldName ? nextName : f)),
          fileFolderMap: nextMap,
          folderColorMap: nextColors,
        };
      });
      setHistory((prev) =>
        prev.map((item) => (item === oldName ? nextName : item)),
      );
    },
    [folderState.folders, updateFolderState],
  );

  const handleSetFolderColor = useCallback(
    (folderName: string, color: string) => {
      updateFolderState((prev) => {
        const nextColors = { ...(prev.folderColorMap ?? {}) };
        if (!color) delete nextColors[folderName];
        else nextColors[folderName] = color;
        return { ...prev, folderColorMap: nextColors };
      });
    },
    [updateFolderState],
  );

  const handleMoveFile = useCallback(
    (fileName: string, targetFolder: string) => {
      updateFolderState((prev) => {
        const nextMap = { ...prev.fileFolderMap };
        if (!targetFolder) delete nextMap[fileName];
        else nextMap[fileName] = targetFolder;
        return { ...prev, fileFolderMap: nextMap };
      });
    },
    [updateFolderState],
  );

  const handleRenameFile = useCallback(
    async (oldName: string, nextNameRaw: string) => {
      const nextName = nextNameRaw.trim();
      setRenamingFile(null);
      setRenameDraft("");
      if (!nextName || nextName === oldName) return;
      if (nextName.includes("/") || nextName.includes("\\")) {
        setError("Имя файла не должно содержать / или \\");
        return;
      }
      if (entries.some((e) => e.name === nextName)) {
        setError(`Файл "${nextName}" уже существует`);
        return;
      }
      setError(null);
      try {
        const file = await getOPFSStorage().readFile(oldName);
        if (!file) return;
        const renamedFile = new File([await file.arrayBuffer()], nextName, {
          type: file.type,
        });
        const dataSet = getDataSetService();
        await dataSet.importFile(nextName, renamedFile);
        await dataSet.removeFile(oldName);
        updateFolderState((prev) => {
          const nextMap = { ...prev.fileFolderMap };
          if (oldName in nextMap) {
            nextMap[nextName] = nextMap[oldName];
            delete nextMap[oldName];
          }
          return { ...prev, fileFolderMap: nextMap };
        });
        if (selectedName === oldName) setSelectedName(nextName);
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [entries, refresh, selectedName, updateFolderState],
  );

  const handlePaste = useCallback(async () => {
    if (!clipboard) return;
    setError(null);
    try {
      const existingNames = new Set(entries.map((e) => e.name));
      const opfs = getOPFSStorage();
      const dataSet = getDataSetService();

      if (clipboard.kind === "file") {
        if (clipboard.mode === "cut") {
          handleMoveFile(clipboard.name, currentFolder ?? "");
          setClipboard(null);
          return;
        }
        const file = await opfs.readFile(clipboard.name);
        if (!file) return;
        const copyName = makeUniqueFileName(clipboard.name, existingNames);
        const copiedFile = new File([await file.arrayBuffer()], copyName, {
          type: file.type,
        });
        await dataSet.importFile(copyName, copiedFile);
        if (currentFolder) handleMoveFile(copyName, currentFolder);
        await refresh();
      } else {
        if (clipboard.mode === "cut") {
          setClipboard(null);
          return;
        }
        let copyFolder = `${clipboard.name}_copy`;
        let idx = 2;
        while (folderState.folders.includes(copyFolder)) {
          copyFolder = `${clipboard.name}_copy_${idx}`;
          idx += 1;
        }
        const folderFiles = entries.filter(
          (e) => folderState.fileFolderMap[e.name] === clipboard.name,
        );
        const createdCopies: string[] = [];
        for (const entry of folderFiles) {
          const file = await opfs.readFile(entry.name);
          if (!file) continue;
          const copyName = makeUniqueFileName(entry.name, existingNames);
          existingNames.add(copyName);
          await dataSet.importFile(
            copyName,
            new File([await file.arrayBuffer()], copyName, { type: file.type }),
          );
          createdCopies.push(copyName);
        }
        updateFolderState((prev) => {
          const nextMap = { ...prev.fileFolderMap };
          for (const copyName of createdCopies) nextMap[copyName] = copyFolder;
          return {
            folders: [...prev.folders, copyFolder].sort((a, b) =>
              a.localeCompare(b),
            ),
            fileFolderMap: nextMap,
          };
        });
        await refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [
    clipboard,
    currentFolder,
    entries,
    folderState.fileFolderMap,
    folderState.folders,
    handleMoveFile,
    refresh,
    updateFolderState,
  ]);

  const handleOpenProperties = useCallback(
    (kind: "file" | "folder", name: string) => {
      if (kind === "folder") {
        const folderFiles = entries.filter(
          (e) => folderState.fileFolderMap[e.name] === name,
        );
        const sizeBytes = folderFiles.reduce((acc, e) => acc + e.size, 0);
        setPropertiesInfo({
          kind: "folder",
          name,
          folder: "OPFS / Корень",
          sizeBytes,
          sizeFormatted: formatBytes(sizeBytes),
          itemCount: folderFiles.length,
        });
      } else {
        const entry = entries.find((e) => e.name === name);
        if (!entry) return;
        const folder = folderState.fileFolderMap[name];
        setPropertiesInfo({
          kind: "file",
          name,
          folder: folder ? `OPFS / ${folder}` : "OPFS / Корень",
          sizeBytes: entry.size,
          sizeFormatted: formatBytes(entry.size),
          lastModified: formatDate(entry.lastModified),
          inPipeline: usedFileNames.has(name),
        });
      }
    },
    [entries, folderState.fileFolderMap, usedFileNames],
  );

  const fileCountByFolder = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      const folder = folderState.fileFolderMap[entry.name];
      if (folder && folderState.folders.includes(folder)) {
        counts.set(folder, (counts.get(folder) ?? 0) + 1);
      }
    }
    return counts;
  }, [entries, folderState]);

  const sortedFolders = useMemo(() => {
    const needle = fileSearch.trim().toLowerCase();
    const list = folderState.folders.filter(
      (f) => !needle || f.toLowerCase().includes(needle),
    );
    return sortBy === "name-desc"
      ? list.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      : list.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [folderState.folders, sortBy, fileSearch]);

  const visibleEntries = useMemo(() => {
    const needle = fileSearch.trim().toLowerCase();
    const filtered = entries.filter((entry) => {
      const assigned = folderState.fileFolderMap[entry.name] ?? null;
      const effectiveFolder =
        assigned && folderState.folders.includes(assigned) ? assigned : null;
      if (effectiveFolder !== currentFolder) return false;
      return !needle || entry.name.toLowerCase().includes(needle);
    });
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name-asc":
          return a.name.localeCompare(b.name, undefined, { numeric: true });
        case "name-desc":
          return b.name.localeCompare(a.name, undefined, { numeric: true });
        case "size-desc":
          return b.size - a.size;
        case "size-asc":
          return a.size - b.size;
        case "date-desc":
          return b.lastModified - a.lastModified;
        case "date-asc":
          return a.lastModified - b.lastModified;
      }
    });
  }, [entries, folderState, currentFolder, sortBy]);

  const handleSelect = useCallback(async (name: string) => {
    setSelectedName(name);
    setPreviewText(null);
    setPreviewTable(null);
    setIsLoadingPreview(true);
    try {
      if (isTabularFile(name)) {
        try {
          const dataSet = getDataSetService();
          if (await dataSet.restoreFile(name)) {
            const [schema, rows] = await Promise.all([
              dataSet.getSchema(name),
              dataSet.getPreview(name, PREVIEW_ROW_LIMIT),
            ]);
            if (schema.length > 0) {
              setPreviewTable({ schema, rows });
              return;
            }
          }
        } catch {
          // Фоллбэк на текстовый предпросмотр
        }
      }
      const file = await getOPFSStorage().readFile(name);
      if (!file) {
        setPreviewText("Файл не найден в OPFS.");
        return;
      }
      if (!isTextFile(name)) {
        setPreviewText(
          `Бинарный файл (${formatBytes(file.size)}). Предпросмотр недоступен — можно скачать файл.`,
        );
        return;
      }
      const text = await file.slice(0, PREVIEW_MAX_BYTES).text();
      setPreviewText(
        file.size > PREVIEW_MAX_BYTES
          ? `${text}\n\n… (показаны первые ${formatBytes(PREVIEW_MAX_BYTES)} из ${formatBytes(file.size)})`
          : text,
      );
    } catch (err) {
      setPreviewText(
        `Ошибка чтения: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setIsLoadingPreview(false);
    }
  }, []);

  const handleDownload = useCallback(async (name: string) => {
    try {
      const file = await getOPFSStorage().readFile(name);
      if (file) downloadBlob(file, name);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const handleDelete = useCallback(
    async (name: string) => {
      setError(null);
      try {
        await getDataSetService().removeFile(name);
        updateFolderState((prev) => {
          if (!(name in prev.fileFolderMap)) return prev;
          const nextMap = { ...prev.fileFolderMap };
          delete nextMap[name];
          return { ...prev, fileFolderMap: nextMap };
        });
        if (selectedName === name) {
          setSelectedName(null);
          setPreviewText(null);
          setPreviewTable(null);
        }
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [refresh, selectedName, updateFolderState],
  );

  const handleUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = "";
      if (files.length === 0) return;
      setError(null);
      try {
        for (const file of files) {
          await importSourceFile(file);
          if (currentFolder) {
            const storedName = file.name.toLowerCase().endsWith(".xlsx")
              ? file.name.replace(/\.xlsx$/i, ".csv")
              : file.name;
            handleMoveFile(storedName, currentFolder);
          }
        }
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [currentFolder, handleMoveFile, importSourceFile, refresh],
  );

  const handleResizeStart = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = previewWidth;
      const maxWidth = bodyRef.current
        ? Math.max(320, bodyRef.current.clientWidth - 220)
        : 900;
      const onMouseMove = (moveEvent: MouseEvent) => {
        setPreviewWidth(
          Math.max(
            240,
            Math.min(maxWidth, startWidth + (startX - moveEvent.clientX)),
          ),
        );
      };
      const onMouseUp = () => {
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [previewWidth],
  );

  return (
    <div
      className={styles.container}
      onClick={() => {
        if (contextMenu) setContextMenu(null);
      }}
    >
      <OpfsToolbar
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        currentFolder={currentFolder}
        entryCount={entries.length}
        totalSize={totalSize}
        searchQuery={fileSearch}
        onSearchChange={setFileSearch}
        sortBy={sortBy}
        viewMode={viewMode}
        clipboard={clipboard}
        isCreatingFolder={isCreatingFolder}
        newFolderName={newFolderName}
        isLoading={isLoading}
        dragOverRoot={dragOverTarget === "__root__"}
        fileInputRef={fileInputRef}
        onGoBack={() => canGoBack && setHistoryIndex((p) => p - 1)}
        onGoForward={() => canGoForward && setHistoryIndex((p) => p + 1)}
        onNavigateRoot={() => navigateTo(null)}
        onDropToRoot={(fileName) => handleMoveFile(fileName, "")}
        onDragOverRootChange={(over) =>
          setDragOverTarget(over ? "__root__" : null)
        }
        onSortChange={setSortBy}
        onViewModeChange={setViewMode}
        onPaste={() => void handlePaste()}
        onStartCreateFolder={() => setIsCreatingFolder(true)}
        onCancelCreateFolder={() => {
          setIsCreatingFolder(false);
          setNewFolderName("");
        }}
        onNewFolderNameChange={setNewFolderName}
        onConfirmCreateFolder={handleCreateFolder}
        onRefresh={() => void refresh()}
        onUpload={handleUpload}
      />

      {error && <div className={styles.error}>Ошибка: {error}</div>}

      <div ref={bodyRef} className={styles.body}>
        {!isFullscreen && (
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
              currentFolder={currentFolder}
              sortedFolders={sortedFolders}
              visibleEntries={visibleEntries}
              totalEntriesCount={entries.length}
              folderState={folderState}
              fileCountByFolder={fileCountByFolder}
              usedFileNames={usedFileNames}
              selectedName={selectedName}
              renamingFolder={renamingFolder}
              renamingFile={renamingFile}
              renameDraft={renameDraft}
              clipboard={clipboard}
              dragOverTarget={dragOverTarget}
              onNavigateFolder={navigateTo}
              onSelectFile={(name) => void handleSelect(name)}
              onContextMenu={setContextMenu}
              onDragOverTargetChange={setDragOverTarget}
              onMoveFile={handleMoveFile}
              onStartRenameFolder={(f) => {
                setRenamingFolder(f);
                setRenameDraft(f);
              }}
              onStartRenameFile={(f) => {
                setRenamingFile(f);
                setRenameDraft(f);
              }}
              onRenameDraftChange={setRenameDraft}
              onCommitRenameFolder={handleRenameFolder}
              onCommitRenameFile={(old, next) =>
                void handleRenameFile(old, next)
              }
              onCancelRename={() => {
                setRenamingFolder(null);
                setRenamingFile(null);
                setRenameDraft("");
              }}
              onCopy={(kind, name) =>
                setClipboard({ kind, name, mode: "copy" })
              }
              onCut={(kind, name) => setClipboard({ kind, name, mode: "cut" })}
              onOpenProperties={handleOpenProperties}
              onDownload={(name) => void handleDownload(name)}
              onDeleteFolder={handleDeleteFolder}
              onDeleteFile={(name) => void handleDelete(name)}
            />
          </div>
        )}

        {!isFullscreen && (
          <div
            className={styles.resizer}
            onMouseDown={handleResizeStart}
            role="separator"
            aria-orientation="vertical"
            aria-label="Изменить ширину панели предпросмотра"
            title="Потяните, чтобы изменить ширину панели"
          />
        )}

        <OpfsPreviewPane
          selectedName={selectedName}
          previewText={previewText}
          previewTable={previewTable}
          isLoadingPreview={isLoadingPreview}
          isFullscreen={isFullscreen}
          previewWidth={previewWidth}
          onToggleFullscreen={() => setIsFullscreen((v) => !v)}
        />
      </div>

      {contextMenu && (
        <OpfsContextMenu
          menu={contextMenu}
          canPaste={clipboard !== null}
          folderColor={
            contextMenu.target.kind === "folder"
              ? (folderState.folderColorMap?.[contextMenu.target.name] ?? "")
              : ""
          }
          onSetFolderColor={handleSetFolderColor}
          onClose={() => setContextMenu(null)}
          onRename={(kind, name) => {
            if (kind === "folder") setRenamingFolder(name);
            else setRenamingFile(name);
            setRenameDraft(name);
          }}
          onCopy={(kind, name) => setClipboard({ kind, name, mode: "copy" })}
          onCut={(kind, name) => setClipboard({ kind, name, mode: "cut" })}
          onPaste={() => void handlePaste()}
          onDownload={(name) => void handleDownload(name)}
          onProperties={handleOpenProperties}
          onDelete={(kind, name) => {
            if (kind === "folder") handleDeleteFolder(name);
            else void handleDelete(name);
          }}
        />
      )}

      {propertiesInfo && (
        <OpfsPropertiesModal
          info={propertiesInfo}
          onClose={() => setPropertiesInfo(null)}
        />
      )}
    </div>
  );
}
