import * as XLSX from "xlsx";

export function isXlsxFile(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(".xlsx");
}

function toCsvFileName(fileName: string): string {
  return fileName.replace(/\.xlsx$/i, ".csv");
}

function normalizeCellValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "bigint") {
    if (value >= Number.MIN_SAFE_INTEGER && value <= Number.MAX_SAFE_INTEGER) {
      return Number(value);
    }
    return value.toString();
  }
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === "object") {
    return JSON.stringify(value, (_k, v) =>
      typeof v === "bigint" ? v.toString() : v,
    );
  }
  return value;
}

export async function xlsxToCsvFile(file: File): Promise<File> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error(`Файл "${file.name}" не содержит листов`);
  }
  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    throw new Error(`Не удалось прочитать лист "${firstSheetName}" из "${file.name}"`);
  }
  const csv = XLSX.utils.sheet_to_csv(sheet, { dateNF: "yyyy-mm-dd" });
  return new File([csv], toCsvFileName(file.name), {
    type: "text/csv;charset=utf-8",
  });
}

export function rowsToXlsxBuffer(
  rows: Record<string, unknown>[],
  sheetName = "Result",
): Uint8Array<ArrayBuffer> {
  const normalizedRows = rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      out[key] = normalizeCellValue(value);
    }
    return out;
  });

  const worksheet = XLSX.utils.json_to_sheet(normalizedRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  const arrayBuffer = XLSX.write(workbook, {
    type: "array",
    bookType: "xlsx",
  }) as ArrayBuffer;
  return new Uint8Array(arrayBuffer);
}
