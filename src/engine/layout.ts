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
 * Раскладывает граф слева направо по слоям с центрированием по вертикали
 * и сортировкой по средней позиции родителей (уменьшение пересечений рёбер).
 * Циклы разрываются удалением обратных рёбер (DFS) перед назначением слоёв.
 */
export function computeLayeredLayout<N extends LayoutNode>(
  nodes: readonly N[],
  edges: readonly LayoutEdge[],
  opts: LayoutOptions = {},
): N[] {
  if (nodes.length === 0) {
    return nodes as N[];
  }

  const horizontalGap = opts.horizontalGap ?? 280;
  const verticalGap = opts.verticalGap ?? 140;
  const startX = opts.startX ?? 60;
  const startY = opts.startY ?? 60;

  const nodeIds = new Set(nodes.map((n) => n.id));
  const rawChildren = new Map<string, string[]>();
  for (const n of nodes) {
    rawChildren.set(n.id, []);
  }

  // Дедупликация параллельных рёбер и фильтрация самопетель / несуществующих узлов
  const seenEdges = new Set<string>();
  for (const e of edges) {
    if (
      !nodeIds.has(e.source) ||
      !nodeIds.has(e.target) ||
      e.source === e.target
    ) {
      continue;
    }
    const edgeKey = `${e.source}\0${e.target}`;
    if (seenEdges.has(edgeKey)) {
      continue;
    }
    seenEdges.add(edgeKey);
    rawChildren.get(e.source)!.push(e.target);
  }

  // Итеративный DFS для удаления обратных рёбер (разрыв циклов)
  // 0 = не посещён, 1 = в текущем стеке, 2 = завершён
  const visitState = new Map<string, number>();
  const parentsMap = new Map<string, string[]>();
  const childrenMap = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const n of nodes) {
    visitState.set(n.id, 0);
    parentsMap.set(n.id, []);
    childrenMap.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const n of nodes) {
    if (visitState.get(n.id) !== 0) {
      continue;
    }
    visitState.set(n.id, 1);
    const stack: Array<{ id: string; nextIdx: number }> = [
      { id: n.id, nextIdx: 0 },
    ];

    while (stack.length > 0) {
      const top = stack[stack.length - 1];
      const neighbors = rawChildren.get(top.id)!;

      if (top.nextIdx >= neighbors.length) {
        visitState.set(top.id, 2);
        stack.pop();
        continue;
      }

      const targetId = neighbors[top.nextIdx++];
      const targetState = visitState.get(targetId) ?? 0;

      if (targetState === 1) {
        // Обратное ребро — пропускаем, чтобы разорвать цикл
        continue;
      }

      childrenMap.get(top.id)!.push(targetId);
      parentsMap.get(targetId)!.push(top.id);
      inDegree.set(targetId, (inDegree.get(targetId) ?? 0) + 1);

      if (targetState === 0) {
        visitState.set(targetId, 1);
        stack.push({ id: targetId, nextIdx: 0 });
      }
    }
  }

  // Алгоритм Кана для назначения слоёв (longest-path)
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

  const layers = new Map<number, N[]>();
  for (const n of nodes) {
    const layer = layerMap.get(n.id) ?? 0;
    const list = layers.get(layer) ?? [];
    list.push(n);
    layers.set(layer, list);
  }

  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b);
  let maxRows = 1;
  for (const key of sortedLayerKeys) {
    const len = layers.get(key)!.length;
    if (len > maxRows) {
      maxRows = len;
    }
  }
  const totalHeight = (maxRows - 1) * verticalGap;

  const yById = new Map<string, number>();
  const posById = new Map<string, { x: number; y: number }>();

  for (const layerKey of sortedLayerKeys) {
    const group = layers.get(layerKey)!;

    if (layerKey > 0) {
      const avgYById = new Map<string, number>();
      for (const node of group) {
        const parents = parentsMap.get(node.id) ?? [];
        let sum = 0;
        let count = 0;
        for (const p of parents) {
          const py = yById.get(p);
          if (py !== undefined) {
            sum += py;
            count += 1;
          }
        }
        avgYById.set(
          node.id,
          count === 0 ? Number.MAX_SAFE_INTEGER : sum / count,
        );
      }
      group.sort(
        (a, b) =>
          (avgYById.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
          (avgYById.get(b.id) ?? Number.MAX_SAFE_INTEGER),
      );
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

  let changed = false;
  const result = nodes.map((node) => {
    const nextPos = posById.get(node.id);
    if (
      !nextPos ||
      (nextPos.x === node.position.x && nextPos.y === node.position.y)
    ) {
      return node;
    }
    changed = true;
    return {
      ...node,
      position: nextPos,
    };
  });

  return changed ? result : (nodes as N[]);
}
