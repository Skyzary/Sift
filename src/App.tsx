import { useEffect, useRef, type ChangeEvent } from "react";
import InspectorPanel from "@/components/inspector-panel/inspector-panel";
import PipelineCanvas from "@/components/pipeline-canvas/pipeline-canvas";
import PreviewPanel from "@/components/preview-panel/preview-panel";
import { usePipelineStore } from "@/store/use-pipeline-store";
import styles from "./App.module.css";

export function App() {
  const importSourceFile = usePipelineStore((s) => s.importSourceFile);
  const restoreSources = usePipelineStore((s) => s.restoreSources);
  const hasRestoredRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (hasRestoredRef.current) {
      return;
    }
    hasRestoredRef.current = true;
    void restoreSources();
  }, [restoreSources]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    for (const file of files) {
      void importSourceFile(file);
    }
    e.target.value = "";
  };

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <span className={styles.brand}>Sift</span>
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
      </header>

      <div className={styles.workspace}>
        <main className={styles.canvasArea}>
          <PipelineCanvas />
        </main>
        <InspectorPanel />
      </div>

      <section className={styles.previewArea}>
        <PreviewPanel />
      </section>
    </div>
  );
}

export default App;
