import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";
import { getNodeDefinition } from "@/engine/nodes";
import type { NodeKind } from "@/engine/types";

export interface DslCompletionContextData {
  nodeRefs: { name: string; kind: NodeKind }[];
  columns: string[];
  templateNames?: string[];
}

const DSL_KIND_TO_ENGINE_KIND: Record<string, NodeKind> = {
  source: "source",
  select: "select",
  cast: "cast",
  filter: "filter",
  formula: "formula",
  clean: "clean",
  deduplicate: "deduplicate",
  aggregate: "aggregate",
  join: "join",
  union: "union",
  fuzzy: "fuzzy",
  window: "window",
  pivot: "pivot",
  unpivot: "unpivot",
  json: "json",
  timeseries: "timeseries",
  geo: "geo",
  health_check: "healthCheck",
  custom_sql: "customSql",
  custom_js: "customJs",
  object_type: "objectType",
  link_type: "linkType",
};

const NODE_KIND_COMPLETIONS: Completion[] = [
  {
    label: "source",
    type: "keyword",
    detail: "Источник данных",
    apply: 'source "name" is "file.csv"',
  },
  {
    label: "select",
    type: "keyword",
    detail: "Выбор / переименование колонок",
    apply: 'select "node" {\n  keep: \n}',
  },
  {
    label: "cast",
    type: "keyword",
    detail: "Приведение типов",
    apply: 'cast "node" {\n  column: DOUBLE\n}',
  },
  {
    label: "filter",
    type: "keyword",
    detail: "Фильтрация строк",
    apply: 'filter "node" {\n  column is ""\n}',
  },
  {
    label: "formula",
    type: "keyword",
    detail: "Вычисляемые поля",
    apply: 'formula "node" {\n  field: \n}',
  },
  {
    label: "clean",
    type: "keyword",
    detail: "Очистка текста",
    apply: 'clean "node" {\n  column: trim\n}',
  },
  {
    label: "deduplicate",
    type: "keyword",
    detail: "Удаление дубликатов",
    apply: 'deduplicate "node" {\n  by: \n}',
  },
  {
    label: "aggregate",
    type: "keyword",
    detail: "Группировка и агрегация",
    apply: 'aggregate "node" {\n  by: \n  total: COUNT(*)\n}',
  },
  {
    label: "join",
    type: "keyword",
    detail: "Соединение потоков",
    apply: 'join "node" {\n  type: LEFT\n  on: id is id\n}',
  },
  {
    label: "union",
    type: "keyword",
    detail: "Объединение таблиц",
    apply: 'union "node" {\n  distinct: false\n}',
  },
  {
    label: "fuzzy",
    type: "keyword",
    detail: "Нечёткое сопоставление",
    apply:
      'fuzzy "node" {\n  on: left_col ~= right_col\n  algo: jaro_winkler\n  threshold: 0.85\n}',
  },
  {
    label: "window",
    type: "keyword",
    detail: "Оконные функции",
    apply: 'window "node" {\n  partition: \n  order: \n  rn: ROW_NUMBER()\n}',
  },
  {
    label: "pivot",
    type: "keyword",
    detail: "Разворачивание столбцов",
    apply: 'pivot "node" {\n  on: \n  value: \n  agg: SUM\n}',
  },
  {
    label: "unpivot",
    type: "keyword",
    detail: "Сворачивание столбцов",
    apply:
      'unpivot "node" {\n  columns: \n  name: "name"\n  value: "value"\n}',
  },
  {
    label: "json",
    type: "keyword",
    detail: "JSON / Struct операции",
    apply: 'json "node" {\n  field: extract(payload, "$.key")\n}',
  },
  {
    label: "timeseries",
    type: "keyword",
    detail: "Временные ряды",
    apply:
      'timeseries "node" {\n  op: resample\n  time: \n  values: \n  interval: "1 hour"\n}',
  },
  {
    label: "geo",
    type: "keyword",
    detail: "Гео-вычисления",
    apply:
      'geo "node" {\n  op: radius_filter\n  lat: latitude\n  lon: longitude\n  ref: (52.52, 13.405)\n  radius: 50\n}',
  },
  {
    label: "health_check",
    type: "keyword",
    detail: "Проверка качества данных",
    apply: 'health_check "node" {\n  id is not null\n}',
  },
  {
    label: "custom_sql",
    type: "keyword",
    detail: "Произвольный SQL",
    apply: 'custom_sql "node" {\n  """\n  SELECT * FROM {{input}}\n  """\n}',
  },
  {
    label: "custom_js",
    type: "keyword",
    detail: "Произвольный JS",
    apply:
      'custom_js "node" {\n  """\n  return rows;\n  """\n}',
  },
  {
    label: "object_type",
    type: "keyword",
    detail: "Тип объекта онтологии",
    apply: 'object_type "Entity" {\n  pk: id\n  title: name\n}',
  },
  {
    label: "link_type",
    type: "keyword",
    detail: "Тип связи M:N онтологии",
    apply:
      'link_type "rel" {\n  from: "A".a_id\n  to: "B".b_id\n}',
  },
  {
    label: "define",
    type: "keyword",
    detail: "Объявление кастомной ноды",
    apply:
      'define my_filter(min_amount = 100) {\n  filter "step" {\n    amount >= $min_amount\n  }\n}',
  },
  {
    label: "use",
    type: "keyword",
    detail: "Использование кастомной ноды",
    apply: 'use my_filter "node" {\n  min_amount: 500\n}',
  },
];

