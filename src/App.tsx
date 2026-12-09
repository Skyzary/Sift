import { useEffect, useRef, type ChangeEvent } from "react";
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
      Экспорт модели (.duckdb)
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
  const hasRestoredRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectInputRef = useRef<HTMLInputElement | null>(null);

  const loadOntology = useOntologyStore((s) => s.loadOntology);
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

  const handleNewProject = () => {
    const confirmed = window.confirm(
      "Создать новый проект? Текущий граф, локальные файлы и журнал аудита будут очищены.",
    );
    if (!confirmed) {
      return;
    }
    resetOntology();
    setActiveView("pipeline");
    void newProject();
  };

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.brandGroup}>
          <span className={styles.brand}>Sift</span>
          <div className={styles.viewSwitcher}>
            <button
              type="button"
              className={`${styles.viewBtn} ${
                activeView === "pipeline" ? styles.viewBtnActive : ""
              }`}
              onClick={() => handleSwitchView("pipeline")}
            >
              Пайплайн
            </button>
            <button
              type="button"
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
          {activeView === "ontology" ? (
            <OntologyExportButton />
          ) : (
            <>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={handleNewProject}
              >
                Новый проект
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={exportProjectFile}
              >
                Сохранить проект (.json)
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => projectInputRef.current?.click()}
              >
                Открыть проект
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
                onClick={() => fileInputRef.current?.click()}
              >
                Импорт файла
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".csv,.json,.parquet"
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
              <PipelineCanvas />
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
    </div>
  );
}

export default App;
