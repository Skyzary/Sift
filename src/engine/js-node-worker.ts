interface WorkerRequest {
  code: string;
  rows: Record<string, unknown>[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { code, rows } = event.data;
  try {
    const fn = new Function("rows", code) as (
      rows: Record<string, unknown>[],
    ) => unknown;
    const result = fn(rows);
    if (!Array.isArray(result) || !result.every(isPlainObject)) {
      self.postMessage({
        ok: false,
        error: "JS-нода должна возвращать массив объектов",
      });
      return;
    }
    self.postMessage({ ok: true, rows: result });
  } catch (error) {
    self.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