const KEYWORD_COMPLETIONS: Completion[] = [
  ...[
    "keep",
    "drop",
    "rename",
    "by",
    "order",
    "type",
    "on",
    "suffix",
    "distinct",
    "algo",
    "threshold",
    "best_only",
    "partition",
    "value",
    "agg",
    "columns",
    "name",
    "cast_varchar",
    "op",
    "time",
    "values",
    "interval",
    "window",
    "lat",
    "lon",
    "ref",
    "radius",
    "alias",
    "bbox",
    "pk",
    "title",
    "properties",
    "link",
    "from",
    "color",
    "to",
    "to be",
    "to be not",
    "to be null",
    "to be not null",
    "is",
    "is not",
    "is null",
    "is not null",
    "and",
    "or",
    "like",
    "ilike",
    "unique",
    "matches",
    "between",
    "at least",
    "at most",
    "one of",
    "true",
    "false",
  ].map(
    (label): Completion => ({
      label,
      type: "keyword",
    }),
  ),
  ...[
    "VARCHAR",
    "BIGINT",
    "DOUBLE",
    "DATE",
    "TIMESTAMP",
    "BOOLEAN",
    "INNER",
    "LEFT",
    "RIGHT",
    "FULL",
    "SEMI",
    "ANTI",
    "ASC",
    "DESC",
    "jaro_winkler",
    "levenshtein",
    "resample",
    "moving_average",
    "delta",
    "fill_forward",
    "distance",
    "radius_filter",
    "bbox_filter",
    "blue",
    "purple",
    "green",
    "amber",
    "pink",
    "red",
  ].map(
    (label): Completion => ({
      label,
      type: "type",
    }),
  ),
  ...[
    "SUM",
    "AVG",
    "MIN",
    "MAX",
    "COUNT",
    "COUNT_DISTINCT",
    "LIST",
    "ROW_NUMBER",
    "RANK",
    "DENSE_RANK",
    "LAG",
    "LEAD",
    "CUMULATIVE_SUM",
    "MOVING_AVG",
    "trim",
    "collapse_spaces",
    "lower",
    "upper",
    "title",
    "coalesce",
    "extract",
    "unnest",
    "flatten",
  ].map(
    (label): Completion => ({
      label,
      type: "function",
    }),
  ),
];

