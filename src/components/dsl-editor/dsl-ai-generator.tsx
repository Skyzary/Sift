import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Bug, KeyRound, Sparkles, Square } from "lucide-react";
import { getDataSetService, getPipelineService } from "@/services";
import type { ColumnSchema } from "@/services/dataset-service";
import type {
  DatasetContextInfo,
  DslGenerationMode,
} from "@/services/gemini-dsl-prompt";
import {
  debugDslWithGemini,
  formatGeminiError,
  GEMINI_MODELS,
  generateDslWithGemini,
  isAbortError,
  isServiceUnavailableError,
  isTimeoutError,
  type DebugTraceEntry,
  type GeminiModelId,
  type GenerationStage,
} from "@/services/gemini-dsl-service";
import { verifyCompiledPipeline } from "@/services/pipeline-verifier";
import { useAiStore, type KeyStorageMode } from "@/store/use-ai-store";
import { useCustomNodesStore } from "@/store/use-custom-nodes-store";
import { usePipelineStore } from "@/store/use-pipeline-store";
import { DslAiKeyCard } from "./dsl-ai-key-card";
import {
  DslAiStatus,
  type AiErrorToastState,
  type AiInvalidDraft,
  type AiSuccessInfo,
} from "./dsl-ai-status";
import styles from "./dsl-ai-generator.module.css";

interface DslAiGeneratorProps {
  getCurrentDsl: () => string;
  onApplyDsl: (dsl: string, mode: DslGenerationMode) => void;
  onRestoreDsl: (previousDsl: string) => void;
  autoDebugTrigger?: number;
}

const PROMPT_SUGGESTIONS = [
  {
    label: "Очистить и отфильтровать",
    text: "Очисти текстовые колонки (trim и регистр), приведи числовые и датовые поля к типам и отфильтруй только валидные записи",
  },
  {
    label: "Агрегация по группам",
    text: "Построй агрегацию по основной категории: количество строк, сумму и среднее по числовому полю",
  },
  {
    label: "Health Check",
    text: "Добавь health_check с проверками на not null, уникальность ключа и допустимые диапазоны, разведи ветки .valid и .quarantine",
  },
  {
    label: "Собрать онтологию",
    text: "На основе источников опиши object_type для сущностей с первичным ключом, заголовком, свойствами и связями",
  },
] as const;

const TIMEOUT_TOAST_DURATION_MS = 10_000;

const STAGE_LABELS: Record<GenerationStage, string> = {
  thinking: "Gemini анализирует задачу…",
  generating: "Генерирую Sift DSL…",
  validating: "Проверяю синтаксис компилятором…",
  verifying_runtime: "Проверяю SQL и выполнение в DuckDB…",
  repairing: "ИИ-самодебаггинг: исправляю синтаксис…",
  debugging: "ИИ-самодебаггинг: устраняю ошибки выполнения…",
};

async function collectDatasetContext(): Promise<{
  datasets: DatasetContextInfo[];
  availableFiles: Set<string>;
}> {
  const { nodes, inputSchemas, previewSchema, selectedNodeId } =
    usePipelineStore.getState();

  const sourceByFile = new Map<string, string>();
  const fileNames = new Set<string>();
  const availableFiles = new Set<string>();

  for (const node of nodes) {
    if (node.data.kind === "source" && node.data.fileName) {
      fileNames.add(node.data.fileName);
      sourceByFile.set(node.data.fileName, node.data.label);
    }
  }

  let dataSetService: ReturnType<typeof getDataSetService> | null = null;
  try {
    dataSetService = getDataSetService();
    const opfsFiles = await dataSetService.listFiles();
    for (const file of opfsFiles) {
      fileNames.add(file);
      availableFiles.add(file);
    }
  } catch {
    // OPFS may be unavailable in restricted contexts
  }

  const results: DatasetContextInfo[] = [];
  for (const fileName of Array.from(fileNames).sort((a, b) =>
    a.localeCompare(b),
  )) {
    let columns: ColumnSchema[] = [];
    if (dataSetService) {
      try {
        columns = await dataSetService.getSchema(fileName);
        if (columns.length > 0) {
          availableFiles.add(fileName);
        }
      } catch {
        // File might not yet be registered in DuckDB
      }
    }

    if (columns.length === 0) {
      const matchingNode = nodes.find(
        (n) => n.data.kind === "source" && n.data.fileName === fileName,
      );
      if (matchingNode) {
        if (matchingNode.id === selectedNodeId && previewSchema.length > 0) {
          columns = previewSchema;
        } else if (inputSchemas[matchingNode.id]?.length) {
          columns = inputSchemas[matchingNode.id];
        }
      }
    }

    results.push({
      fileName,
      sourceNodeName: sourceByFile.get(fileName),
      columns,
    });
  }

  return { datasets: results, availableFiles };
}

