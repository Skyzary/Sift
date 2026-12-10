export interface HighlightSegment {
  text: string;
  match: boolean;
}

function cellToSearchString(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value, (_, v: unknown) =>
        typeof v === "bigint" ? v.toString() : v,
      );
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export function filterTableRows(
  rows: Record<string, unknown>[],
  columns: string[],
  query: string,
): Record<string, unknown>[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return rows;
  }

  return rows.filter((row) =>
    columns.some((col) =>
      cellToSearchString(row[col]).toLowerCase().includes(needle),
    ),
  );
}

export function splitHighlightSegments(
  text: string,
  query: string,
): HighlightSegment[] {
  const needle = query.trim();
  if (!needle || !text) {
    return [{ text, match: false }];
  }

  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const segments: HighlightSegment[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const idx = lowerText.indexOf(lowerNeedle, cursor);
    if (idx === -1) {
      segments.push({ text: text.slice(cursor), match: false });
      break;
    }
    if (idx > cursor) {
      segments.push({ text: text.slice(cursor, idx), match: false });
    }
    segments.push({
      text: text.slice(idx, idx + needle.length),
      match: true,
    });
    cursor = idx + needle.length;
  }

  return segments;
}
