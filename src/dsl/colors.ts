export const NODE_COLOR_PRESETS: Readonly<Record<string, string>> = {
  blue: "#38bdf8",
  sky: "#38bdf8",
  cyan: "#38bdf8",
  purple: "#8b5cf6",
  violet: "#8b5cf6",
  green: "#10b981",
  emerald: "#10b981",
  amber: "#f59e0b",
  yellow: "#f59e0b",
  orange: "#f59e0b",
  pink: "#ec4899",
  rose: "#ec4899",
  red: "#ef4444",
};

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export function resolveDslColor(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (HEX_COLOR_PATTERN.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  const preset = NODE_COLOR_PRESETS[trimmed.toLowerCase()];
  if (preset) {
    return preset;
  }
  return null;
}

export const COLOR_PRESET_NAMES = Object.keys(NODE_COLOR_PRESETS);
