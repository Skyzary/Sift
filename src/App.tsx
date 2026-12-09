import { useEffect, type ChangeEvent } from "react";
import PipelineCanvas from "@/components/pipeline-canvas/pipeline-canvas";
import PreviewPanel from "@/components/preview-panel/preview-panel";
import { usePipelineStore } from "@/store/use-pipline-store";
import styles from "./App.module.css";

export function App() {
  const importSourceFile = usePipelineStore((s) => s.importSourceFile);
  const restoreSources = usePipelineStore((s) => s.restoreSources);

  useEffect(() => {
    void restoreSources();
  }, [restoreSources]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void importSourceFile(file);
    }
    e.target.value = "";
  };

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <span className={styles.brand}>Sift</span>
        <label className={styles.importButton}>
          Импорт файла
          <input
            type="file"
            accept=".csv,.json,.parquet"
            className={styles.fileInput}
            onChange={handleFileChange}
          />
        </label>
      </header>

      <main className={styles.canvasArea}>
        <PipelineCanvas />
      </main>

      <section className={styles.previewArea}>
        <PreviewPanel />
      </section>
    </div>
  );
}

export default App;
