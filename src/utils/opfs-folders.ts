const STORAGE_KEY = "sift_opfs_folders_v1";

export interface OpfsFolderState {
  folders: string[];
  fileFolderMap: Record<string, string>;
  folderColorMap?: Record<string, string>;
}

export function loadOpfsFolderState(): OpfsFolderState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { folders: [], fileFolderMap: {}, folderColorMap: {} };
    const parsed = JSON.parse(raw) as Partial<OpfsFolderState>;
    return {
      folders: Array.isArray(parsed.folders)
        ? parsed.folders.filter((f): f is string => typeof f === "string")
        : [],
      fileFolderMap:
        parsed.fileFolderMap && typeof parsed.fileFolderMap === "object"
          ? parsed.fileFolderMap
          : {},
      folderColorMap:
        parsed.folderColorMap && typeof parsed.folderColorMap === "object"
          ? parsed.folderColorMap
          : {},
    };
  } catch {
    return { folders: [], fileFolderMap: {}, folderColorMap: {} };
  }
}

export function saveOpfsFolderState(state: OpfsFolderState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
