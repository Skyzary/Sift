import { create } from "zustand";

export type AppView = "pipeline" | "ontology" | "files";
export type AppTheme = "light" | "dark";

const THEME_STORAGE_KEY = "sift-theme";

function getInitialTheme(): AppTheme {
  if (typeof window === "undefined") {
    return "light";
  }
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyThemeToDocument(theme: AppTheme) {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }
}

const initialTheme = getInitialTheme();
if (typeof document !== "undefined") {
  document.documentElement.dataset.theme = initialTheme;
}

interface UiStore {
  activeView: AppView;
  theme: AppTheme;
  isDslOpen: boolean;
  setActiveView: (view: AppView) => void;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
  setDslOpen: (open: boolean) => void;
  toggleDslOpen: () => void;
}

export const useUiStore = create<UiStore>((set, get) => ({
  activeView: "pipeline",
  theme: initialTheme,
  isDslOpen: false,
  setActiveView: (activeView) => set({ activeView }),
  setTheme: (theme) => {
    applyThemeToDocument(theme);
    set({ theme });
  },
  toggleTheme: () => {
    const next: AppTheme = get().theme === "dark" ? "light" : "dark";
    applyThemeToDocument(next);
    set({ theme: next });
  },
  setDslOpen: (isDslOpen) => set({ isDslOpen }),
  toggleDslOpen: () => set((state) => ({ isDslOpen: !state.isDslOpen })),
}));

export default useUiStore;