export function DslAiGenerator({
  getCurrentDsl,
  onApplyDsl,
  onRestoreDsl,
  autoDebugTrigger = 0,
}: DslAiGeneratorProps) {
  const apiKey = useAiStore((s) => s.apiKey);
  const storageMode = useAiStore((s) => s.storageMode);
  const model = useAiStore((s) => s.model);
  const setApiKey = useAiStore((s) => s.setApiKey);
  const clearApiKey = useAiStore((s) => s.clearApiKey);
  const setModel = useAiStore((s) => s.setModel);

  const nodeCount = usePipelineStore((s) => s.nodes.length);
  const sourceCount = usePipelineStore(
    (s) => s.nodes.filter((n) => n.data.kind === "source").length,
  );

  const [isKeyFormOpen, setIsKeyFormOpen] = useState(!apiKey);
  const [keyDraft, setKeyDraft] = useState(apiKey);
  const [storageDraft, setStorageDraft] = useState<KeyStorageMode>(storageMode);
  const [showKey, setShowKey] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<DslGenerationMode>(
    nodeCount > 0 ? "modify" : "replace",
  );
  const [selfDebugEnabled, setSelfDebugEnabled] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const [stageLabel, setStageLabel] = useState("");
  const [streamedText, setStreamedText] = useState("");
  const [debugTrace, setDebugTrace] = useState<DebugTraceEntry[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isKeyError, setIsKeyError] = useState(false);
  const [isRetryableError, setIsRetryableError] = useState(false);
  const [isTimeout, setIsTimeout] = useState(false);
  const [errorToast, setErrorToast] = useState<AiErrorToastState | null>(null);

  const [lastInteractionId, setLastInteractionId] = useState<string | null>(
    null,
  );
  const [previousDslSnapshot, setPreviousDslSnapshot] = useState<string | null>(
    null,
  );
  const [successInfo, setSuccessInfo] = useState<AiSuccessInfo | null>(null);
  const [invalidDraft, setInvalidDraft] = useState<AiInvalidDraft | null>(null);
  const [lastAction, setLastAction] = useState<"generate" | "debug">(
    "generate",
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const streamPreviewRef = useRef<HTMLPreElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledTriggerRef = useRef(0);

  useEffect(() => {
    if (streamPreviewRef.current) {
      streamPreviewRef.current.scrollTop =
        streamPreviewRef.current.scrollHeight;
    }
  }, [streamedText]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const dismissErrorToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setErrorToast(null);
  }, []);

  const showErrorToast = useCallback((toast: AiErrorToastState) => {
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
    }
    setErrorToast(toast);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setErrorToast(null);
    }, TIMEOUT_TOAST_DURATION_MS);
  }, []);

  const handleOpenKeyForm = () => {
    setKeyDraft(apiKey);
    setStorageDraft(storageMode);
    setShowKey(false);
    setIsKeyFormOpen((v) => !v);
  };

  const handleSaveKey = () => {
    const trimmed = keyDraft.trim();
    if (!trimmed) {
      return;
    }
    setApiKey(trimmed, storageDraft);
    setIsKeyFormOpen(false);
    setErrorMessage(null);
    setIsKeyError(false);
  };

  const handleClearKey = () => {
    clearApiKey();
    setKeyDraft("");
    setLastInteractionId(null);
    setIsKeyFormOpen(true);
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
  };

  const handleRunError = useCallback(
    (error: unknown) => {
      if (isTimeoutError(error)) {
        const formatted = formatGeminiError(error);
        setErrorMessage(formatted);
        setIsTimeout(true);
        setIsRetryableError(true);
        showErrorToast({
          title: "Таймаут Gemini API",
          message: formatted,
          isTimeout: true,
          isKeyError: false,
          retryable: true,
        });
      } else if (isAbortError(error)) {
        setErrorMessage("Генерация остановлена");
      } else {
        const formatted = formatGeminiError(error);
        const keyErr = formatted.includes("API-ключ");
        const unavailableErr = isServiceUnavailableError(error);
        setErrorMessage(formatted);
        setIsKeyError(keyErr);
        setIsRetryableError(!keyErr);
        showErrorToast({
          title: unavailableErr
            ? "Сервис Gemini недоступен (503)"
            : keyErr
              ? "Ошибка API-ключа Gemini"
              : "Ошибка Gemini API",
          message: formatted,
          isTimeout: false,
          isKeyError: keyErr,
          retryable: !keyErr,
        });
      }
    },
    [showErrorToast],
  );

  const handleGenerate = useCallback(async () => {
    if (!apiKey.trim()) {
      setIsKeyFormOpen(true);
      setErrorMessage("Сначала укажите ваш Gemini API-ключ");
      setIsKeyError(true);
      return;
    }
    if (!prompt.trim() || isGenerating) {
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLastAction("generate");
    setIsGenerating(true);
    setStageLabel(STAGE_LABELS.generating);
    setStreamedText("");
    setDebugTrace([]);
    setErrorMessage(null);
    setIsKeyError(false);
    setIsRetryableError(false);
    setIsTimeout(false);
    dismissErrorToast();
    setSuccessInfo(null);
    setInvalidDraft(null);

    const currentDsl = getCurrentDsl();
    const effectiveMode: DslGenerationMode =
      mode === "modify" && currentDsl.trim().length === 0 ? "replace" : mode;

    try {
      const { datasets, availableFiles } = await collectDatasetContext();
      const existingNodes = usePipelineStore.getState().nodes;
      const customTemplates = useCustomNodesStore.getState().templates;
      const pipelineService = getPipelineService();

      const result = await generateDslWithGemini({
        apiKey,
        model,
        prompt,
        mode: effectiveMode,
        currentDsl,
        datasets,
        existingNodes,
        customTemplates,
        previousInteractionId:
          effectiveMode === "modify" && lastInteractionId
            ? lastInteractionId
            : undefined,
        enableSelfDebug: selfDebugEnabled,
        verifyPipeline: selfDebugEnabled
          ? (nodes, edges) =>
              verifyCompiledPipeline(nodes, edges, {
                availableFiles,
                pipelineService,
              })
          : undefined,
        signal: controller.signal,
        onStageChange: (stage, detail) => {
          setStageLabel(detail ?? STAGE_LABELS[stage]);
        },
        onStreamText: (partial) => {
          setStreamedText(partial);
        },
        onDebugTrace: (entry) => {
          setDebugTrace((prev) => [...prev, entry]);
        },
      });

      setLastInteractionId(result.interactionId);

      if (!result.dsl.trim()) {
        setErrorMessage("Модель вернула пустой ответ. Уточните запрос.");
        return;
      }

      if (result.valid && result.runtimeIssues.length === 0) {
        setPreviousDslSnapshot(currentDsl);
        onApplyDsl(result.dsl, effectiveMode);
        setSuccessInfo({
          repairAttempts: result.repairAttempts,
          totalTokens: result.totalTokens,
          runtimeVerified: result.runtimeVerified,
        });
      } else {
        setInvalidDraft({
          dsl: result.dsl,
          mode: effectiveMode,
          diagnostics: result.diagnostics,
          runtimeIssues: result.runtimeIssues,
        });
      }
    } catch (error: unknown) {
      handleRunError(error);
    } finally {
      abortControllerRef.current = null;
      setIsGenerating(false);
      setStageLabel("");
    }
  }, [
    apiKey,
    dismissErrorToast,
    getCurrentDsl,
    handleRunError,
    isGenerating,
    lastInteractionId,
    mode,
    model,
    onApplyDsl,
    prompt,
    selfDebugEnabled,
  ]);

  const handleSelfDebug = useCallback(async () => {
    if (!apiKey.trim()) {
      setIsKeyFormOpen(true);
      setErrorMessage("Сначала укажите ваш Gemini API-ключ");
      setIsKeyError(true);
      return;
    }
    if (isGenerating) {
      return;
    }

    const currentDsl = getCurrentDsl();
    if (!currentDsl.trim()) {
      setErrorMessage("Редактор DSL пуст — нечего отлаживать");
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLastAction("debug");
    setIsGenerating(true);
    setStageLabel("Диагностика текущего DSL…");
    setStreamedText("");
    setDebugTrace([]);
    setErrorMessage(null);
    setIsKeyError(false);
    setIsRetryableError(false);
    setIsTimeout(false);
    dismissErrorToast();
    setSuccessInfo(null);
    setInvalidDraft(null);

    try {
      const { datasets, availableFiles } = await collectDatasetContext();
      const existingNodes = usePipelineStore.getState().nodes;
      const customTemplates = useCustomNodesStore.getState().templates;
      const pipelineService = getPipelineService();

      const result = await debugDslWithGemini({
        apiKey,
        model,
        currentDsl,
        datasets,
        existingNodes,
        customTemplates,
        verifyPipeline: (nodes, edges) =>
          verifyCompiledPipeline(nodes, edges, {
            availableFiles,
            pipelineService,
          }),
        signal: controller.signal,
        onStageChange: (stage, detail) => {
          setStageLabel(detail ?? STAGE_LABELS[stage]);
        },
        onStreamText: (partial) => {
          setStreamedText(partial);
        },
        onDebugTrace: (entry) => {
          setDebugTrace((prev) => [...prev, entry]);
        },
      });

      if (result.interactionId) {
        setLastInteractionId(result.interactionId);
      }

      if (result.alreadyClean) {
        setSuccessInfo({
          repairAttempts: 0,
          totalTokens: 0,
          runtimeVerified: result.runtimeVerified,
          alreadyClean: true,
        });
        return;
      }

      if (result.valid && result.runtimeIssues.length === 0) {
        setPreviousDslSnapshot(currentDsl);
        onApplyDsl(result.dsl, "replace");
        setSuccessInfo({
          repairAttempts: result.repairAttempts,
          totalTokens: result.totalTokens,
          runtimeVerified: result.runtimeVerified,
        });
      } else {
        setInvalidDraft({
          dsl: result.dsl,
          mode: "replace",
          diagnostics: result.diagnostics,
          runtimeIssues: result.runtimeIssues,
        });
      }
    } catch (error: unknown) {
      handleRunError(error);
    } finally {
      abortControllerRef.current = null;
      setIsGenerating(false);
      setStageLabel("");
    }
  }, [
    apiKey,
    dismissErrorToast,
    getCurrentDsl,
    handleRunError,
    isGenerating,
    model,
    onApplyDsl,
  ]);

  useEffect(() => {
    if (
      autoDebugTrigger > 0 &&
      autoDebugTrigger !== lastHandledTriggerRef.current
    ) {
      lastHandledTriggerRef.current = autoDebugTrigger;
      void handleSelfDebug();
    }
  }, [autoDebugTrigger, handleSelfDebug]);

  const handleRetryLast = () => {
    if (lastAction === "debug") {
      void handleSelfDebug();
    } else {
      void handleGenerate();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void handleGenerate();
    }
  };

  const handleRevert = () => {
    if (previousDslSnapshot === null) return;
    onRestoreDsl(previousDslSnapshot);
    setPreviousDslSnapshot(null);
    setSuccessInfo(null);
  };

  const handleApplyInvalidAnyway = () => {
    if (!invalidDraft) return;
    setPreviousDslSnapshot(getCurrentDsl());
    onApplyDsl(invalidDraft.dsl, invalidDraft.mode);
    setInvalidDraft(null);
  };

  return (
    <div className={styles.container} aria-label="AI-генератор Sift DSL">
      <div className={styles.topRow}>
        <span className={styles.titleBadge}>
          <Sparkles size={13} />
          Gemini DSL
        </span>

        <div className={styles.topControls}>
          <select
            className={styles.modelSelect}
            value={model}
            disabled={isGenerating}
            onChange={(e) => setModel(e.target.value as GeminiModelId)}
            aria-label="Модель Gemini"
            title="Модель Gemini API"
          >
            {GEMINI_MODELS.map((opt) => (
              <option key={opt.id} value={opt.id} title={opt.description}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`${styles.keyButton} ${
              isKeyFormOpen ? styles.keyButtonActive : ""
            }`}
            onClick={handleOpenKeyForm}
            title={
              apiKey
                ? "Настроить или удалить Gemini API-ключ"
                : "Добавить ваш Gemini API-ключ"
            }
          >
            <span
              className={`${styles.keyDot} ${
                !apiKey ? styles.keyDotMissing : ""
              }`}
              aria-hidden="true"
            />
            <KeyRound size={11} />
            Ключ
          </button>
        </div>
      </div>

      {isKeyFormOpen && (
        <DslAiKeyCard
          hasSavedKey={Boolean(apiKey)}
          keyDraft={keyDraft}
          storageDraft={storageDraft}
          showKey={showKey}
          onKeyDraftChange={setKeyDraft}
          onStorageDraftChange={setStorageDraft}
          onToggleShowKey={() => setShowKey((v) => !v)}
          onSave={handleSaveKey}
          onClear={handleClearKey}
          onCancel={() => setIsKeyFormOpen(false)}
        />
      )}

      <div className={styles.modeRow}>
        <div
          className={styles.modeTabs}
          role="radiogroup"
          aria-label="Режим генерации DSL"
        >
          <button
            type="button"
            role="radio"
            aria-checked={mode === "modify"}
            className={`${styles.modeTab} ${
              mode === "modify" ? styles.modeTabActive : ""
            }`}
            onClick={() => setMode("modify")}
            disabled={isGenerating}
            title="Обновить или дополнить текущий пайплайн"
          >
            Изменить
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "replace"}
            className={`${styles.modeTab} ${
              mode === "replace" ? styles.modeTabActive : ""
            }`}
            onClick={() => {
              setMode("replace");
              setLastInteractionId(null);
            }}
            disabled={isGenerating}
            title="Сгенерировать новый пайплайн с нуля"
          >
            С нуля
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "append"}
            className={`${styles.modeTab} ${
              mode === "append" ? styles.modeTabActive : ""
            }`}
            onClick={() => setMode("append")}
            disabled={isGenerating}
            title="Добавить новые ноды в конец текущего DSL"
          >
            Дописать
          </button>
        </div>

        <div className={styles.modeMeta}>
          <label
            className={styles.selfDebugToggle}
            title="Автоматически проверять SQL и выполнение в DuckDB и исправлять ошибки через Gemini"
          >
            <input
              type="checkbox"
              checked={selfDebugEnabled}
              disabled={isGenerating}
              onChange={(e) => setSelfDebugEnabled(e.target.checked)}
            />
            Самодебаг
          </label>
          <span className={styles.contextBadge}>
            {sourceCount > 0 ? `${sourceCount} ист.` : "авто"}
          </span>
        </div>
      </div>

      <textarea
        className={styles.promptTextarea}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={isGenerating}
        placeholder="Опишите пайплайн: например, «отфильтруй оплаченные заказы, посчитай сумму и количество по клиентам, проверь email через health_check»"
        aria-label="Промпт для генерации Sift DSL"
      />

      {!prompt.trim() && !isGenerating && (
        <div className={styles.chipsRow}>
          {PROMPT_SUGGESTIONS.map((item) => (
            <button
              key={item.label}
              type="button"
              className={styles.chip}
              onClick={() => setPrompt(item.text)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className={styles.actionRow}>
        <span className={styles.shortcutHint}>⌘/Ctrl + Enter</span>
        <div className={styles.actionButtons}>
          {lastInteractionId && !isGenerating && (
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setLastInteractionId(null)}
              title="Сбросить контекст диалога с Gemini"
            >
              Новый диалог
            </button>
          )}
          {isGenerating ? (
            <button
              type="button"
              className={styles.dangerButton}
              onClick={handleStop}
            >
              <Square size={11} />
              Остановить
            </button>
          ) : (
            <>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={!apiKey.trim()}
                onClick={() => void handleSelfDebug()}
                title="Проверить текущий DSL (синтаксис, SQL и DuckDB) и автоматически исправить ошибки с помощью Gemini"
              >
                <Bug size={12} />
                Отладить
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={!prompt.trim() || !apiKey.trim()}
                onClick={() => void handleGenerate()}
              >
                <Sparkles size={12} />
                Сгенерировать
              </button>
            </>
          )}
        </div>
      </div>

      <DslAiStatus
        isGenerating={isGenerating}
        stageLabel={stageLabel || STAGE_LABELS.generating}
        streamedText={streamedText}
        streamPreviewRef={streamPreviewRef}
        debugTrace={debugTrace}
        errorMessage={errorMessage}
        isTimeout={isTimeout}
        isKeyError={isKeyError}
        isRetryableError={isRetryableError}
        successInfo={successInfo}
        canRevert={previousDslSnapshot !== null}
        invalidDraft={invalidDraft}
        errorToast={errorToast}
        onOpenKeyForm={() => setIsKeyFormOpen(true)}
        onRetry={handleRetryLast}
        onRevert={handleRevert}
        onApplyInvalidAnyway={handleApplyInvalidAnyway}
        onDismissToast={dismissErrorToast}
      />
    </div>
  );
}

export default DslAiGenerator;
