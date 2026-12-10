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
