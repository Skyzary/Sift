import { create } from "zustand";
import {
  DEFAULT_GEMINI_MODEL,
  GEMINI_MODELS,
  type GeminiModelId,
} from "@/services/gemini-dsl-service";

export type KeyStorageMode = "local" | "session";

const API_KEY_STORAGE_KEY = "sift-gemini-api-key";
const STORAGE_MODE_KEY = "sift-gemini-key-storage";
const MODEL_STORAGE_KEY = "sift-gemini-model";

const VALID_MODELS = new Set<string>(GEMINI_MODELS.map((m) => m.id));

function safeGet(storage: Storage | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(
  storage: Storage | undefined,
  key: string,
  value: string,
): void {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // Ignore storage access errors (e.g., private browsing quota)
  }
}

function safeRemove(storage: Storage | undefined, key: string): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

function loadInitialState(): {
  apiKey: string;
  storageMode: KeyStorageMode;
  model: GeminiModelId;
} {
  if (typeof window === "undefined") {
    return {
      apiKey: "",
      storageMode: "local",
      model: DEFAULT_GEMINI_MODEL,
    };
  }

  const savedMode = safeGet(window.localStorage, STORAGE_MODE_KEY);
  const storageMode: KeyStorageMode =
    savedMode === "session" ? "session" : "local";

  const localKey = safeGet(window.localStorage, API_KEY_STORAGE_KEY);
  const sessionKey = safeGet(window.sessionStorage, API_KEY_STORAGE_KEY);
  const apiKey =
    storageMode === "session"
      ? (sessionKey ?? localKey ?? "")
      : (localKey ?? sessionKey ?? "");

  const savedModel = safeGet(window.localStorage, MODEL_STORAGE_KEY);
  const model: GeminiModelId =
    savedModel && VALID_MODELS.has(savedModel)
      ? (savedModel as GeminiModelId)
      : DEFAULT_GEMINI_MODEL;

  return { apiKey, storageMode, model };
}

function persistKey(apiKey: string, mode: KeyStorageMode): void {
  if (typeof window === "undefined") return;
  const trimmed = apiKey.trim();
  safeSet(window.localStorage, STORAGE_MODE_KEY, mode);
  if (!trimmed) {
    safeRemove(window.localStorage, API_KEY_STORAGE_KEY);
    safeRemove(window.sessionStorage, API_KEY_STORAGE_KEY);
    return;
  }
  if (mode === "local") {
    safeSet(window.localStorage, API_KEY_STORAGE_KEY, trimmed);
    safeRemove(window.sessionStorage, API_KEY_STORAGE_KEY);
  } else {
    safeSet(window.sessionStorage, API_KEY_STORAGE_KEY, trimmed);
    safeRemove(window.localStorage, API_KEY_STORAGE_KEY);
  }
}

const initial = loadInitialState();

interface AiStore {
  apiKey: string;
  storageMode: KeyStorageMode;
  model: GeminiModelId;
  setApiKey: (apiKey: string, mode?: KeyStorageMode) => void;
  clearApiKey: () => void;
  setStorageMode: (mode: KeyStorageMode) => void;
  setModel: (model: GeminiModelId) => void;
}

export const useAiStore = create<AiStore>((set, get) => ({
  apiKey: initial.apiKey,
  storageMode: initial.storageMode,
  model: initial.model,
  setApiKey: (apiKey, mode) => {
    const nextMode = mode ?? get().storageMode;
    const trimmed = apiKey.trim();
    persistKey(trimmed, nextMode);
    set({ apiKey: trimmed, storageMode: nextMode });
  },
  clearApiKey: () => {
    const mode = get().storageMode;
    persistKey("", mode);
    set({ apiKey: "" });
  },
  setStorageMode: (mode) => {
    const currentKey = get().apiKey;
    persistKey(currentKey, mode);
    set({ storageMode: mode });
  },
  setModel: (model) => {
    if (typeof window !== "undefined") {
      safeSet(window.localStorage, MODEL_STORAGE_KEY, model);
    }
    set({ model });
  },
}));

export default useAiStore;
