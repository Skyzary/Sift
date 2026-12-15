import { GoogleGenAI } from "@google/genai";
import type { Edge } from "@xyflow/react";
import { compileDslToGraph, type DslDiagnostic } from "@/dsl";
import type { CustomNodeTemplate } from "@/store/use-custom-nodes-store";
import type { PipelineNode } from "@/store/use-pipeline-store";
import {
  buildDslRepairPrompt,
  buildDslUserPrompt,
  buildRuntimeDebugPrompt,
  buildStandaloneDebugPrompt,
  extractDslFromModelOutput,
  SIFT_DSL_SYSTEM_INSTRUCTION,
  type DatasetContextInfo,
  type DslGenerationMode,
} from "./gemini-dsl-prompt";
import {
  createAbortError,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_TIMEOUT_MS,
  formatGeminiError,
  GEMINI_MODELS,
  GeminiTimeoutError,
  isAbortError,
  isServiceUnavailableError,
  isTimeoutError,
  type GeminiModelId,
  type GeminiModelOption,
} from "./gemini-errors";
import type {
  PipelineRuntimeIssue,
  PipelineVerificationResult,
} from "./pipeline-verifier";

export {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_TIMEOUT_MS,
  formatGeminiError,
  GEMINI_MODELS,
  GeminiTimeoutError,
  isAbortError,
  isServiceUnavailableError,
  isTimeoutError,
  type GeminiModelId,
  type GeminiModelOption,
};

export type GenerationStage =
  | "generating"
  | "thinking"
  | "validating"
  | "verifying_runtime"
  | "repairing"
  | "debugging";

export interface DebugTraceEntry {
  attempt: number;
  kind: "syntax" | "runtime" | "verified";
  summary: string;
  details: string[];
}

export type PipelineVerifierFn = (
  nodes: PipelineNode[],
  edges: Edge[],
) => Promise<PipelineVerificationResult>;

export interface GenerateDslOptions {
  apiKey: string;
  model: GeminiModelId;
  prompt: string;
  mode: DslGenerationMode;
  currentDsl?: string;
  datasets?: DatasetContextInfo[];
  existingNodes?: PipelineNode[];
  customTemplates?: readonly CustomNodeTemplate[];
  previousInteractionId?: string;
  enableSelfDebug?: boolean;
  verifyPipeline?: PipelineVerifierFn;
  maxRepairAttempts?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onStageChange?: (stage: GenerationStage, detail?: string) => void;
  onStreamText?: (partialDsl: string) => void;
  onDebugTrace?: (entry: DebugTraceEntry) => void;
}

export interface DebugDslOptions {
  apiKey: string;
  model: GeminiModelId;
  currentDsl: string;
  datasets?: DatasetContextInfo[];
  existingNodes?: PipelineNode[];
  customTemplates?: readonly CustomNodeTemplate[];
  verifyPipeline?: PipelineVerifierFn;
  maxRepairAttempts?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onStageChange?: (stage: GenerationStage, detail?: string) => void;
  onStreamText?: (partialDsl: string) => void;
  onDebugTrace?: (entry: DebugTraceEntry) => void;
}

export interface GenerateDslResult {
  dsl: string;
  valid: boolean;
  diagnostics: DslDiagnostic[];
  runtimeIssues: PipelineRuntimeIssue[];
  runtimeVerified: boolean;
  alreadyClean?: boolean;
  debugTrace: DebugTraceEntry[];
  interactionId: string | null;
  repairAttempts: number;
  totalTokens: number | null;
}

/**
 * Minimal subset of @google/genai interactions API needed for streaming generation.
 * Allows clean dependency injection in tests.
 */
export interface InteractionsClientLike {
  interactions: {
    create(
      params: {
        model: string;
        input: string;
        system_instruction?: string;
        previous_interaction_id?: string;
        store?: boolean;
        stream: true;
      },
      options?: {
        signal?: AbortSignal;
        retries?: {
          strategy: "attempt-count-backoff";
          maxRetries: number;
          backoff?: { initialInterval?: number; maxInterval?: number };
        };
      },
    ): Promise<AsyncIterable<InteractionStreamEventLike>>;
  };
}

export interface InteractionStreamEventLike {
  event_type: string;
  interaction?: {
    id?: string;
    usage?: {
      total_tokens?: number;
    };
  };
  delta?: {
    type?: string;
    text?: string;
    content?: {
      text?: string;
    };
  };
  error?: {
    message?: string;
    code?: string;
  };
}

