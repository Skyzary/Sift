export const CHART_PALETTE = [
  "#0369a1",
  "#0ea5e9",
  "#14b8a6",
  "#16a34a",
  "#d97706",
  "#e11d48",
  "#7c3aed",
  "#64748b",
] as const;

export const CARTESIAN_WIDTH = 640;
export const CARTESIAN_HEIGHT = 210;
export const CARTESIAN_PAD = { top: 14, right: 16, bottom: 42, left: 48 } as const;
export const Y_AXIS_TICKS = [0, 0.25, 0.5, 0.75, 1] as const;

export function truncateLabel(text: string, maxLen = 14): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

export function describeSlice(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}
