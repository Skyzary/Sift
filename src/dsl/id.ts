const SIMPLE_ASCII_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

const CYRILLIC_MAP: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function transliterateSlug(name: string): string {
  let out = "";
  for (const ch of name.toLowerCase()) {
    if (CYRILLIC_MAP[ch] !== undefined) {
      out += CYRILLIC_MAP[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      out += ch;
    } else {
      out += "_";
    }
  }
  return out
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

/**
 * Генерирует детерминированный идентификатор ноды из её имени/ссылки в DSL.
 * - Для некавыченного идентификатора (или простого ASCII-идентификатора) id совпадает с именем.
 * - Для строк с пробелами, кириллицей или спецсимволами формируется стабильный slug + FNV-1a хеш.
 */
export function resolveNodeId(name: string, quoted: boolean): string {
  if (!quoted) {
    return name;
  }
  if (SIMPLE_ASCII_IDENT.test(name)) {
    return name;
  }
  const slug = transliterateSlug(name) || "node";
  const hash = fnv1aHex(name);
  return `${slug}_${hash}`;
}

export function isSimpleIdent(value: string): boolean {
  return /^[A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*$/.test(
    value,
  );
}

export function escapeDslString(value: string): string {
  return (
    '"' +
    value
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\t/g, "\\t") +
    '"'
  );
}

export function formatColName(
  value: string,
  forbiddenBare?: ReadonlySet<string>,
): string {
  if (
    isSimpleIdent(value) &&
    (!forbiddenBare || !forbiddenBare.has(value.toLowerCase()))
  ) {
    return value;
  }
  return escapeDslString(value);
}
