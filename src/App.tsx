import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  ChevronDown,
  Code2,
  Download,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  Moon,
  Network,
  Redo2,
  Save,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Workflow,
} from "lucide-react";
import DslEditorPanel from "@/components/dsl-editor/dsl-editor-panel";
import InspectorPanel from "@/components/inspector-panel/inspector-panel";
import OntologyExplorer from "@/components/ontology-explorer/ontology-explorer";
import { OpfsExplorer } from "@/components/opfs-explorer/opfs-explorer";
import PipelineCanvas from "@/components/pipeline-canvas/pipeline-canvas";
import PreviewPanel from "@/components/preview-panel/preview-panel";
import { startAutosave } from "@/store/persistence";
import { useCustomNodesStore } from "@/store/use-custom-nodes-store";
import { useOntologyStore } from "@/store/use-ontology-store";
import { usePipelineStore } from "@/store/use-pipeline-store";
import { useUiStore, type AppView } from "@/store/use-ui-store";
import styles from "./App.module.css";

function OntologyExportButton() {
  const exportOntologyModel = useOntologyStore((s) => s.exportOntologyModel);
  const ontologyLoading = useOntologyStore((s) => s.loading);

  return (
    <button
      type="button"
      className={styles.secondaryButton}
      disabled={ontologyLoading}
      onClick={() => void exportOntologyModel()}
    >
      <Download size={14} />
      Экспорт (.duckdb)
    </button>
  );
}

