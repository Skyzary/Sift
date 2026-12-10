import { useEffect, useRef, useState, type ChangeEvent } from "react";
import InspectorPanel from "@/components/inspector-panel/inspector-panel";
import OntologyExplorer from "@/components/ontology-explorer/ontology-explorer";
import PipelineCanvas from "@/components/pipeline-canvas/pipeline-canvas";
import PreviewPanel from "@/components/preview-panel/preview-panel";
import { startAutosave } from "@/store/persistence";
import { useOntologyStore } from "@/store/use-ontology-store";
import { usePipelineStore } from "@/store/use-pipeline-store";
import { useUiStore } from "@/store/use-ui-store";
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
      Экспорт (.duckdb)
    </button>
  );
}

export function App() {
  const activeView = useUiStore((s) => s.activeView);
  const setActiveView = useUiStore((s) => s.setActiveView);

  const importSourceFile = usePipelineStore((s) => s.importSourceFile);
  const restoreProject = usePipelineStore((s) => s.restoreProject);
  const exportProjectFile = usePipelineStore((s) => s.exportProjectFile);
  const importProjectFile = usePipelineStore((s) => s.importProjectFile);
  const newProject = usePipelineStore((s) => s.newProject);
  const isResetting = usePipelineStore((s) => s.isResetting);
  const isPipelineEmpty = usePipelineStore((s) => s.nodes.length === 0);
  const autoLayoutPipeline = usePipelineStore((s) => s.autoLayout);
  const hasRestoredRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);
  const [isNewProjectDialogOpen, setIsNewProjectDialogOpen] = useState(false);

  const loadOntology = useOntologyStore((s) => s.loadOntology);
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
    void restoreProject()
      .then((ok) => {
        if (ok) {
          startAutosave();
        }
      })
      .catch(() => {
        // Error is already captured in store state; skip autosave to avoid overwriting stored graph.
      });
  }, [restoreProject]);

  const handleSwitchView = (view: "pipeline" | "ontology") => {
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
          <span className={styles.brand}>Sift</span>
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
              Онтология
            </button>
          </div>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={isResetting}
            onClick={() => setIsNewProjectDialogOpen(true)}
          >
            {isResetting ? "Очистка…" : "Новый проект"}
          </button>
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
          >
            Авто-раскладка
          </button>
          {activeView === "ontology" ? (
            <>
              <button
                type="button"
                className={styles.dangerSecondaryButton}
                disabled={!hasOntologyGraphContent}
                onClick={clearOntologyGraph}
              >
                Очистить граф
              </button>
              <OntologyExportButton />
            </>
          ) : (
            <>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={isResetting}
                onClick={exportProjectFile}
              >
                Сохранить (.json)
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                disabled={isResetting}
                onClick={() => projectInputRef.current?.click()}
              >
                Открыть (.json)
              </button>
              <input
                ref={projectInputRef}
                type="file"
                accept=".json"
                className={styles.fileInput}
                tabIndex={-1}
                aria-hidden="true"
                onChange={handleProjectImport}
              />
              <button
                type="button"
                className={styles.importButton}
                disabled={isResetting}
                onClick={() => fileInputRef.current?.click()}
              >
                Импорт данных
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
        </div>
      </header>

      {activeView === "pipeline" ? (
        <>
          <div className={styles.workspace}>
            <main className={styles.canvasArea}>
              <PipelineCanvas
                onImportClick={() => fileInputRef.current?.click()}
              />
            </main>
            <InspectorPanel />
          </div>

          <section className={styles.previewArea}>
            <PreviewPanel />
          </section>
        </>
      ) : (
        <OntologyExplorer />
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
