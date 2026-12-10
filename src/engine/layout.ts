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
  maxPerColumn?: number;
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
  const maxPerColumn = Math.max(
    1,
    Math.floor(Number.isFinite(opts.maxPerColumn) ? opts.maxPerColumn! : 6),
  );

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
    const len = Math.min(layers.get(key)!.length, maxPerColumn);
    if (len > maxRows) {
      maxRows = len;
    }
  }
  const totalHeight = (maxRows - 1) * verticalGap;

  const yById = new Map<string, number>();
  const posById = new Map<string, { x: number; y: number }>();
  let xCursor = startX;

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

    const subCols = Math.ceil(group.length / maxPerColumn);
    const rowsInLayer = Math.min(group.length, maxPerColumn);
    const groupHeight = (rowsInLayer - 1) * verticalGap;
    const offsetY = startY + (totalHeight - groupHeight) / 2;

    group.forEach((node, idx) => {
      const subCol = Math.floor(idx / maxPerColumn);
      const rowIndex = idx % maxPerColumn;
      const x = xCursor + subCol * horizontalGap;
      const y = Math.round(offsetY + rowIndex * verticalGap);
      yById.set(node.id, y);
      posById.set(node.id, { x, y });
    });

    xCursor += subCols * horizontalGap;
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

export interface RadialLayoutOptions {
  centerX?: number;
  centerY?: number;
  ringGap?: number;
  arcSpacing?: number;
}

/**
 * Радиальная (концентрическая) раскладка для графа онтологии:
 * центральный хаб в середине, соседи по BFS-кольцам с сортировкой по углу родителя.
 */
export function computeRadialLayout<N extends LayoutNode>(
  nodes: readonly N[],
  edges: readonly LayoutEdge[],
  opts: RadialLayoutOptions = {},
): N[] {
  if (nodes.length === 0) {
    return nodes as N[];
  }

  const centerX = opts.centerX ?? 400;
  const centerY = opts.centerY ?? 300;
  const ringGap =
    Number.isFinite(opts.ringGap) && opts.ringGap! > 0 ? opts.ringGap! : 260;
  const arcSpacing =
    Number.isFinite(opts.arcSpacing) && opts.arcSpacing! > 0
      ? opts.arcSpacing!
      : 220;

  const nodeIds = new Set(nodes.map((n) => n.id));
  const adj = new Map<string, Set<string>>();
  for (const n of nodes) {
    adj.set(n.id, new Set());
  }
  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) {
      continue;
    }
    adj.get(e.source)!.add(e.target);
    adj.get(e.target)!.add(e.source);
  }

  // Выбираем узел с максимальной степенью связности как центр
  let rootId = nodes[0].id;
  let maxDeg = -1;
  for (const n of nodes) {
    const deg = adj.get(n.id)?.size ?? 0;
    if (deg > maxDeg) {
      maxDeg = deg;
      rootId = n.id;
    }
  }

  // BFS по неориентированному графу для разбиения на кольца
  const depthMap = new Map<string, number>([[rootId, 0]]);
  const parentMap = new Map<string, string>();
  const queue: string[] = [rootId];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    const currDepth = depthMap.get(curr) ?? 0;
    for (const next of adj.get(curr) ?? []) {
      if (!depthMap.has(next)) {
        depthMap.set(next, currDepth + 1);
        parentMap.set(next, curr);
        queue.push(next);
      }
    }
  }

  // Отдельные несвязанные компоненты — на внешнее кольцо
  const maxConnectedDepth = Math.max(0, ...depthMap.values());
  for (const n of nodes) {
    if (!depthMap.has(n.id)) {
      depthMap.set(n.id, maxConnectedDepth + 1);
    }
  }

  const rings = new Map<number, N[]>();
  for (const n of nodes) {
    const d = depthMap.get(n.id) ?? 0;
    const list = rings.get(d) ?? [];
    list.push(n);
    rings.set(d, list);
  }

  const angleById = new Map<string, number>();
  const posById = new Map<string, { x: number; y: number }>();
  let currentRadius = 0;

  const sortedRings = Array.from(rings.keys()).sort((a, b) => a - b);
  for (const ringDepth of sortedRings) {
    const group = rings.get(ringDepth)!;
    if (ringDepth === 0) {
      for (const n of group) {
        angleById.set(n.id, 0);
        posById.set(n.id, {
          x: Math.round(centerX),
          y: Math.round(centerY),
        });
      }
      continue;
    }

    // Сортируем кольцо по углу родителя, чтобы рёбра не перекрещивались
    group.sort((a, b) => {
      const pa = parentMap.get(a.id);
      const pb = parentMap.get(b.id);
      const angA = pa ? (angleById.get(pa) ?? 0) : 0;
      const angB = pb ? (angleById.get(pb) ?? 0) : 0;
      return angA - angB;
    });

    const minRadiusForCount = (group.length * arcSpacing) / (2 * Math.PI);
    currentRadius = Math.max(currentRadius + ringGap, minRadiusForCount);

    group.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / group.length - Math.PI / 2;
      angleById.set(n.id, angle);
      posById.set(n.id, {
        x: Math.round(centerX + currentRadius * Math.cos(angle)),
        y: Math.round(centerY + currentRadius * Math.sin(angle)),
      });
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
