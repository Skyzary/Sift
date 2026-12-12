import { useCallback, useMemo, useState } from "react";
import type { OpfsFileEntry } from "@/storage/opfs";
import {
  loadOpfsFolderState,
  saveOpfsFolderState,
  type OpfsFolderState,
} from "@/utils/opfs-folders";
import type { FileSortBy } from "./opfs-utils";

export function useOpfsFolders(
  entries: OpfsFileEntry[],
  sortBy: FileSortBy,
  fileSearch: string,
) {
  const [folderState, setFolderState] = useState<OpfsFolderState>(() =>
    loadOpfsFolderState(),
  );
  const [history, setHistory] = useState<Array<string | null>>([null]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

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

  const goBack = useCallback(() => {
    if (canGoBack) setHistoryIndex((p) => p - 1);
  }, [canGoBack]);

  const goForward = useCallback(() => {
    if (canGoForward) setHistoryIndex((p) => p + 1);
  }, [canGoForward]);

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
  }, [entries, folderState, currentFolder, sortBy, fileSearch]);

  return {
    folderState,
    currentFolder,
    canGoBack,
    canGoForward,
    isCreatingFolder,
    setIsCreatingFolder,
    newFolderName,
    setNewFolderName,
    navigateTo,
    goBack,
    goForward,
    updateFolderState,
    handleCreateFolder,
    handleDeleteFolder,
    handleRenameFolder,
    handleSetFolderColor,
    handleMoveFile,
    fileCountByFolder,
    sortedFolders,
    visibleEntries,
  };
}
