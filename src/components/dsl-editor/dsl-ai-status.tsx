import type { RefObject } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import type { DslDiagnostic } from "@/dsl";
import type { DslGenerationMode } from "@/services/gemini-dsl-prompt";
import type { DebugTraceEntry } from "@/services/gemini-dsl-service";
import type { PipelineRuntimeIssue } from "@/services/pipeline-verifier";
import styles from "./dsl-ai-generator.module.css";

export interface AiErrorToastState {
  title: string;
  message: string;
  isTimeout: boolean;
  isKeyError: boolean;
  retryable: boolean;
}

export interface AiSuccessInfo {
  repairAttempts: number;
  totalTokens: number | null;
  runtimeVerified: boolean;
  alreadyClean?: boolean;
}

export interface AiInvalidDraft {
  dsl: string;
  mode: DslGenerationMode;
  diagnostics: DslDiagnostic[];
  runtimeIssues: PipelineRuntimeIssue[];
}

function DebugTraceView({ trace }: { trace: readonly DebugTraceEntry[] }) {
  if (trace.length === 0) return null;
  return (
    <ul className={styles.debugTraceList}>
      {trace.map((entry, i) => (
        <li
          key={`${entry.attempt}:${entry.kind}:${i}`}
          className={styles.debugTraceItem}
        >
          <span
            className={`${styles.debugTraceSummary} ${
              entry.kind === "verified"
                ? styles.debugTraceOk
                : styles.debugTraceErr
            }`}
          >
            {entry.summary}
          </span>
          {entry.details.slice(0, 2).map((detail, j) => (
            <span key={j} className={styles.debugTraceDetails}>
              {detail}
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

interface DslAiStatusProps {
  isGenerating: boolean;
  stageLabel: string;
  streamedText: string;
  streamPreviewRef: RefObject<HTMLPreElement | null>;
  debugTrace: readonly DebugTraceEntry[];
  errorMessage: string | null;
  isTimeout: boolean;
  isKeyError: boolean;
  isRetryableError: boolean;
  successInfo: AiSuccessInfo | null;
  canRevert: boolean;
  invalidDraft: AiInvalidDraft | null;
  errorToast: AiErrorToastState | null;
  onOpenKeyForm: () => void;
  onRetry: () => void;
  onRevert: () => void;
  onApplyInvalidAnyway: () => void;
  onDismissToast: () => void;
}

export function DslAiStatus({
  isGenerating,
  stageLabel,
  streamedText,
  streamPreviewRef,
  debugTrace,
  errorMessage,
  isTimeout,
  isKeyError,
  isRetryableError,
  successInfo,
  canRevert,
  invalidDraft,
  errorToast,
  onOpenKeyForm,
  onRetry,
  onRevert,
  onApplyInvalidAnyway,
  onDismissToast,
}: DslAiStatusProps) {
  return (
    <>
      {isGenerating && (
        <div className={styles.statusBanner} role="status" aria-live="polite">
          <div className={styles.statusBannerRow}>
            <span className={styles.statusText}>
              <Loader2 size={13} className={styles.spinner} />
              {stageLabel}
            </span>
          </div>
          <DebugTraceView trace={debugTrace} />
          {streamedText && (
            <pre ref={streamPreviewRef} className={styles.streamPreview}>
              {streamedText}
            </pre>
          )}
        </div>
      )}

      {!isGenerating && errorMessage && (
        <div
          className={`${styles.statusBanner} ${styles.statusBannerError}`}
          role="alert"
        >
          <div className={styles.statusBannerRow}>
            <span className={styles.statusText}>
              {isTimeout ? <Clock size={13} /> : <AlertCircle size={13} />}
              {errorMessage}
            </span>
            {isKeyError && (
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onOpenKeyForm}
              >
                Изменить ключ
              </button>
            )}
            {isRetryableError && (
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onRetry}
              >
                Повторить
              </button>
            )}
          </div>
        </div>
      )}

      {!isGenerating && successInfo && (
        <div
          className={`${styles.statusBanner} ${styles.statusBannerSuccess}`}
          role="status"
        >
          <div className={styles.statusBannerRow}>
            <span className={styles.statusText}>
              <CheckCircle2 size={13} />
              {successInfo.alreadyClean ? "Ошибок не найдено" : "DSL применён"}
              {successInfo.runtimeVerified ? " · DuckDB OK" : ""}
              {successInfo.repairAttempts > 0
                ? ` · самодебаг: ${successInfo.repairAttempts}`
                : ""}
              {successInfo.totalTokens !== null && successInfo.totalTokens > 0
                ? ` · ${successInfo.totalTokens} ток.`
                : ""}
            </span>
            {canRevert && !successInfo.alreadyClean && (
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onRevert}
              >
                <RotateCcw size={11} />
                Откатить
              </button>
            )}
          </div>
          {successInfo.repairAttempts > 0 && (
            <DebugTraceView trace={debugTrace} />
          )}
        </div>
      )}

      {!isGenerating && invalidDraft && (
        <div
          className={`${styles.statusBanner} ${styles.statusBannerWarning}`}
          role="status"
        >
          <div className={styles.statusBannerRow}>
            <span className={styles.statusText}>
              <AlertTriangle size={13} />
              {invalidDraft.diagnostics.length > 0
                ? `Ошибки синтаксиса (${invalidDraft.diagnostics.length})`
                : `Ошибки выполнения (${invalidDraft.runtimeIssues.length})`}
            </span>
            <div className={styles.actionButtons}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onRetry}
              >
                Повторить
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onApplyInvalidAnyway}
              >
                Вставить в редактор
              </button>
            </div>
          </div>
          <ul className={styles.diagPreviewList}>
            {invalidDraft.diagnostics.slice(0, 3).map((d, i) => (
              <li key={`diag:${d.line}:${d.column}:${i}`}>
                {d.line}:{d.column} — {d.message}
              </li>
            ))}
            {invalidDraft.runtimeIssues.slice(0, 3).map((issue, i) => (
              <li key={`rt:${issue.nodeId}:${i}`}>
                {issue.nodeLabel} ({issue.nodeKind}): {issue.message}
              </li>
            ))}
          </ul>
          <pre className={styles.streamPreview}>{invalidDraft.dsl}</pre>
        </div>
      )}

      {errorToast &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className={styles.timeoutToast}
            role="alert"
            aria-live="assertive"
          >
            <span className={styles.timeoutToastIcon} aria-hidden="true">
              {errorToast.isTimeout ? (
                <Clock size={15} />
              ) : (
                <AlertCircle size={15} />
              )}
            </span>
            <div className={styles.timeoutToastBody}>
              <span className={styles.timeoutToastTitle}>
                {errorToast.title}
              </span>
              <p className={styles.timeoutToastMessage}>{errorToast.message}</p>
              <div className={styles.timeoutToastActions}>
                {errorToast.isKeyError && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => {
                      onDismissToast();
                      onOpenKeyForm();
                    }}
                  >
                    Изменить ключ
                  </button>
                )}
                {errorToast.retryable && (
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => {
                      onDismissToast();
                      onRetry();
                    }}
                  >
                    Повторить
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              className={styles.timeoutToastClose}
              onClick={onDismissToast}
              aria-label="Закрыть уведомление"
              title="Закрыть"
            >
              <X size={14} />
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
