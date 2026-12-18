export type GeminiModelId =
  | "gemini-4-hydrogen"
  | "gemini-4-neon"
  | "gemini-4-carbon"
  | "gemini-3.5-flash-lite";

export interface GeminiModelOption {
  id: GeminiModelId;
  label: string;
  description: string;
}

export const GEMINI_MODELS: readonly GeminiModelOption[] = [
  {
    id: "gemini-4-hydrogen",
    label: "Gemini 4 Hydrogen",
    description: "Быстрый и сбалансированный (рекомендуется)",
  },
  {
    id: "gemini-4-neon",
    label: "Gemini 4 Neon",
    description: "Высокая точность для сложных пайплайнов",
  },
  {
    id: "gemini-4-carbon",
    label: "Gemini 4 Carbon",
    description: "Максимальное рассуждение",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini 3.5 Flash-Lite",
    description: "Сверхбыстрый и экономичный",
  },
] as const;

export const DEFAULT_GEMINI_MODEL: GeminiModelId = "gemini-4-hydrogen";
export const DEFAULT_GEMINI_TIMEOUT_MS = 45_000;

export class GeminiTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    const seconds = Math.max(1, Math.round(timeoutMs / 1000));
    super(
      `Превышено время ожидания ответа от Gemini API (${seconds} с). Попробуйте повторить запрос или выбрать более быструю модель.`,
    );
    this.name = "TimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

export function createAbortError(): Error {
  const err = new Error("Генерация отменена пользователем");
  err.name = "AbortError";
  return err;
}

function extractErrorStatus(error: unknown): number | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }
  const obj = error as { status?: unknown; statusCode?: unknown };
  if (typeof obj.status === "number") {
    return obj.status;
  }
  if (typeof obj.statusCode === "number") {
    return obj.statusCode;
  }
  return null;
}

export function isTimeoutError(error: unknown): boolean {
  if (error instanceof GeminiTimeoutError) {
    return true;
  }
  if (
    (error instanceof DOMException || error instanceof Error) &&
    (error.name === "TimeoutError" || error.name === "RequestTimeoutError")
  ) {
    return true;
  }
  const status = extractErrorStatus(error);
  if (status === 408 || status === 504) {
    return true;
  }
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = msg.toLowerCase();
  return (
    lower.includes("timed out") ||
    lower.includes("timeout") ||
    lower.includes("etimedout") ||
    lower.includes("deadline_exceeded") ||
    lower.includes("deadline exceeded")
  );
}

export function isServiceUnavailableError(error: unknown): boolean {
  const status = extractErrorStatus(error);
  if (status === 503 || status === 529) {
    return true;
  }
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const lower = msg.toLowerCase();
  return (
    lower.includes("503") ||
    lower.includes("service unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("high demand") ||
    lower.includes("unavailable")
  );
}

export function isAbortError(error: unknown): boolean {
  if (isTimeoutError(error)) {
    return false;
  }
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

export function formatGeminiError(error: unknown): string {
  if (error instanceof GeminiTimeoutError) {
    return error.message;
  }

  if (isTimeoutError(error)) {
    return "Превышено время ожидания ответа от Gemini API. Попробуйте повторить запрос или выбрать более быструю модель.";
  }

  if (isAbortError(error)) {
    return "Генерация отменена";
  }

  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Неизвестная ошибка Gemini API";

  const status = extractErrorStatus(error);
  const lower = rawMessage.toLowerCase();

  if (isServiceUnavailableError(error)) {
    return "Сервер Gemini API временно перегружен (503 Service Unavailable). Повторите попытку через пару секунд или выберите другую модель (например, Gemini 3.5 Flash-Lite).";
  }

  if (status === 500 || status === 502) {
    return `Внутренняя ошибка сервера Gemini API (${status}). Попробуйте повторить запрос.`;
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated")
  ) {
    return "Недействительный API-ключ Gemini или недостаточно прав. Проверьте ключ в Google AI Studio.";
  }

  if (
    status === 429 ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("resource_exhausted")
  ) {
    return "Превышен лимит запросов или квота Gemini API (429). Попробуйте позже или выберите другую модель.";
  }

  if (
    status === 404 ||
    lower.includes("not found") ||
    lower.includes("model is not found")
  ) {
    return `Выбранная модель недоступна для этого ключа: ${rawMessage}`;
  }

  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network")
  ) {
    return "Не удалось связаться с Gemini API. Проверьте подключение к интернету.";
  }

  return rawMessage;
}
