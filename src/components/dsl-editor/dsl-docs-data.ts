export type DslDocCategory =
  | "basics"
  | "transforms"
  | "combine"
  | "advanced"
  | "ontology";

export interface DslDocEntry {
  id: string;
  title: string;
  keyword: string;
  category: DslDocCategory;
  description: string;
  notes?: string[];
  example: string;
  insertable?: boolean;
}

export const DSL_DOC_CATEGORIES: { id: "all" | DslDocCategory; label: string }[] =
  [
    { id: "all", label: "Все" },
    { id: "basics", label: "Основы и связи" },
    { id: "transforms", label: "Базовые" },
    { id: "combine", label: "Объединение" },
    { id: "advanced", label: "Продвинутые" },
    { id: "ontology", label: "Онтология" },
  ];

export const DSL_DOC_ENTRIES: DslDocEntry[] = [
  {
    id: "syntax-rules",
    title: "Общие правила и NodeRef",
    keyword: "syntax",
    category: "basics",
    description:
      "Инструкции разделяются переводом строки. Комментарии начинаются с //, многострочный код заключается в тройные кавычки \"\"\"...\"\"\". Имя ноды (NodeRef) можно писать без кавычек (paid_orders) или в кавычках (\"Заказы за октябрь\").",
    notes: [
      "Для идентификатора без кавычек id и label совпадают; для строки в кавычках id генерируется детерминированно.",
      "Ключевые слова (to, is, and, or, between) можно использовать как имена колонок и внутри кавычек \"...\".",
      "Цвет любой ноды задаётся через color: \"#38bdf8\", color: #10b981 или имя пресета (blue, purple, green, amber, pink, red). Для source / use: color \"#38bdf8\".",
    ],
    example: `// Комментарий
source "orders" is "orders.csv" color "#38bdf8"
filter paid_orders {
  color: green
  status is "paid"
}`,
    insertable: false,
  },
  {
    id: "edges-topology",
    title: "Связи и именованные порты",
    keyword: "to",
    category: "basics",
    description:
      "Ноды соединяются ключевым словом to. Поддерживаются цепочки и явные порты через точку: .left, .right, .valid, .quarantine.",
    notes: [
      "Если порт не указан, используется первый выходной/входной порт по умолчанию.",
      "Циклы и повторное подключение к занятому входному порту запрещены.",
    ],
    example: `"orders" to "typed_orders" to "paid_orders" to "quality"
"quality".valid to "enriched_orders"
"quality".quarantine to "bad_orders"
"customers" to "customer_orders".left
"enriched_orders" to "customer_orders".right`,
    insertable: false,
  },
  {
    id: "custom-nodes",
    title: "Кастомные ноды (define / use)",
    keyword: "define / use",
    category: "basics",
    description:
      "Объявляет переиспользуемую кастомную ноду из одной или нескольких нод с параметрами ($param) через define и подключает её в пайплайн через use. На холсте также можно сохранить любую ноду или цепочку в библиотеку через ПКМ.",
    notes: [
      "Параметры объявляются в скобках: define name(min = 100, status = \"paid\") { ... } и подставляются как $min / $status.",
      "Вызов use поддерживает блок { min: 500 }, аргументы в скобках (min = 500) или без аргументов (значения по умолчанию).",
    ],
    example: `define active_filter(min_amount = 100, target_status = "paid") {
  filter "paid" {
    status to be $target_status
    and amount >= $min_amount
  }
}

use active_filter "vip_orders" {
  min_amount: 1000
}`,
    insertable: true,
  },
  {
    id: "source",
    title: "Source — источник данных",
    keyword: "source",
    category: "basics",
    description: "Однострочное объявление источника из локального файла.",
    example: `source "customers" is "customers.csv"`,
    insertable: true,
  },
  {
    id: "select",
    title: "Select / Rename — выбор колонок",
    keyword: "select",
    category: "transforms",
    description:
      "Оставляет (keep) или исключает (drop) колонки и переименовывает их через rename.",
    notes: ["В одном блоке select можно указать либо keep, либо drop."],
    example: `select "clean_customers" {
  keep: customer_id, full_name, email, city
  rename: full_name to name, city to location
}`,
    insertable: true,
  },
  {
    id: "cast",
    title: "Cast — приведение типов",
    keyword: "cast",
    category: "transforms",
    description:
      "Преобразует типы колонок. Без ! используется TRY_CAST (безопасное приведение), с ! — строгий CAST.",
    notes: ["Доступные типы: VARCHAR, BIGINT, DOUBLE, DATE, TIMESTAMP, BOOLEAN."],
    example: `cast "typed_orders" {
  amount: DOUBLE
  order_date: DATE!
}`,
    insertable: true,
  },
  {
    id: "filter",
    title: "Filter — фильтрация строк",
    keyword: "filter",
    category: "transforms",
    description:
      "Задаёт условия отбора строк. Связки and / or можно писать в начале следующей строки или в цепочке в одной строке.",
    notes: [
      "Операторы: is, to be (=), is not, to be not, !=, >, >=, <, <=, like, ilike, is null, to be null, is not null, to be not null.",
    ],
    example: `filter "paid_orders" {
  status to be "paid"
  and amount >= 100
  or city ilike "Ber%"
}`,
    insertable: true,
  },
  {
    id: "formula",
    title: "Formula — вычисляемые поля",
    keyword: "formula",
    category: "transforms",
    description:
      "Добавляет или перезаписывает колонки произвольными SQL-выражениями DuckDB.",
    example: `formula "enriched_orders" {
  tax: "amount" * 0.2
  tier: CASE WHEN "amount" > 1000 THEN 'VIP' ELSE 'STD' END
}`,
    insertable: true,
  },
  {
    id: "clean",
    title: "Clean — очистка строк",
    keyword: "clean",
    category: "transforms",
    description: "Применяет набор текстовых преобразований к колонкам.",
    notes: [
      "Действия: trim, collapse_spaces, lower, upper, title, coalesce(\"значение\").",
    ],
    example: `clean "norm_customers" {
  name: trim, collapse_spaces, title, coalesce("Unknown")
  city: trim, upper
}`,
    insertable: true,
  },
  {
    id: "deduplicate",
    title: "Deduplicate — удаление дубликатов",
    keyword: "deduplicate",
    category: "transforms",
    description:
      "Оставляет уникальные строки по ключам by с приоритетом сортировки order (ASC / DESC).",
    example: `deduplicate "unique_customers" {
  by: customer_id
  order: order_date DESC
}`,
    insertable: true,
  },
  {
    id: "aggregate",
    title: "Aggregate — группировка и агрегация",
    keyword: "aggregate",
    category: "transforms",
    description: "Группирует строки по колонкам by и вычисляет агрегаты.",
    notes: [
      "Функции: SUM, AVG, MIN, MAX, COUNT, COUNT_DISTINCT, LIST. Для подсчёта всех строк используйте COUNT(*).",
    ],
    example: `aggregate "customer_stats" {
  by: customer_id, city
  total_spent: SUM(amount)
  orders_count: COUNT(*)
  unique_statuses: COUNT_DISTINCT(status)
}`,
    insertable: true,
  },
  {
    id: "join",
    title: "Join — соединение потоков",
    keyword: "join",
    category: "combine",
    description:
      "Соединяет входные порты .left и .right по парам ключей on.",
    notes: [
      "Типы: INNER, LEFT, RIGHT, FULL, SEMI, ANTI. Входные порты: .left и .right.",
    ],
    example: `join "customer_orders" {
  type: LEFT
  on: customer_id is customer_id, city is location
  suffix: "_ord"
}`,
    insertable: true,
  },
  {
    id: "union",
    title: "Union — вертикальное объединение",
    keyword: "union",
    category: "combine",
    description:
      "Объединяет две таблицы (.left и .right) по именам колонок. distinct: true удаляет дубликаты.",
    example: `union "all_users" {
  distinct: true
}`,
    insertable: true,
  },
  {
    id: "fuzzy",
    title: "Fuzzy Match — нечёткое сопоставление",
    keyword: "fuzzy",
    category: "combine",
    description:
      "Сопоставляет записи из .left и .right по схожести строк (оператор ~=).",
    notes: ["Алгоритмы: jaro_winkler, levenshtein. Порог threshold: от 0 до 1."],
    example: `fuzzy "matched_leads" {
  on: full_name ~= lead_name
  algo: jaro_winkler
  threshold: 0.85
  best_only: true
  suffix: "_r"
}`,
    insertable: true,
  },
  {
    id: "window",
    title: "Window — оконные функции",
    keyword: "window",
    category: "advanced",
    description:
      "Вычисляет оконные функции с разбиением partition и сортировкой order.",
    notes: [
      "Функции: ROW_NUMBER(), RANK(), DENSE_RANK(), LAG(col, n), LEAD(col, n), CUMULATIVE_SUM(col), MOVING_AVG(col, n).",
    ],
    example: `window "ranked_orders" {
  partition: customer_id
  order: order_date ASC, amount DESC
  rn: ROW_NUMBER()
  prev_amount: LAG(amount, 1)
  running_total: CUMULATIVE_SUM(amount)
  ma_3: MOVING_AVG(amount, 3)
}`,
    insertable: true,
  },
  {
    id: "pivot",
    title: "Pivot — разворачивание в столбцы",
    keyword: "pivot",
    category: "advanced",
    description: "Разворачивает уникальные значения колонки on в отдельные столбцы.",
    notes: ["Агрегации: SUM, AVG, MIN, MAX, COUNT."],
    example: `pivot "sales_by_segment" {
  on: segment
  value: amount
  agg: SUM
  by: city
}`,
    insertable: true,
  },
  {
    id: "unpivot",
    title: "Unpivot — сворачивание столбцов",
    keyword: "unpivot",
    category: "advanced",
    description:
      "Преобразует перечисленные столбцы columns в пары колонок name / value.",
    example: `unpivot "melted_quarters" {
  columns: q1, q2, q3, q4
  name: "quarter"
  value: "revenue"
  cast_varchar: true
}`,
    insertable: true,
  },
  {
    id: "json",
    title: "JSON / Struct — разбор структур",
    keyword: "json",
    category: "advanced",
    description:
      "Извлекает поля JSON (extract), разворачивает массивы (unnest) и расплющивает STRUCT (flatten).",
    example: `json "parsed_payload" {
  user_name: extract(payload, "$.user.name")
  tag: unnest(tags)
  flatten(meta_struct)
}`,
    insertable: true,
  },
  {
    id: "timeseries",
    title: "Time Series — временные ряды",
    keyword: "timeseries",
    category: "advanced",
    description:
      "Ресемплинг, скользящее среднее, дельта и заполнение вперёд (fill_forward).",
    notes: [
      "Операции: resample, moving_average, delta, fill_forward.",
      "Интервалы: \"1 minute\", \"5 minutes\", \"15 minutes\", \"1 hour\", \"1 day\", \"1 week\", \"1 month\".",
    ],
    example: `timeseries "hourly_metrics" {
  op: resample
  time: order_date
  values: amount, tax
  partition: city
  interval: "1 hour"
  agg: AVG
  window: 5
}`,
    insertable: true,
  },
  {
    id: "geo",
    title: "Geo — гео-операции",
    keyword: "geo",
    category: "advanced",
    description:
      "Расчёт расстояния Haversine (distance), фильтр по радиусу (radius_filter) и прямоугольнику (bbox_filter).",
    notes: [
      "Для bbox_filter задаётся bbox: (minLat..maxLat, minLon..maxLon).",
    ],
    example: `geo "berlin_nearby" {
  op: radius_filter
  lat: latitude
  lon: longitude
  ref: (52.52, 13.405)
  radius: 50
  alias: "dist_km"
}`,
    insertable: true,
  },
  {
    id: "health_check",
    title: "Health Check — проверка качества",
    keyword: "health_check",
    category: "advanced",
    description:
      "Разделяет поток на два выходных порта: .valid и .quarantine по декларативным правилам (слово is опционально).",
    notes: [
      "Правила: not null, unique, matches \"regex\", between a and b, at least a, at most b, one of [...].",
    ],
    example: `health_check "quality" {
  customer_id is not null
  order_id is unique
  email matches "^[^@]+@[^@]+\\\\.[^@]+$"
  amount is between 0 and 50000
  min_check is at least 10
  max_check is at most 999
  status is one of ["paid", "pending", "refunded"]
}`,
    insertable: true,
  },
  {
    id: "custom_sql",
    title: "Custom SQL — произвольный SQL",
    keyword: "custom_sql",
    category: "advanced",
    description:
      "Выполняет SELECT / WITH запрос DuckDB над плейсхолдером {{input}}.",
    example: `custom_sql "custom_query" {
  """
  SELECT * FROM {{input}}
  """
}`,
    insertable: true,
  },
  {
    id: "custom_js",
    title: "Custom JS — произвольный JavaScript",
    keyword: "custom_js",
    category: "advanced",
    description: "Трансформирует массив строк rows в изолированном воркере.",
    example: `custom_js "custom_script" {
  """
  return rows.filter((r) => r.amount > 100);
  """
}`,
    insertable: true,
  },
  {
    id: "object_type",
    title: "Object Type — тип объектов онтологии",
    keyword: "object_type",
    category: "ontology",
    description:
      "Маппит датасет в тип сущности онтологии: первичный ключ pk, заголовок title, свойства properties и внешние связи link.",
    example: `object_type "Customer" {
  pk: customer_id
  title: name
  properties: email, city, segment
  link placed_by: country_id to "Country"
}`,
    insertable: true,
  },
  {
    id: "link_type",
    title: "Link Type — связь M:N онтологии",
    keyword: "link_type",
    category: "ontology",
    description:
      "Описывает таблицу связей многие-ко-многим между двумя типами объектов.",
    example: `link_type "has_tag" {
  from: "Customer".customer_id
  to: "Tag".tag_id
}`,
    insertable: true,
  },
];