export type InteractionsClientFactory = (
  apiKey: string,
) => InteractionsClientLike;

const defaultClientFactory: InteractionsClientFactory = (apiKey: string) =>
  new GoogleGenAI({ apiKey }) as unknown as InteractionsClientLike;

async function runStreamingTurn(
  client: InteractionsClientLike,
  params: {
    model: GeminiModelId;
    input: string;
    previousInteractionId?: string;
    timeoutMs: number;
    signal?: AbortSignal;
    onThinking?: () => void;
    onText?: (accumulatedRaw: string) => void;
  },
): Promise<{
  text: string;
  interactionId: string | null;
  totalTokens: number | null;
}> {
  if (params.signal?.aborted) {
    throw createAbortError();
  }

  const turnController = new AbortController();
  let timedOut = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let rejectTimeout: ((err: Error) => void) | null = null;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    rejectTimeout = reject;
  });

  const handleExternalAbort = () => {
    turnController.abort();
  };

  if (params.signal) {
    params.signal.addEventListener("abort", handleExternalAbort, {
      once: true,
    });
  }

  const startTimer = () => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      timedOut = true;
      turnController.abort();
      rejectTimeout?.(new GeminiTimeoutError(params.timeoutMs));
    }, params.timeoutMs);
  };

  startTimer();

  const run = async () => {
    const stream = await client.interactions.create(
      {
        model: params.model,
        input: params.input,
        system_instruction: SIFT_DSL_SYSTEM_INSTRUCTION,
        ...(params.previousInteractionId
          ? { previous_interaction_id: params.previousInteractionId }
          : {}),
        store: true,
        stream: true,
      },
      {
        signal: turnController.signal,
        retries: {
          strategy: "attempt-count-backoff",
          maxRetries: 1,
          backoff: { initialInterval: 800, maxInterval: 2000 },
        },
      },
    );

    let rawText = "";
    let interactionId: string | null = null;
    let totalTokens: number | null = null;

    for await (const event of stream) {
      if (timedOut) {
        throw new GeminiTimeoutError(params.timeoutMs);
      }
      if (params.signal?.aborted) {
        throw createAbortError();
      }

      if (event.event_type === "interaction.created") {
        if (event.interaction?.id) {
          interactionId = event.interaction.id;
        }
      } else if (event.event_type === "step.delta" && event.delta) {
        if (event.delta.type === "thought_summary") {
          params.onThinking?.();
        } else if (
          event.delta.type === "text" &&
          typeof event.delta.text === "string"
        ) {
          rawText += event.delta.text;
          params.onText?.(rawText);
        }
      } else if (event.event_type === "interaction.completed") {
        if (event.interaction?.id) {
          interactionId = event.interaction.id;
        }
        if (typeof event.interaction?.usage?.total_tokens === "number") {
          totalTokens = event.interaction.usage.total_tokens;
        }
      } else if (event.event_type === "error") {
        throw new Error(
          event.error?.message || "Ошибка потоковой генерации Gemini API",
        );
      }
    }

    return { text: rawText, interactionId, totalTokens };
  };

  try {
    return await Promise.race([run(), timeoutPromise]);
  } catch (error: unknown) {
    if (timedOut) {
      throw new GeminiTimeoutError(params.timeoutMs);
    }
    if (params.signal?.aborted) {
      throw createAbortError();
    }
    throw error;
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    if (params.signal) {
      params.signal.removeEventListener("abort", handleExternalAbort);
    }
  }
}

function combineForValidation(
  generated: string,
  mode: DslGenerationMode,
  currentDsl?: string,
): string {
  if (mode !== "append") {
    return generated;
  }
  const base = currentDsl?.trim() ?? "";
  if (!base) {
    return generated;
  }
  return `${base}\n\n${generated}`;
}

