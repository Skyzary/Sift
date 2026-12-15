import {
  BaseEdge,
  getBezierPath,
  type EdgeProps,
} from "@xyflow/react";

export function SignalEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style,
  markerEnd,
  selected,
}: EdgeProps) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const signalColor = selected
    ? "var(--color-accent-hover)"
    : "var(--color-accent)";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          ...style,
          strokeWidth: selected ? 2.2 : 1.6,
          stroke: selected ? "var(--color-accent)" : undefined,
        }}
      />
      <circle
        r={5}
        fill={signalColor}
        opacity={0.28}
        pointerEvents="none"
      >
        <animateMotion dur="2s" repeatCount="indefinite" path={edgePath} />
      </circle>
      <circle
        r={2.8}
        fill={signalColor}
        pointerEvents="none"
      >
        <animateMotion dur="2s" repeatCount="indefinite" path={edgePath} />
      </circle>
    </>
  );
}
