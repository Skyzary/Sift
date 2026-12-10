import { serializeGraph } from "@/engine/graph-schema";
import { getProjectService } from "@/services";
import type { ProjectService } from "@/services/project-service";
import { usePipelineStore, type PipelineStore } from "./use-pipeline-store";

type AutosaveStore = {
  getState: () => Pick<PipelineStore, "nodes" | "edges">;
  setState: (partial: Partial<Pick<PipelineStore, "error">>) => void;
  subscribe: (
    listener: (state: Pick<PipelineStore, "nodes" | "edges">) => void,
  ) => () => void;
};

type AutosaveProjectService = Pick<ProjectService, "saveGraph">;

let activeUnsubscribe: (() => void) | null = null;
let activeCancelPending: (() => void) | null = null;
let activeSyncSignature: (() => void) | null = null;

export function cancelPendingAutosave(): void {
  activeCancelPending?.();
}

export function syncAutosaveSignature(): void {
  activeSyncSignature?.();
}

function computeGraphSignature(
  state: Pick<PipelineStore, "nodes" | "edges">,
): string {
  return JSON.stringify(serializeGraph(state.nodes, state.edges));
}

export function startAutosave(
  store: AutosaveStore = usePipelineStore,
  projectServiceProvider:
    | AutosaveProjectService
    | (() => AutosaveProjectService) = getProjectService,
  debounceMs = 500,
): () => void {
  if (store === usePipelineStore && activeUnsubscribe) {
    return activeUnsubscribe;
  }

  const resolveProjectService = (): AutosaveProjectService =>
    typeof projectServiceProvider === "function"
      ? projectServiceProvider()
      : projectServiceProvider;

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let lastSignature = computeGraphSignature(store.getState());

  const persistNow = () => {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const { nodes, edges } = store.getState();
    void resolveProjectService()
      .saveGraph(nodes, edges)
      .catch((error: unknown) => {
        store.setState({
          error: error instanceof Error ? error.message : String(error),
        });
      });
  };

  const unsubscribeStore = store.subscribe((state) => {
    const nextSignature = computeGraphSignature(state);
    if (nextSignature === lastSignature) {
      return;
    }
    lastSignature = nextSignature;

    if (saveTimer !== null) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persistNow();
    }, debounceMs);
  });

  const handlePageHide = () => {
    if (saveTimer !== null) {
      persistNow();
    }
  };

  const handleVisibilityChange = () => {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "hidden" &&
      saveTimer !== null
    ) {
      persistNow();
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", handlePageHide);
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  const cancelPending = () => {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  };

  const syncSignature = () => {
    cancelPending();
    lastSignature = computeGraphSignature(store.getState());
  };

  const stop = () => {
    unsubscribeStore();
    cancelPending();
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", handlePageHide);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
    if (store === usePipelineStore && activeUnsubscribe === stop) {
      activeUnsubscribe = null;
      activeCancelPending = null;
      activeSyncSignature = null;
    }
  };

  if (store === usePipelineStore) {
    activeUnsubscribe = stop;
    activeCancelPending = cancelPending;
    activeSyncSignature = syncSignature;
  }

  return stop;
}
