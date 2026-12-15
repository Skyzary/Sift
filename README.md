# Sift

Браузерный инструмент для визуального ETL и работы с графом онтологии. Написан на TypeScript и работает целиком на клиенте: запросы исполняются в Web Worker через `@duckdb/duckdb-wasm`, файлы лежат в Origin Private File System (OPFS), состояние проектов и журнал аудита сохраняются в IndexedDB.

## Что умеет

Пайплайны собираются как направленный ациклический граф на канвасе (`@xyflow/react`) с проверкой на циклы и типизированными портами. При выборе любой ноды цепочка до неё компилируется в единый SQL-запрос с CTE и выполняется в DuckDB, а результат сразу показывается в панели предпросмотра.

Доступны ноды: `Source`, `Select`, `Cast`, `Filter`, `Formula`, `Clean`, `Deduplicate`, `Aggregate`, `Join`, `Union`, `Window`, `Pivot`, `Unpivot`, `JSON`, `Time Series`, `Fuzzy Match`, `Geo`, `Custom SQL`, `Custom JS` (выполняется в изолированном Web Worker) и `Health Check` (разделение потока на `valid` и `quarantine`).

Поверх пайплайна можно описать слой онтологии через ноды `Object Type` и `Link Type`. В режиме `Онтология` доступен поиск объектов, просмотр связей («Search Around» с фильтрами и лимитом), редактирование свойств и ручное добавление связей с записью в журнал аудита.

Поддерживаются импорт CSV, JSON, Parquet, сохранение и загрузка проекта в `.json`, а также экспорт результатов нод и модели онтологии в `.duckdb`.

## Стек

React 19, TypeScript, Vite, `@xyflow/react`, `@tanstack/react-table`, `zustand`, `zod`, `dexie`, `@duckdb/duckdb-wasm`, `vitest`.

## Запуск

```bash
pnpm install
pnpm dev
```

Скрипты:

- `pnpm dev`: dev-сервер Vite
- `pnpm build`: проверка типов (`tsc -b`) и production-сборка
- `pnpm test`: запуск тестов (`vitest`)
- `pnpm lint`: проверка ESLint
- `pnpm preview`: предпросмотр собранного бандла
