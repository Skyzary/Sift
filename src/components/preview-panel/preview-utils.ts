const NUMERIC_TYPE_RE =
  /^(TINYINT|SMALLINT|INTEGER|INT|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT|FLOAT|DOUBLE|REAL|DECIMAL|NUMERIC)/i;

export function parseEditedCellValue(raw: string, columnType: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.toUpperCase() === "NULL") {
    return null;
  }
  if (/^BOOL/i.test(columnType.trim())) {
    const lower = trimmed.toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
  }
  if (NUMERIC_TYPE_RE.test(columnType.trim())) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return num;
    }
  }
  return raw;
}

export function formatCellValue(value: unknown): {
  text: string;
  isNull: boolean;
} {
  if (value === null || value === undefined) {
    return { text: "NULL", isNull: true };
  }
  if (typeof value === "object") {
    try {
      return {
        text: JSON.stringify(value, (_, v: unknown) =>
          typeof v === "bigint" ? v.toString() : v,
        ),
        isNull: false,
      };
    } catch {
      return { text: String(value), isNull: false };
    }
  }
  return { text: String(value), isNull: false };
}
