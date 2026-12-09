import { projectService } from "@/services";
import { usePipelineStore } from "./use-pipline-store";

let started = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function startAutosave(): void {
  if (started) {
    return;
  }
  started = true;

  let prevNodes = usePipelineStore.getState().nodes;
  let prevEdges = usePipelineStore.getState().edges;

  usePipelineStore.subscribe((state) => {
    if (state.nodes === prevNodes && state.edges === prevEdges) {
      return;
    }
    prevNodes = state.nodes;
    prevEdges = state.edges;

    if (saveTimer) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const { nodes, edges } = usePipelineStore.getState();
      void projectService.saveGraph(nodes, edges);
    }, 500);
  });
}
