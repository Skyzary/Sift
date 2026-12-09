# Sift

**Sift** — полностью автономная браузерная no-code/low-code платформа для визуального ETL-моделирования и построения графа Онтологии (100% TypeScript, Local-First).

Все вычисления выполняются локально в выделенном потоке браузера (Web Worker) на базе WebAssembly-ядра (`@duckdb/duckdb-wasm`), а файлы и состояние проектов хранятся локально в Origin Private File System (OPFS) и IndexedDB. Данные пользователя никогда не покидают браузер.

## Ключевые возможности

- **Local-First & Zero-Backend:** нулевая сетевая задержка, 100% приватность, отсутствие серверной инфраструктуры.
- **Визуальный DAG-конструктор:** построение пайплайнов трансформации данных на интерактивном канвасе (`@xyflow/react`) с типизированными портами, топологической сортировкой и обнаружением циклов.
- **Реактивный проброс схем (Schema Propagation):** каскадный пересчёт типов колонок и `nullable`-флагов, автодополнение и подсветка ошибок типизации в реальном времени.
- **Компиляция в SQL/CTE и DuckDB-Wasm:** трансляция реляционных операций в единую цепочку CTE и выполнение в Web Worker с мгновенным предпросмотром (`Active Preview`) любой ноды.
- **Базовые и продвинутые трансформации:** `Source`, `Select / Rename / Drop`, `Cast`, `Filter`, `Formula / Derive`, `Join`, `Union`, `Group By / Aggregate`, `Deduplicate`, `Clean / Impute`, а также оконные функции, `Pivot / Unpivot`, `Fuzzy Match`, `Geo`, `Time Series`, `Custom SQL/TS` и `Data Health Checks` (`Zod`).
- **Слой Онтологии и Actions:** маппинг плоских датасетов в `Object Types` и `Link Types` (`1:N`, `M:N`), навигация по графу связей (`Ontology Explorer` / «Search Around») и детерминированные `Actions` с журналом аудита.
- **Импорт и экспорт:** работа с CSV, JSON, Parquet и контейнерами `.duckdb`.

## Технологический стек

- **Frontend:** React 19, TypeScript, Vite
- **Канвас и таблицы:** `@xyflow/react`, `@tanstack/react-table`
- **Состояние и валидация:** `zustand`, `zod`
- **Вычислительное ядро:** `@duckdb/duckdb-wasm` (Web Worker)
- **Локальное хранилище:** OPFS (бинарные файлы и кэш датасетов), IndexedDB

## Быстрый старт

```bash
pnpm install
pnpm dev
```

### Доступные скрипты

- `pnpm dev` — запуск dev-сервера Vite
- `pnpm build` — проверка типов (`tsc -b`) и production-сборка
- `pnpm lint` — проверка кода ESLint
- `pnpm preview` — предпросмотр собранного бандла
