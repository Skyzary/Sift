export function escapeSqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function escapeIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function formatSqlValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return "''";
  }
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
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
