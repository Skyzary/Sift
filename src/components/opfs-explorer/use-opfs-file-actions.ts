import { useCallback, useState } from "react";
import { getDataSetService, getOPFSStorage } from "@/services";
import type { OpfsFileEntry } from "@/storage/opfs";
import { downloadBlob } from "@/utils/download";
import type { OpfsFolderState } from "@/utils/opfs-folders";
import type { OpfsPropertiesInfo } from "./opfs-dialogs";
import { formatBytes, formatDate, makeUniqueFileName } from "./opfs-utils";

export interface OpfsClipboardItem {
  kind: "file" | "folder";
  name: string;
  mode: "copy" | "cut";
}

interface UseOpfsFileActionsParams {
  entries: OpfsFileEntry[];
  folderState: OpfsFolderState;
  currentFolder: string | null;
  usedFileNames: Set<string>;
  importSourceFile: (file: File) => Promise<void>;
  refresh: () => Promise<void>;
  setError: (err: string | null) => void;
  updateFolderState: (updater: (prev: OpfsFolderState) => OpfsFolderState) => void;
  handleMoveFile: (fileName: string, targetFolder: string) => void;
  clearSelectionIfMatch: (name: string) => void;
  renameSelectedIfMatch: (oldName: string, nextName: string) => void;
}

export function useOpfsFileActions({
  entries,
  folderState,
  currentFolder,
  usedFileNames,
  importSourceFile,
  refresh,
  setError,
  updateFolderState,
  handleMoveFile,
  clearSelectionIfMatch,
  renameSelectedIfMatch,
}: UseOpfsFileActionsParams) {
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [clipboard, setClipboard] = useState<OpfsClipboardItem | null>(null);
  const [propertiesInfo, setPropertiesInfo] =
    useState<OpfsPropertiesInfo | null>(null);

  const clearRename = useCallback(() => {
    setRenamingFolder(null);
    setRenamingFile(null);
    setRenameDraft("");
  }, []);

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
        renameSelectedIfMatch(oldName, nextName);
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [entries, refresh, renameSelectedIfMatch, setError, updateFolderState],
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
            folderColorMap: prev.folderColorMap,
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
    setError,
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

  const handleDownload = useCallback(
    async (name: string) => {
      try {
        const file = await getOPFSStorage().readFile(name);
        if (file) downloadBlob(file, name);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [setError],
  );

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
        clearSelectionIfMatch(name);
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [clearSelectionIfMatch, refresh, setError, updateFolderState],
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
    [currentFolder, handleMoveFile, importSourceFile, refresh, setError],
  );

  return {
    renamingFolder,
    setRenamingFolder,
    renamingFile,
    setRenamingFile,
    renameDraft,
    setRenameDraft,
    clearRename,
    clipboard,
    setClipboard,
    propertiesInfo,
    setPropertiesInfo,
    handleRenameFile,
    handlePaste,
    handleOpenProperties,
    handleDownload,
    handleDelete,
    handleUpload,
  };
}
