import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";
import {
  AlertCircle,
  BookOpen,
  Bug,
  CheckCircle2,
  Code2,
  Copy,
  Maximize2,
  Minimize2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import {
  compileDslToGraph,
  serializeGraphToDsl,
  type DslDiagnostic,
} from "@/dsl";
import type { DslGenerationMode } from "@/services/gemini-dsl-prompt";
import { useCustomNodesStore } from "@/store/use-custom-nodes-store";
import {
  usePipelineStore,
  type PipelineNode,
} from "@/store/use-pipeline-store";
import type { Edge } from "@xyflow/react";
import DslAiGenerator from "./dsl-ai-generator";
import DslDocsModal from "./dsl-docs-modal";
import {
  createSiftCompletionSource,
  type DslCompletionContextData,
} from "./sift-completion";
import { siftDslLanguageExtension } from "./sift-language";
import styles from "./dsl-editor.module.css";

const DEBOUNCE_MS = 250;

interface DslEditorPanelProps {
  onClose: () => void;
}

function computeGraphContentSignature(
  nodes: readonly PipelineNode[],
  edges: readonly Edge[],
): string {
  return JSON.stringify({
    nodes: nodes.map((n) => ({
      id: n.id,
      kind: n.data.kind,
      data: n.data,
    })),
    edges: edges.map((e) => ({
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
    })),
  });
}

function toCodeMirrorDiagnostics(
  view: EditorView,
  errors: readonly DslDiagnostic[],
): Diagnostic[] {
  const doc = view.state.doc;
  const maxPos = doc.length;

  return errors.map((err) => {
    let from: number;
    let to: number;

    if (typeof err.offset === "number") {
      from = Math.max(0, Math.min(maxPos, err.offset));
      to =
        typeof err.endOffset === "number"
          ? Math.max(from, Math.min(maxPos, err.endOffset))
          : Math.min(maxPos, from + 1);
    } else {
      const lineNum = Math.max(1, Math.min(doc.lines, err.line));
      const lineInfo = doc.line(lineNum);
      from = Math.min(lineInfo.to, lineInfo.from + Math.max(0, err.column - 1));
      to = Math.min(lineInfo.to, Math.max(from + 1, lineInfo.to));
    }

    if (from === to && from < maxPos) {
      to = from + 1;
    }

    return {
      from,
      to,
      severity: "error",
      message: err.message,
    };
  });
}

export function DslEditorPanel({ onClose }: DslEditorPanelProps) {
  const nodes = usePipelineStore((s) => s.nodes);
  const edges = usePipelineStore((s) => s.edges);
  const previewSchema = usePipelineStore((s) => s.previewSchema);
  const inputSchemas = usePipelineStore((s) => s.inputSchemas);
  const applyDslGraph = usePipelineStore((s) => s.applyDslGraph);
  const customTemplates = useCustomNodesStore((s) => s.templates);

  const [diagnostics, setLocalDiagnostics] = useState<DslDiagnostic[]>([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDocsOpen, setIsDocsOpen] = useState(false);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [autoDebugTrigger, setAutoDebugTrigger] = useState(0);
  const [copied, setCopied] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isExternalUpdateRef = useRef(false);
  const lastSyncedSigRef = useRef<string>("");
  const completionDataRef = useRef<DslCompletionContextData>({
    nodeRefs: [],
    columns: [],
  });

  // Keep dynamic completion context up to date without recreating EditorView
  const completionData = useMemo<DslCompletionContextData>(() => {
    const colSet = new Set<string>();
    for (const col of previewSchema) {
      if (col.column_name) colSet.add(col.column_name);
    }
    for (const schema of Object.values(inputSchemas)) {
      for (const col of schema) {
        if (col.column_name) colSet.add(col.column_name);
      }
    }
    return {
      nodeRefs: nodes.map((n) => ({ name: n.data.label, kind: n.data.kind })),
      columns: Array.from(colSet).sort((a, b) => a.localeCompare(b)),
      templateNames: customTemplates.map((t) => t.name),
    };
  }, [nodes, previewSchema, inputSchemas, customTemplates]);

  useEffect(() => {
    completionDataRef.current = completionData;
  }, [completionData]);

  const compileAndSyncToCanvas = useCallback(
    (sourceText: string) => {
      const view = viewRef.current;
      const existingNodes = usePipelineStore.getState().nodes;
      const libraryTemplates = useCustomNodesStore.getState().templates;
      const result = compileDslToGraph(
        sourceText,
        existingNodes,
        libraryTemplates,
      );

      if (result.ok) {
        setLocalDiagnostics([]);
        if (view) {
          view.dispatch(setDiagnostics(view.state, []));
        }
        const nextSig = computeGraphContentSignature(result.nodes, result.edges);
        if (nextSig !== lastSyncedSigRef.current) {
          lastSyncedSigRef.current = nextSig;
          applyDslGraph(result.nodes, result.edges);
        }
      } else {
        setLocalDiagnostics(result.errors);
        if (view) {
          view.dispatch(
            setDiagnostics(
              view.state,
              toCodeMirrorDiagnostics(view, result.errors),
            ),
          );
        }
        // Intentionally do NOT modify canvas state so the last valid graph is preserved.
      }
    },
    [applyDslGraph],
  );

  // Initialize CodeMirror 6 instance once
  useEffect(() => {
    const host = containerRef.current;
    if (!host) {
      return;
    }

    const initialState = usePipelineStore.getState();
    const initialDsl = serializeGraphToDsl(
      initialState.nodes,
      initialState.edges,
    );
    lastSyncedSigRef.current = computeGraphContentSignature(
      initialState.nodes,
      initialState.edges,
    );

    const completionSource = createSiftCompletionSource(
      () => completionDataRef.current,
    );

    const updateListener = EditorView.updateListener.of((update) => {
      if (!update.docChanged || isExternalUpdateRef.current) {
        return;
      }
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      const nextText = update.state.doc.toString();
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        compileAndSyncToCanvas(nextText);
      }, DEBOUNCE_MS);
    });

    const state = EditorState.create({
      doc: initialDsl,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        bracketMatching(),
        indentOnInput(),
        lintGutter(),
        autocompletion({
          override: [completionSource],
        }),
        keymap.of([
          indentWithTab,
          ...completionKeymap,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        placeholder(
          '// Опишите пайплайн на Sift DSL\nsource "orders" is "orders.csv"\nfilter "paid" {\n  status is "paid"\n}\n"orders" to "paid"',
        ),
        siftDslLanguageExtension(),
        updateListener,
      ],
    });

    const view = new EditorView({
      state,
      parent: host,
    });
    viewRef.current = view;

    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      view.destroy();
      viewRef.current = null;
    };
  }, [compileAndSyncToCanvas]);

  // Sync canvas changes -> DSL editor without loops
  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    const currentSig = computeGraphContentSignature(nodes, edges);
    if (currentSig === lastSyncedSigRef.current) {
      return;
    }
    lastSyncedSigRef.current = currentSig;

    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const nextDsl = serializeGraphToDsl(nodes, edges);
    const currentDoc = view.state.doc.toString();
    if (nextDsl !== currentDoc) {
      const prevAnchor = Math.min(
        view.state.selection.main.anchor,
        nextDsl.length,
      );
      isExternalUpdateRef.current = true;
      try {
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: nextDsl },
          selection: { anchor: prevAnchor },
        });
        view.dispatch(setDiagnostics(view.state, []));
      } finally {
        isExternalUpdateRef.current = false;
      }
    }
    setLocalDiagnostics([]);
  }, [nodes, edges]);

  const handleFormatFromCanvas = () => {
    const view = viewRef.current;
    if (!view) return;
    const state = usePipelineStore.getState();
    const formatted = serializeGraphToDsl(state.nodes, state.edges);
    lastSyncedSigRef.current = computeGraphContentSignature(
      state.nodes,
      state.edges,
    );
    isExternalUpdateRef.current = true;
    try {
      view.dispatch({
        changes: {
          from: 0,
          to: view.state.doc.length,
          insert: formatted,
        },
      });
      view.dispatch(setDiagnostics(view.state, []));
    } finally {
      isExternalUpdateRef.current = false;
    }
    setLocalDiagnostics([]);
  };

  const handleCopy = () => {
    const text = viewRef.current?.state.doc.toString() ?? "";
    if (!navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  };

  const handleJumpToDiagnostic = (diag: DslDiagnostic) => {
    const view = viewRef.current;
    if (!view) return;
    const lineNum = Math.max(1, Math.min(view.state.doc.lines, diag.line));
    const lineInfo = view.state.doc.line(lineNum);
    const pos = Math.min(
      lineInfo.to,
      lineInfo.from + Math.max(0, diag.column - 1),
    );
    view.dispatch({
      selection: { anchor: pos },
      scrollIntoView: true,
    });
    view.focus();
  };

  const handleInsertSnippet = (snippet: string) => {
    const view = viewRef.current;
    if (!view) return;
    const currentText = view.state.doc.toString();
    const prefix =
      currentText.trim().length === 0
        ? ""
        : currentText.endsWith("\n\n")
          ? ""
          : currentText.endsWith("\n")
            ? "\n"
            : "\n\n";
    const insertText = `${prefix}${snippet}\n`;
    const pos = view.state.doc.length;
    view.dispatch({
      changes: { from: pos, to: pos, insert: insertText },
      selection: { anchor: pos + insertText.length },
      scrollIntoView: true,
    });
    view.focus();
  };

  const replaceEditorDocumentAndSync = useCallback(
    (nextText: string) => {
      const view = viewRef.current;
      if (!view) return;
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      isExternalUpdateRef.current = true;
      try {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: nextText },
          selection: { anchor: nextText.length },
          scrollIntoView: true,
        });
      } finally {
        isExternalUpdateRef.current = false;
      }
      compileAndSyncToCanvas(nextText);
    },
    [compileAndSyncToCanvas],
  );

  const handleApplyGeneratedDsl = useCallback(
    (generatedDsl: string, mode: DslGenerationMode) => {
      const view = viewRef.current;
      if (!view) return;
      if (mode === "append") {
        const currentText = view.state.doc.toString();
        const prefix =
          currentText.trim().length === 0
            ? ""
            : currentText.endsWith("\n\n")
              ? ""
              : currentText.endsWith("\n")
                ? "\n"
                : "\n\n";
        replaceEditorDocumentAndSync(`${currentText}${prefix}${generatedDsl}`);
      } else {
        replaceEditorDocumentAndSync(generatedDsl);
      }
    },
    [replaceEditorDocumentAndSync],
  );

  const getCurrentDsl = useCallback(
    () => viewRef.current?.state.doc.toString() ?? "",
    [],
  );

  return (
    <aside
      className={`${styles.panel} ${isExpanded ? styles.panelExpanded : ""}`}
      aria-label="Редактор Sift DSL"
    >
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <Code2 size={14} />
          <span className={styles.title}>Sift DSL</span>
          {diagnostics.length === 0 ? (
            <span className={styles.statusOk} title="Синхронизировано с холстом">
              <CheckCircle2 size={11} />
              OK
            </span>
          ) : (
            <span
              className={styles.statusError}
              title="Есть ошибки — холст сохраняет последнее валидное состояние"
            >
              <AlertCircle size={11} />
              {diagnostics.length}
            </span>
          )}
        </div>

        <div className={styles.toolbar}>
          <button
            type="button"
            className={`${styles.aiButton} ${
              isAiOpen ? styles.aiButtonActive : ""
            }`}
            aria-pressed={isAiOpen}
            onClick={() => setIsAiOpen((v) => !v)}
            title="Сгенерировать DSL с помощью Gemini API"
          >
            <Sparkles size={12} />
            AI
          </button>
          <button
            type="button"
            className={styles.helpButton}
            onClick={() => setIsDocsOpen(true)}
            title="Справка по синтаксису Sift DSL"
          >
            <BookOpen size={12} />
            Справка
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={handleFormatFromCanvas}
            title="Перегенерировать DSL из текущего холста"
            aria-label="Перегенерировать DSL из холста"
          >
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={handleCopy}
            title={copied ? "Скопировано" : "Скопировать DSL"}
            aria-label="Скопировать DSL"
          >
            <Copy size={13} />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? "Уменьшить панель" : "Расширить панель"}
            aria-label={isExpanded ? "Уменьшить панель" : "Расширить панель"}
          >
            {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button
            type="button"
            className={styles.iconButton}
            onClick={onClose}
            title="Закрыть редактор DSL"
            aria-label="Закрыть редактор DSL"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {isAiOpen && (
        <DslAiGenerator
          getCurrentDsl={getCurrentDsl}
          onApplyDsl={handleApplyGeneratedDsl}
          onRestoreDsl={replaceEditorDocumentAndSync}
          autoDebugTrigger={autoDebugTrigger}
        />
      )}

      <div ref={containerRef} className={styles.editorContainer} />

      {diagnostics.length > 0 && (
        <div
          className={styles.diagnosticsList}
          role="status"
          aria-live="polite"
        >
          <div className={styles.diagnosticsHeader}>
            <span className={styles.diagnosticsTitle}>
              Ошибки DSL ({diagnostics.length})
            </span>
            <button
              type="button"
              className={styles.aiFixButton}
              onClick={() => {
                setIsAiOpen(true);
                setAutoDebugTrigger((n) => n + 1);
              }}
              title="Автоматически исправить ошибки DSL с помощью Gemini"
            >
              <Bug size={11} />
              Исправить с ИИ
            </button>
          </div>
          {diagnostics.map((diag, idx) => (
            <button
              key={`${diag.line}:${diag.column}:${idx}`}
              type="button"
              className={styles.diagnosticItem}
              onClick={() => handleJumpToDiagnostic(diag)}
            >
              <span className={styles.diagnosticLoc}>
                {diag.line}:{diag.column}
              </span>
              <span className={styles.diagnosticMessage}>{diag.message}</span>
            </button>
          ))}
        </div>
      )}

      {isDocsOpen && (
        <DslDocsModal
          onClose={() => setIsDocsOpen(false)}
          onInsertSnippet={handleInsertSnippet}
        />
      )}
    </aside>
  );
}

export default DslEditorPanel;
