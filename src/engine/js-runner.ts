export type JsRunner = (
  code: string,
  rows: Record<string, unknown>[],
) => Promise<Record<string, unknown>[]>;

interface WorkerResponse {
  ok: boolean;
  rows?: Record<string, unknown>[];
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 10_000;

export const runJsInWorker: JsRunner = (code, rows) => {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./js-node-worker.ts", import.meta.url),
      { type: "module" },
    );

    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error("Превышено время выполнения JS-ноды (10 с)"));
    }, DEFAULT_TIMEOUT_MS);

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      clearTimeout(timer);
      worker.terminate();
      if (event.data.ok) {
        resolve(event.data.rows ?? []);
      } else {
        reject(new Error(event.data.error ?? "Ошибка выполнения JS-ноды"));
      }
    };

    worker.onerror = (event) => {
      clearTimeout(timer);
      worker.terminate();
      reject(new Error(event.message || "Ошибка Web Worker JS-ноды"));
    };

    worker.postMessage({ code, rows });
  });
};