async function runSelfDebugLoop(params: {
  client: InteractionsClientLike;
  model: GeminiModelId;
  initialDsl: string;
  mode: DslGenerationMode;
  currentDsl?: string;
  existingNodes?: PipelineNode[];
  customTemplates?: readonly CustomNodeTemplate[];
  initialInteractionId: string | null;
  initialTotalTokens: number | null;
  enableSelfDebug: boolean;
  verifyPipeline?: PipelineVerifierFn;
  maxRepairAttempts: number;
  timeoutMs: number;
  signal?: AbortSignal;
  onStageChange?: (stage: GenerationStage, detail?: string) => void;
  onStreamText?: (partialDsl: string) => void;
  onDebugTrace?: (entry: DebugTraceEntry) => void;
}): Promise<GenerateDslResult> {
  let dsl = params.initialDsl;
  let interactionId = params.initialInteractionId;
  let totalTokens = params.initialTotalTokens;
  let repairAttempts = 0;
  let runtimeIssues: PipelineRuntimeIssue[] = [];
  let runtimeVerified = false;
  const debugTrace: DebugTraceEntry[] = [];

  const pushTrace = (entry: DebugTraceEntry) => {
    debugTrace.push(entry);
    params.onDebugTrace?.(entry);
  };

  while (true) {
    if (params.signal?.aborted) {
      throw createAbortError();
    }

    params.onStageChange?.("validating");
    const fullCandidateDsl = combineForValidation(
      dsl,
      params.mode,
      params.currentDsl,
    );
    const compileResult = compileDslToGraph(
      fullCandidateDsl,
      params.existingNodes,
      params.customTemplates,
    );

    if (!compileResult.ok) {
      runtimeIssues = [];
      runtimeVerified = false;
      pushTrace({
        attempt: repairAttempts,
        kind: "syntax",
        summary: `Найдены ошибки синтаксиса DSL (${compileResult.errors.length})`,
        details: compileResult.errors
          .slice(0, 4)
          .map((e) => `${e.line}:${e.column} — ${e.message}`),
      });

      if (!params.enableSelfDebug || repairAttempts >= params.maxRepairAttempts) {
        return {
          dsl,
          valid: false,
          diagnostics: compileResult.errors,
          runtimeIssues: [],
          runtimeVerified: false,
          debugTrace,
          interactionId,
          repairAttempts,
          totalTokens,
        };
      }

      repairAttempts += 1;
      params.onStageChange?.(
        "repairing",
        `ИИ-самодебаггинг: исправляю синтаксис (${repairAttempts}/${params.maxRepairAttempts})…`,
      );

      const repairPrompt = buildDslRepairPrompt(
        compileResult.errors,
        params.mode,
      );
      const nextTurn = await runStreamingTurn(params.client, {
        model: params.model,
        input: interactionId
          ? repairPrompt
          : `${repairPrompt}\n\nPREVIOUS DSL:\n${dsl}`,
        previousInteractionId: interactionId ?? undefined,
        timeoutMs: params.timeoutMs,
        signal: params.signal,
        onText: (raw) => {
          params.onStreamText?.(extractDslFromModelOutput(raw));
        },
      });

      const repaired = extractDslFromModelOutput(nextTurn.text);
      if (repaired) {
        dsl = repaired;
      }
      if (nextTurn.interactionId) {
        interactionId = nextTurn.interactionId;
      }
      if (typeof nextTurn.totalTokens === "number") {
        totalTokens = (totalTokens ?? 0) + nextTurn.totalTokens;
      }
      continue;
    }

    // Syntax & graph schema passed — now run SQL / DuckDB runtime verification if enabled
    if (params.enableSelfDebug && params.verifyPipeline) {
      params.onStageChange?.(
        "verifying_runtime",
        "Проверяю SQL и выполнение в DuckDB…",
      );
      const verification = await params.verifyPipeline(
        compileResult.nodes,
        compileResult.edges,
      );

      if (!verification.ok) {
        runtimeIssues = verification.issues;
        runtimeVerified = false;
        pushTrace({
          attempt: repairAttempts,
          kind: "runtime",
          summary: `Найдены ошибки выполнения (${verification.issues.length})`,
          details: verification.issues
            .slice(0, 4)
            .map((i) => `${i.nodeLabel} (${i.nodeKind}): ${i.message}`),
        });

        if (repairAttempts >= params.maxRepairAttempts) {
          return {
            dsl,
            valid: true,
            diagnostics: [],
            runtimeIssues,
            runtimeVerified: false,
            debugTrace,
            interactionId,
            repairAttempts,
            totalTokens,
          };
        }

        repairAttempts += 1;
        params.onStageChange?.(
          "debugging",
          `ИИ-самодебаггинг: исправляю ошибку выполнения (${repairAttempts}/${params.maxRepairAttempts})…`,
        );

        const debugPrompt = buildRuntimeDebugPrompt(
          verification.issues,
          params.mode,
          interactionId ? undefined : dsl,
        );
        const nextTurn = await runStreamingTurn(params.client, {
          model: params.model,
          input: debugPrompt,
          previousInteractionId: interactionId ?? undefined,
          timeoutMs: params.timeoutMs,
          signal: params.signal,
          onText: (raw) => {
            params.onStreamText?.(extractDslFromModelOutput(raw));
          },
        });

        const repaired = extractDslFromModelOutput(nextTurn.text);
        if (repaired) {
          dsl = repaired;
        }
        if (nextTurn.interactionId) {
          interactionId = nextTurn.interactionId;
        }
        if (typeof nextTurn.totalTokens === "number") {
          totalTokens = (totalTokens ?? 0) + nextTurn.totalTokens;
        }
        continue;
      }

      runtimeIssues = [];
      runtimeVerified = verification.runtimeChecked;
      pushTrace({
        attempt: repairAttempts,
        kind: "verified",
        summary: verification.runtimeChecked
          ? `Проверено в DuckDB: ${verification.checkedNodes} нод, 0 ошибок`
          : `Синтаксис и SQL проверены: ${verification.checkedNodes} нод, 0 ошибок`,
        details: [],
      });
    }

    return {
      dsl,
      valid: true,
      diagnostics: [],
      runtimeIssues,
      runtimeVerified,
      debugTrace,
      interactionId,
      repairAttempts,
      totalTokens,
    };
  }
}

