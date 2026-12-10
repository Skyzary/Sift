export function escapeSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function escapeIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

const STRING_TYPE_PATTERN = /^(VARCHAR|CHAR|TEXT|STRING|UUID|BPCHAR)/i;
const NUMERIC_LITERAL_PATTERN = /^-?\d+(\.\d+)?$/;

export function isStringColumnType(columnType?: string): boolean {
  return columnType ? STRING_TYPE_PATTERN.test(columnType.trim()) : false;
}

export function isNumericOrBooleanLiteral(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return false;
  }
  return (
    NUMERIC_LITERAL_PATTERN.test(trimmed) ||
    trimmed.toLowerCase() === "true" ||
    trimmed.toLowerCase() === "false"
  );
}

export function formatSqlValue(raw: string, columnType?: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return "''";
  }
  if (isStringColumnType(columnType)) {
    return escapeSqlString(raw);
  }
  if (NUMERIC_LITERAL_PATTERN.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.toLowerCase() === "true" || trimmed.toLowerCase() === "false") {
    return trimmed.toUpperCase();
  }
  return escapeSqlString(raw);
}

export function makeUniqueColumnName(
  base: string,
  usedLower: Set<string>,
  suffix = "",
): string {
  const initial = `${base}${suffix}`;
  if (!usedLower.has(initial.toLowerCase())) {
    usedLower.add(initial.toLowerCase());
    return initial;
  }
  let counter = 2;
  let candidate = `${initial}_${counter}`;
  while (usedLower.has(candidate.toLowerCase())) {
    counter += 1;
    candidate = `${initial}_${counter}`;
  }
  usedLower.add(candidate.toLowerCase());
  return candidate;
}

export function buildRightSelects(
  leftCols: string[],
  rightCols: string[],
  rightSuffix: string,
  extraReserved: string[] = [],
): { selects: string[]; usedLower: Set<string> } {
  const suffix = rightSuffix.trim() || "_right";
  const usedLower = new Set(
    [...leftCols, ...extraReserved].map((c) => c.toLowerCase()),
  );
  const needsAlias = new Set<number>();

  rightCols.forEach((col, idx) => {
    const lower = col.toLowerCase();
    if (usedLower.has(lower)) {
      needsAlias.add(idx);
    } else {
      usedLower.add(lower);
    }
  });

  const selects =
    rightCols.length > 0
      ? rightCols.map((col, idx) => {
          const id = escapeIdentifier(col);
          if (!needsAlias.has(idx)) {
            return `r.${id}`;
          }
          const alias = makeUniqueColumnName(col, usedLower, suffix);
          return `r.${id} AS ${escapeIdentifier(alias)}`;
        })
      : ["r.*"];

  return { selects, usedLower };
}

const CTE_SUFFIXES = ["a", "b", "c", "d", "e", "f", "g", "h"];

/**
 * Строит цепочку последовательных CTE, завершающуюся финальным именем `cteName`.
 */
export function chain(
  cteName: string,
  initialParent: string,
  bodies: ((prevCte: string) => string)[],
): { ctes: { name: string; sql: string }[]; lastCte: string } {
  if (bodies.length === 0) {
    return {
      ctes: [{ name: cteName, sql: `SELECT * FROM ${initialParent}` }],
      lastCte: cteName,
    };
  }

  const ctes: { name: string; sql: string }[] = [];
  let prev = initialParent;

  bodies.forEach((buildBody, index) => {
    const isLast = index === bodies.length - 1;
    const suffix = CTE_SUFFIXES[index] ?? String(index);
    const name = isLast ? cteName : `${cteName}_${suffix}`;
    ctes.push({ name, sql: buildBody(prev) });
    prev = name;
  });

  return { ctes, lastCte: prev };
}
