import { create } from "zustand";

export type AppView = "pipeline" | "ontology";

interface UiStore {
  activeView: AppView;
  setActiveView: (view: AppView) => void;
}

export const useUiStore = create<UiStore>((set) => ({
  activeView: "pipeline",
  setActiveView: (activeView) => set({ activeView }),
}));

export default useUiStore;