export async function generateDslWithGemini(
  options: GenerateDslOptions,
  clientFactory: InteractionsClientFactory = defaultClientFactory,
): Promise<GenerateDslResult> {
  const trimmedKey = options.apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Укажите ваш Gemini API-ключ");
  }

  const trimmedPrompt = options.prompt.trim();
  if (!trimmedPrompt) {
    throw new Error("Введите описание пайплайна");
  }

  const client = clientFactory(trimmedKey);
  const enableSelfDebug = options.enableSelfDebug ?? true;
  const maxRepairAttempts = options.maxRepairAttempts ?? 3;
  const timeoutMs =
    options.timeoutMs && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_GEMINI_TIMEOUT_MS;

  const userPrompt = buildDslUserPrompt(trimmedPrompt, {
    currentDsl: options.currentDsl,
    datasets: options.datasets,
    customTemplates: options.customTemplates,
    mode: options.mode,
  });

  options.onStageChange?.("generating");

  const firstTurn = await runStreamingTurn(client, {
    model: options.model,
    input: userPrompt,
    previousInteractionId: options.previousInteractionId,
    timeoutMs,
    signal: options.signal,
    onThinking: () => options.onStageChange?.("thinking"),
    onText: (raw) => {
      options.onStageChange?.("generating");
      options.onStreamText?.(extractDslFromModelOutput(raw));
    },
  });

  const initialDsl = extractDslFromModelOutput(firstTurn.text);

  return runSelfDebugLoop({
    client,
    model: options.model,
    initialDsl,
    mode: options.mode,
    currentDsl: options.currentDsl,
    existingNodes: options.existingNodes,
    customTemplates: options.customTemplates,
    initialInteractionId: firstTurn.interactionId,
    initialTotalTokens: firstTurn.totalTokens,
    enableSelfDebug,
    verifyPipeline: options.verifyPipeline,
    maxRepairAttempts,
    timeoutMs,
    signal: options.signal,
    onStageChange: options.onStageChange,
    onStreamText: options.onStreamText,
    onDebugTrace: options.onDebugTrace,
  });
}

/**
 * Autonomously diagnoses and fixes an existing DSL pipeline (syntax, SQL, DuckDB/JS runtime errors).
 * Skips calling Gemini if the pipeline already passes all checks cleanly.
 */
