export interface LayoutNode {
  id: string;
  position: { x: number; y: number };
}

export interface LayoutEdge {
  source: string;
  target: string;
}

export interface LayoutOptions {
  horizontalGap?: number;
  verticalGap?: number;
  startX?: number;
  startY?: number;
}

/**
 * Раскладывает DAG слева направо по слоям с центрированием по вертикали
 * и сортировкой по средней позиции родителей (уменьшение пересечений рёбер).
 */
export function computeLayeredLayout<N extends LayoutNode>(
  nodes: N[],
  edges: LayoutEdge[],
  opts: LayoutOptions = {},
): N[] {
  if (nodes.length === 0) {
    return nodes;
  }

  const horizontalGap = opts.horizontalGap ?? 280;
  const verticalGap = opts.verticalGap ?? 140;
  const startX = opts.startX ?? 60;
  const startY = opts.startY ?? 60;

  const nodeIds = new Set(nodes.map((n) => n.id));
  const parentsMap = new Map<string, string[]>();
  const childrenMap = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const n of nodes) {
    parentsMap.set(n.id, []);
    childrenMap.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) {
      continue;
    }
    parentsMap.get(e.target)!.push(e.source);
    childrenMap.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Алгоритм Кана для назначения слоёв (устойчив к циклам)
  const layerMap = new Map<string, number>();
  const queue: string[] = [];

  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      layerMap.set(n.id, 0);
      queue.push(n.id);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const id = queue[head++];
    const currentLayer = layerMap.get(id) ?? 0;

    for (const childId of childrenMap.get(id) ?? []) {
      const nextLayer = Math.max(layerMap.get(childId) ?? 0, currentLayer + 1);
      layerMap.set(childId, nextLayer);
      const nextDeg = (inDegree.get(childId) ?? 1) - 1;
      inDegree.set(childId, nextDeg);
      if (nextDeg === 0) {
        queue.push(childId);
      }
    }
  }

  // Если остались узлы в циклах, помещаем их в слой 0
  for (const n of nodes) {
    if (!layerMap.has(n.id)) {
      layerMap.set(n.id, 0);
    }
  }

  const layers = new Map<number, N[]>();
  for (const n of nodes) {
    const layer = layerMap.get(n.id) ?? 0;
    const list = layers.get(layer) ?? [];
    list.push(n);
    layers.set(layer, list);
  }

  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b);
  const maxRows = Math.max(
    1,
    ...sortedLayerKeys.map((k) => layers.get(k)!.length),
  );
  const totalHeight = (maxRows - 1) * verticalGap;

  const yById = new Map<string, number>();
  const posById = new Map<string, { x: number; y: number }>();

  for (const layerKey of sortedLayerKeys) {
    const group = layers.get(layerKey)!;

    if (layerKey > 0) {
      group.sort((a, b) => {
        const avgY = (id: string) => {
          const parents = parentsMap.get(id) ?? [];
          const ys = parents
            .map((p) => yById.get(p))
            .filter((v): v is number => v !== undefined);
          if (ys.length === 0) return Number.MAX_SAFE_INTEGER;
          return ys.reduce((sum, v) => sum + v, 0) / ys.length;
        };
        return avgY(a.id) - avgY(b.id);
      });
    }

    const groupHeight = (group.length - 1) * verticalGap;
    const offsetY = startY + (totalHeight - groupHeight) / 2;

    group.forEach((node, rowIndex) => {
      const x = startX + layerKey * horizontalGap;
      const y = Math.round(offsetY + rowIndex * verticalGap);
      yById.set(node.id, y);
      posById.set(node.id, { x, y });
    });
  }

  return nodes.map((node) => ({
    ...node,
    position: posById.get(node.id) ?? node.position,
  }));
}
