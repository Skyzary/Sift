export type SortDirection = "asc" | "desc";

export interface TableSortRule {
  column: string;
  direction: SortDirection;
}

function compareCellValues(a: unknown, b: unknown): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;

  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }
  if (typeof a === "bigint" && typeof b === "bigint") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (
    (typeof a === "number" || typeof a === "bigint") &&
    (typeof b === "number" || typeof b === "bigint")
  ) {
    const na = Number(a);
    const nb = Number(b);
    if (Number.isFinite(na) && Number.isFinite(nb)) {
      return na - nb;
    }
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return Number(a) - Number(b);
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() - b.getTime();
  }

  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export function sortTableRows(
  rows: Record<string, unknown>[],
  rules: TableSortRule[],
): Record<string, unknown>[] {
  if (rules.length === 0 || rows.length <= 1) {
    return rows;
  }

  return [...rows].sort((rowA, rowB) => {
    for (const rule of rules) {
      const a = rowA[rule.column];
      const b = rowB[rule.column];
      const aNull = a === null || a === undefined;
      const bNull = b === null || b === undefined;

      // NULL всегда в конце независимо от направления
      if (aNull && bNull) continue;
      if (aNull) return 1;
      if (bNull) return -1;

      const cmp = compareCellValues(a, b);
      if (cmp !== 0) {
        return rule.direction === "asc" ? cmp : -cmp;
      }
    }
    return 0;
  });
}

export function toggleColumnSort(
  rules: TableSortRule[],
  column: string,
  multi: boolean,
): TableSortRule[] {
  const existingIndex = rules.findIndex((r) => r.column === column);

  if (!multi) {
    if (existingIndex === -1 || rules.length > 1) {
      return [{ column, direction: "asc" }];
    }
    const current = rules[existingIndex];
    if (current.direction === "asc") {
      return [{ column, direction: "desc" }];
    }
    return [];
  }

  if (existingIndex === -1) {
    return [...rules, { column, direction: "asc" }];
  }
  const current = rules[existingIndex];
  if (current.direction === "asc") {
    return rules.map((r, i) =>
      i === existingIndex ? { ...r, direction: "desc" } : r,
    );
  }
  return rules.filter((_, i) => i !== existingIndex);
}