export async function debugDslWithGemini(
  options: DebugDslOptions,
  clientFactory: InteractionsClientFactory = defaultClientFactory,
): Promise<GenerateDslResult> {
  const trimmedKey = options.apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Укажите ваш Gemini API-ключ");
  }

  const trimmedDsl = options.currentDsl.trim();
  if (!trimmedDsl) {
    throw new Error("Редактор DSL пуст — нечего отлаживать");
  }

  const maxRepairAttempts = options.maxRepairAttempts ?? 3;
  const timeoutMs =
    options.timeoutMs && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_GEMINI_TIMEOUT_MS;

  const initialTrace: DebugTraceEntry[] = [];
  const pushInitial = (entry: DebugTraceEntry) => {
    initialTrace.push(entry);
    options.onDebugTrace?.(entry);
  };

  options.onStageChange?.("validating", "Диагностика текущего DSL…");
  const initialCompile = compileDslToGraph(
    trimmedDsl,
    options.existingNodes,
    options.customTemplates,
  );

  let initialDiagnostics: DslDiagnostic[] = [];
  let initialRuntimeIssues: PipelineRuntimeIssue[] = [];

  if (!initialCompile.ok) {
    initialDiagnostics = initialCompile.errors;
    pushInitial({
      attempt: 0,
      kind: "syntax",
      summary: `Обнаружены ошибки синтаксиса (${initialCompile.errors.length})`,
      details: initialCompile.errors
        .slice(0, 4)
        .map((e) => `${e.line}:${e.column} — ${e.message}`),
    });
  } else if (options.verifyPipeline) {
    options.onStageChange?.(
      "verifying_runtime",
      "Проверяю выполнение пайплайна в DuckDB…",
    );
    const verification = await options.verifyPipeline(
      initialCompile.nodes,
      initialCompile.edges,
    );
    if (verification.ok) {
      pushInitial({
        attempt: 0,
        kind: "verified",
        summary: verification.runtimeChecked
          ? `Ошибок не найдено (проверено в DuckDB: ${verification.checkedNodes} нод)`
          : `Ошибок не найдено (проверено: ${verification.checkedNodes} нод)`,
        details: [],
      });
      return {
        dsl: trimmedDsl,
        valid: true,
        diagnostics: [],
        runtimeIssues: [],
        runtimeVerified: verification.runtimeChecked,
        alreadyClean: true,
        debugTrace: initialTrace,
        interactionId: null,
        repairAttempts: 0,
        totalTokens: 0,
      };
    }

    initialRuntimeIssues = verification.issues;
    pushInitial({
      attempt: 0,
      kind: "runtime",
      summary: `Обнаружены ошибки выполнения (${verification.issues.length})`,
      details: verification.issues
        .slice(0, 4)
        .map((i) => `${i.nodeLabel} (${i.nodeKind}): ${i.message}`),
    });
  } else {
    pushInitial({
      attempt: 0,
      kind: "verified",
      summary: "Синтаксических ошибок не найдено",
      details: [],
    });
    return {
      dsl: trimmedDsl,
      valid: true,
      diagnostics: [],
      runtimeIssues: [],
      runtimeVerified: false,
      alreadyClean: true,
      debugTrace: initialTrace,
      interactionId: null,
      repairAttempts: 0,
      totalTokens: 0,
    };
  }

  const client = clientFactory(trimmedKey);
  options.onStageChange?.(
    "debugging",
    `ИИ-самодебаггинг: исправляю найденные ошибки (1/${maxRepairAttempts})…`,
  );

  const standalonePrompt = buildStandaloneDebugPrompt({
    currentDsl: trimmedDsl,
    diagnostics: initialDiagnostics,
    runtimeIssues: initialRuntimeIssues,
    datasets: options.datasets,
    customTemplates: options.customTemplates,
  });

  const firstFixTurn = await runStreamingTurn(client, {
    model: options.model,
    input: standalonePrompt,
    timeoutMs,
    signal: options.signal,
    onThinking: () => options.onStageChange?.("thinking"),
    onText: (raw) => {
      options.onStageChange?.("debugging");
      options.onStreamText?.(extractDslFromModelOutput(raw));
    },
  });

  const candidateDsl = extractDslFromModelOutput(firstFixTurn.text);
  const loopResult = await runSelfDebugLoop({
    client,
    model: options.model,
    initialDsl: candidateDsl,
    mode: "replace",
    existingNodes: options.existingNodes,
    customTemplates: options.customTemplates,
    initialInteractionId: firstFixTurn.interactionId,
    initialTotalTokens: firstFixTurn.totalTokens,
    enableSelfDebug: true,
    verifyPipeline: options.verifyPipeline,
    maxRepairAttempts: Math.max(0, maxRepairAttempts - 1),
    timeoutMs,
    signal: options.signal,
    onStageChange: options.onStageChange,
    onStreamText: options.onStreamText,
    onDebugTrace: options.onDebugTrace,
  });

  return {
    ...loopResult,
    repairAttempts: loopResult.repairAttempts + 1,
    debugTrace: [...initialTrace, ...loopResult.debugTrace],
  };
}