function extractDeclaredNodesFromText(
  text: string,
): { name: string; kind: NodeKind }[] {
  const results: { name: string; kind: NodeKind }[] = [];
  const seen = new Set<string>();
  const regex =
    /^\s*(source|select|cast|filter|formula|clean|deduplicate|aggregate|join|union|fuzzy|window|pivot|unpivot|json|timeseries|geo|health_check|custom_sql|custom_js|object_type|link_type)\s+(?:"([^"]+)"|([A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*))/gm;

  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    const kind = DSL_KIND_TO_ENGINE_KIND[match[1].toLowerCase()];
    const name = match[2] ?? match[3];
    if (kind && name && !seen.has(name)) {
      seen.add(name);
      results.push({ name, kind });
    }
    match = regex.exec(text);
  }

  const useRegex =
    /^\s*use\s+(?:"[^"]+"|[A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*)\s+(?:"([^"]+)"|([A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*))/gm;
  let useMatch: RegExpExecArray | null = useRegex.exec(text);
  while (useMatch !== null) {
    const name = useMatch[1] ?? useMatch[2];
    if (name && !seen.has(name)) {
      seen.add(name);
      results.push({ name, kind: "customNode" });
    }
    useMatch = useRegex.exec(text);
  }

  return results;
}

function extractDefinedTemplatesFromText(text: string): string[] {
  const names = new Set<string>();
  const regex =
    /^\s*define\s+(?:"([^"]+)"|([A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*))/gm;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    const name = match[1] ?? match[2];
    if (name) names.add(name);
    match = regex.exec(text);
  }
  return Array.from(names);
}

export function createSiftCompletionSource(
  getContextData: () => DslCompletionContextData,
) {
  return (context: CompletionContext): CompletionResult | null => {
    const docText = context.state.doc.toString();
    const {
      nodeRefs: storeRefs,
      columns,
      templateNames: storeTemplates = [],
    } = getContextData();

    // Merge declared nodes from current editor text + live store
    const nodeMap = new Map<string, NodeKind>();
    for (const ref of storeRefs) {
      nodeMap.set(ref.name, ref.kind);
    }
    for (const ref of extractDeclaredNodesFromText(docText)) {
      nodeMap.set(ref.name, ref.kind);
    }

    // 1. Port completion right after `"node".` or `node.`
    const portMatch = context.matchBefore(
      /(?:"([^"]+)"|([A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*))\.([A-Za-z_]*)$/,
    );
    if (portMatch) {
      const m =
        /(?:"([^"]+)"|([A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*))\.([A-Za-z_]*)$/.exec(
          portMatch.text,
        );
      if (m) {
        const refName = m[1] ?? m[2];
        const partial = m[3] ?? "";
        const kind = refName ? nodeMap.get(refName) : undefined;
        const ports = kind
          ? Array.from(
              new Set([
                ...getNodeDefinition(kind).outputs,
                ...getNodeDefinition(kind).inputs,
              ]),
            )
          : ["in", "out", "left", "right", "valid", "quarantine"];

        return {
          from: portMatch.to - partial.length,
          options: ports.map((p) => ({
            label: p,
            type: "property",
            detail: "Порт",
          })),
        };
      }
    }

    // 2. General word completion
    const word = context.matchBefore(
      /[A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*/,
    );
    if (!word && !context.explicit) {
      return null;
    }

    const from = word ? word.from : context.pos;
    const nodeCompletions: Completion[] = Array.from(nodeMap.entries()).map(
      ([name, kind]) => ({
        label: name,
        type: "variable",
        detail: getNodeDefinition(kind).title,
        apply: `"${name.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`,
      }),
    );

    const colCompletions: Completion[] = columns.map((col) => ({
      label: col,
      type: "property",
      detail: "Колонка",
    }));

    const templateSet = new Set<string>([
      ...storeTemplates,
      ...extractDefinedTemplatesFromText(docText),
    ]);
    const templateCompletions: Completion[] = Array.from(templateSet).map(
      (name) => ({
        label: name,
        type: "class",
        detail: "Кастомная нода",
      }),
    );

    return {
      from,
      options: [
        ...NODE_KIND_COMPLETIONS,
        ...templateCompletions,
        ...nodeCompletions,
        ...colCompletions,
        ...KEYWORD_COMPLETIONS,
      ],
    };
  };
}