export function App() {
  const activeView = useUiStore((s) => s.activeView);
  const setActiveView = useUiStore((s) => s.setActiveView);
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const isDslOpen = useUiStore((s) => s.isDslOpen);
  const setDslOpen = useUiStore((s) => s.setDslOpen);
  const toggleDslOpen = useUiStore((s) => s.toggleDslOpen);

  const importSourceFile = usePipelineStore((s) => s.importSourceFile);
  const restoreProject = usePipelineStore((s) => s.restoreProject);
  const exportProjectFile = usePipelineStore((s) => s.exportProjectFile);
  const importProjectFile = usePipelineStore((s) => s.importProjectFile);
  const newProject = usePipelineStore((s) => s.newProject);
  const isResetting = usePipelineStore((s) => s.isResetting);
  const isPipelineEmpty = usePipelineStore((s) => s.nodes.length === 0);
  const autoLayoutPipeline = usePipelineStore((s) => s.autoLayout);
  const canUndo = usePipelineStore((s) => s.canUndo);
  const canRedo = usePipelineStore((s) => s.canRedo);
  const undo = usePipelineStore((s) => s.undo);
  const redo = usePipelineStore((s) => s.redo);
  const hasRestoredRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const [isProjectMenuOpen, setIsProjectMenuOpen] = useState(false);
  const [isNewProjectDialogOpen, setIsNewProjectDialogOpen] = useState(false);
  const [previewHeight, setPreviewHeight] = useState(280);

  const handlePreviewResizeStart = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startY = e.clientY;
      const startHeight = previewHeight;
      const maxHeight = Math.max(240, window.innerHeight - 160);

      const onMouseMove = (moveEvent: MouseEvent) => {
        const delta = startY - moveEvent.clientY;
        setPreviewHeight(
          Math.max(140, Math.min(maxHeight, startHeight + delta)),
        );
      };
      const onMouseUp = () => {
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [previewHeight],
  );

  const loadOntology = useOntologyStore((s) => s.loadOntology);
  const loadCustomTemplates = useCustomNodesStore((s) => s.loadTemplates);
  const isOntologyEmpty = useOntologyStore((s) => s.nodes.length === 0);
  const autoLayoutOntology = useOntologyStore((s) => s.autoLayout);
  const clearOntologyGraph = useOntologyStore((s) => s.clearGraph);
  const hasOntologyGraphContent = useOntologyStore(
    (s) =>
      s.nodes.length > 0 ||
      s.edges.length > 0 ||
      s.selectedObject !== null ||
      s.searchAroundPreview.length > 0 ||
      s.searchAroundLoading,
  );
  const resetOntology = useOntologyStore((s) => s.reset);

  useEffect(() => {
    if (hasRestoredRef.current) {
      return;
    }
    hasRestoredRef.current = true;
    void loadCustomTemplates();
    void restoreProject()
      .then((ok) => {
        if (ok) {
          startAutosave();
        }
      })
      .catch(() => {
        // Error is already captured in store state; skip autosave to avoid overwriting stored graph.
      });
  }, [restoreProject, loadCustomTemplates]);

  const handleSwitchView = (view: AppView) => {
    setActiveView(view);
    if (view === "ontology") {
      void loadOntology();
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    for (const file of files) {
      void importSourceFile(file);
    }
    e.target.value = "";
  };

  const handleProjectImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void file
        .text()
        .then((text) => importProjectFile(text))
        .catch((error: unknown) => {
          usePipelineStore.setState({
            error: error instanceof Error ? error.message : String(error),
          });
        });
    }
    e.target.value = "";
  };

  const handleConfirmNewProject = async () => {
    setIsNewProjectDialogOpen(false);
    const ok = await newProject();
    if (!ok) {
      return;
    }
    await resetOntology();
    setActiveView("pipeline");
  };

  useEffect(() => {
    if (!isProjectMenuOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (
        projectMenuRef.current &&
        !projectMenuRef.current.contains(event.target as Node)
      ) {
        setIsProjectMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsProjectMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isProjectMenuOpen]);

  useEffect(() => {
    if (!isNewProjectDialogOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsNewProjectDialogOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isNewProjectDialogOpen]);

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.brandGroup}>
          <div className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              S
            </span>
            <span>Sift</span>
          </div>
          <div
            className={styles.viewSwitcher}
            role="tablist"
            aria-label="Режим работы"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "pipeline"}
              className={`${styles.viewBtn} ${
                activeView === "pipeline" ? styles.viewBtnActive : ""
              }`}
              onClick={() => handleSwitchView("pipeline")}
            >
              <Workflow size={14} />
              Пайплайн
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "ontology"}
              className={`${styles.viewBtn} ${
                activeView === "ontology" ? styles.viewBtnActive : ""
              }`}
              onClick={() => handleSwitchView("ontology")}
            >
              <Network size={14} />
              Онтология
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "files"}
              className={`${styles.viewBtn} ${
                activeView === "files" ? styles.viewBtnActive : ""
              }`}
              onClick={() => handleSwitchView("files")}
            >
              <HardDrive size={14} />
              Файлы
            </button>
          </div>
        </div>

        <div className={styles.actions}>
          {activeView === "pipeline" && (
            <div className={styles.historyGroup} role="group" aria-label="История изменений">
              <button
                type="button"
                className={styles.historyButton}
                disabled={!canUndo}
                onClick={undo}
                title="Отменить (⌘Z / Ctrl+Z)"
                aria-label="Отменить"
              >
                <Undo2 size={15} strokeWidth={2.1} />
              </button>
              <span className={styles.historyDivider} aria-hidden="true" />
              <button
                type="button"
                className={styles.historyButton}
                disabled={!canRedo}
                onClick={redo}
                title="Повторить (⌘⇧Z / Ctrl+Y)"
                aria-label="Повторить"
              >
                <Redo2 size={15} strokeWidth={2.1} />
              </button>
            </div>
          )}

          {activeView === "pipeline" && (
            <button
              type="button"
              className={`${styles.secondaryButton} ${
                isDslOpen ? styles.secondaryButtonActive : ""
              }`}
              aria-pressed={isDslOpen}
              onClick={toggleDslOpen}
              title="Открыть или скрыть редактор Sift DSL"
            >
              <Code2 size={14} />
              DSL
            </button>
          )}

          {activeView !== "files" && (
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={
                activeView === "pipeline" ? isPipelineEmpty : isOntologyEmpty
              }
              onClick={() =>
                activeView === "pipeline"
                  ? autoLayoutPipeline()
                  : autoLayoutOntology()
              }
              title="Авто-раскладка графа"
            >
              <LayoutGrid size={14} />
              Раскладка
            </button>
          )}

          <div className={styles.menuWrapper} ref={projectMenuRef}>
            <button
              type="button"
              className={styles.secondaryButton}
              aria-haspopup="menu"
              aria-expanded={isProjectMenuOpen}
              onClick={() => setIsProjectMenuOpen((v) => !v)}
            >
              <FolderKanban size={14} />
              Проект
              <ChevronDown size={13} />
            </button>
            {isProjectMenuOpen && (
              <div className={styles.dropdownMenu} role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropdownItem}
                  disabled={isResetting}
                  onClick={() => {
                    setIsProjectMenuOpen(false);
                    setIsNewProjectDialogOpen(true);
                  }}
                >
                  <FilePlus2 size={14} />
                  {isResetting ? "Очистка…" : "Новый проект"}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropdownItem}
                  disabled={isResetting}
                  onClick={() => {
                    setIsProjectMenuOpen(false);
                    exportProjectFile();
                  }}
                >
                  <Save size={14} />
                  Сохранить (.json)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={styles.dropdownItem}
                  disabled={isResetting}
                  onClick={() => {
                    setIsProjectMenuOpen(false);
                    projectInputRef.current?.click();
                  }}
                >
                  <FolderOpen size={14} />
                  Открыть (.json)
                </button>
                {activeView === "ontology" && (
                  <>
                    <div className={styles.dropdownDivider} />
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.dropdownItemDanger}
                      disabled={!hasOntologyGraphContent}
                      onClick={() => {
                        setIsProjectMenuOpen(false);
                        clearOntologyGraph();
                      }}
                    >
                      <Trash2 size={14} />
                      Очистить граф
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <input
            ref={projectInputRef}
            type="file"
            accept=".json"
            className={styles.fileInput}
            tabIndex={-1}
            aria-hidden="true"
            onChange={handleProjectImport}
          />

          {activeView === "ontology" ? (
            <OntologyExportButton />
          ) : (
            <>
              <button
                type="button"
                className={styles.importButton}
                disabled={isResetting}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                Импорт
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".csv,.json,.parquet,.xlsx"
                className={styles.fileInput}
                tabIndex={-1}
                aria-hidden="true"
                onChange={handleFileChange}
              />
            </>
          )}

          <button
            type="button"
            className={styles.themeButton}
            onClick={toggleTheme}
            title={
              theme === "dark"
                ? "Переключить на светлую тему"
                : "Переключить на тёмную тему"
            }
            aria-label={
              theme === "dark"
                ? "Переключить на светлую тему"
                : "Переключить на тёмную тему"
            }
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      {activeView === "pipeline" ? (
        <>
          <div className={styles.workspace}>
            {isDslOpen && (
              <DslEditorPanel onClose={() => setDslOpen(false)} />
            )}
            <main className={styles.canvasArea}>
              <PipelineCanvas
                onImportClick={() => fileInputRef.current?.click()}
              />
            </main>
            <InspectorPanel />
          </div>

          <div
            className={styles.previewResizer}
            onMouseDown={handlePreviewResizeStart}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Изменить высоту панели предпросмотра"
            title="Потяните, чтобы изменить высоту панели"
          />

          <section
            className={styles.previewArea}
            style={{ height: previewHeight }}
          >
            <PreviewPanel />
          </section>
        </>
      ) : activeView === "ontology" ? (
        <OntologyExplorer />
      ) : (
        <OpfsExplorer />
      )}

      {isNewProjectDialogOpen && (
        <div
          className={styles.dialogBackdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-project-dialog-title"
          onClick={() => setIsNewProjectDialogOpen(false)}
        >
          <div
            className={styles.dialogCard}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="new-project-dialog-title" className={styles.dialogTitle}>
              Создать новый проект?
            </h2>
            <p className={styles.dialogText}>
              Текущий граф, локальные файлы и журнал аудита будут очищены.
            </p>
            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setIsNewProjectDialogOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className={styles.dangerButton}
                disabled={isResetting}
                onClick={() => void handleConfirmNewProject()}
              >
                Очистить и создать
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
