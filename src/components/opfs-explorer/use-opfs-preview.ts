import { useCallback, useState, type RefObject } from "react";
import { getDataSetService, getOPFSStorage } from "@/services";
import type { ColumnSchema } from "@/services/dataset-service";
import {
  formatBytes,
  isTabularFile,
  isTextFile,
  PREVIEW_MAX_BYTES,
  PREVIEW_ROW_LIMIT,
} from "./opfs-utils";

export function useOpfsPreview(bodyRef: RefObject<HTMLDivElement | null>) {
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewTable, setPreviewTable] = useState<{
    schema: ColumnSchema[];
    rows: Record<string, unknown>[];
  } | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(460);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const selectFile = useCallback(async (name: string) => {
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

  const clearSelectionIfMatch = useCallback(
    (name: string) => {
      if (selectedName === name) {
        setSelectedName(null);
        setPreviewText(null);
        setPreviewTable(null);
      }
    },
    [selectedName],
  );

  const renameSelectedIfMatch = useCallback(
    (oldName: string, nextName: string) => {
      if (selectedName === oldName) {
        setSelectedName(nextName);
      }
    },
    [selectedName],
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
    [bodyRef, previewWidth],
  );

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((v) => !v);
  }, []);

  return {
    selectedName,
    previewText,
    previewTable,
    isLoadingPreview,
    previewWidth,
    isFullscreen,
    selectFile,
    clearSelectionIfMatch,
    renameSelectedIfMatch,
    handleResizeStart,
    toggleFullscreen,
  };
}
