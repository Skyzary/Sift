import { useEffect, useRef, useState } from "react";
import type {
  CleanRule,
  FilterCondition,
  FilterOperator,
} from "@/engine/types";
import { usePipelineStore } from "@/store/use-pipeline-store";
import styles from "./inspector-panel.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const INPUT_DEBOUNCE_MS = 250;

const FILTER_OPERATORS: FilterOperator[] = [
  "=",
  "!=",
  ">",
  ">=",
  "<",
  "<=",
  "LIKE",
  "ILIKE",
  "IS NULL",
  "IS NOT NULL",
];

interface DebouncedInputProps {
  value: string;
  placeholder: string;
  ariaLabel: string;
  onChange: (value: string) => void;
}

function DebouncedInput({
  value,
  placeholder,
  ariaLabel,
  onChange,
}: DebouncedInputProps) {
  const [localValue, setLocalValue] = useState(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleChange = (nextValue: string) => {
    setLocalValue(nextValue);
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onChangeRef.current(nextValue);
    }, INPUT_DEBOUNCE_MS);
  };

  const handleBlur = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
      onChangeRef.current(localValue);
    }
  };

  return (
    <input
      className={styles.input}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={localValue}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
    />
  );
}

interface ColumnSelectProps {
  value: string;
  columns: string[];
  ariaLabel: string;
  onChange: (column: string) => void;
}

function ColumnSelect({
  value,
  columns,
  ariaLabel,
  onChange,
}: ColumnSelectProps) {
  return (
    <select
      className={styles.select}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Выберите колонку...</option>
      {columns.map((col) => (
        <option key={col} value={col}>
          {col}
        </option>
      ))}
    </select>
  );
}

export function InspectorPanel() {
  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const selectedNodeData = usePipelineStore((s) =>
    s.selectedNodeId
      ? (s.nodes.find((n) => n.id === s.selectedNodeId)?.data ?? null)
      : null,
  );
  const previewSchema = usePipelineStore((s) => s.previewSchema);
  const updateNodeData = usePipelineStore((s) => s.updateNodeData);

  if (
    !selectedNodeId ||
    !selectedNodeData ||
    selectedNodeData.kind === "source"
  ) {
    return null;
  }

  const columns = previewSchema.map((c) => c.column_name);
  const data = selectedNodeData;
  const badge = data.kind === "filter" ? "Filter" : "Clean";

  const addCondition = () => {
    const next: FilterCondition = {
      id: makeId("cond"),
      column: "",
      operator: "=",
      value: "",
      combinator: "AND",
    };
    void updateNodeData(selectedNodeId, (prev) =>
      prev.kind === "filter"
        ? { ...prev, conditions: [...prev.conditions, next] }
        : prev,
    );
  };

  const updateCondition = (
    condId: string,
    patch: Partial<FilterCondition>,
  ) => {
    void updateNodeData(selectedNodeId, (prev) =>
      prev.kind === "filter"
        ? {
            ...prev,
            conditions: prev.conditions.map((c) =>
              c.id === condId ? { ...c, ...patch } : c,
            ),
          }
        : prev,
    );
  };

  const removeCondition = (condId: string) => {
    void updateNodeData(selectedNodeId, (prev) =>
      prev.kind === "filter"
        ? {
            ...prev,
            conditions: prev.conditions.filter((c) => c.id !== condId),
          }
        : prev,
    );
  };

  const addRule = () => {
    const next: CleanRule = {
      id: makeId("rule"),
      column: columns[0] ?? "",
      trim: true,
      caseTransform: "none",
      coalesceValue: "",
    };
    void updateNodeData(selectedNodeId, (prev) =>
      prev.kind === "clean" ? { ...prev, rules: [...prev.rules, next] } : prev,
    );
  };

  const updateRule = (ruleId: string, patch: Partial<CleanRule>) => {
    void updateNodeData(selectedNodeId, (prev) =>
      prev.kind === "clean"
        ? {
            ...prev,
            rules: prev.rules.map((r) =>
              r.id === ruleId ? { ...r, ...patch } : r,
            ),
          }
        : prev,
    );
  };

  const removeRule = (ruleId: string) => {
    void updateNodeData(selectedNodeId, (prev) =>
      prev.kind === "clean"
        ? { ...prev, rules: prev.rules.filter((r) => r.id !== ruleId) }
        : prev,
    );
  };

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>{data.label}</span>
        <span className={styles.badge}>{badge}</span>
      </div>

      <div className={styles.body}>
        {data.kind === "filter" ? (
          <>
            {data.conditions.map((cond, index) => (
              <div key={cond.id}>
                {index > 0 && (
                  <div className={styles.combinatorRow}>
                    <div className={styles.combinatorToggle}>
                      {(["AND", "OR"] as const).map((op) => {
                        const active =
                          (cond.combinator ?? data.combinator) === op;
                        return (
                          <button
                            key={op}
                            type="button"
                            className={`${styles.combinatorBtn} ${
                              active ? styles.combinatorBtnActive : ""
                            }`}
                            onClick={() =>
                              updateCondition(cond.id, { combinator: op })
                            }
                          >
                            {op}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className={styles.card}>
                  <div className={styles.cardHeader}>
                    <span>Условие #{index + 1}</span>
                    <button
                      type="button"
                      className={styles.removeButton}
                      aria-label={`Удалить условие #${index + 1}`}
                      title="Удалить условие"
                      onClick={() => removeCondition(cond.id)}
                    >
                      ×
                    </button>
                  </div>

                  <ColumnSelect
                    value={cond.column}
                    columns={columns}
                    ariaLabel={`Колонка для условия #${index + 1}`}
                    onChange={(column) => updateCondition(cond.id, { column })}
                  />

                  <select
                    className={styles.select}
                    aria-label={`Оператор для условия #${index + 1}`}
                    value={cond.operator}
                    onChange={(e) =>
                      updateCondition(cond.id, {
                        operator: e.target.value as FilterOperator,
                      })
                    }
                  >
                    {FILTER_OPERATORS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>

                  {cond.operator !== "IS NULL" &&
                    cond.operator !== "IS NOT NULL" && (
                      <DebouncedInput
                        placeholder="Значение..."
                        ariaLabel={`Значение для условия #${index + 1}`}
                        value={cond.value}
                        onChange={(value) =>
                          updateCondition(cond.id, { value })
                        }
                      />
                    )}
                </div>
              </div>
            ))}

            <button
              type="button"
              className={styles.addButton}
              onClick={addCondition}
            >
              + Добавить условие
            </button>
          </>
        ) : (
          <>
            {data.rules.map((rule, index) => (
              <div key={rule.id} className={styles.card}>
                <div className={styles.cardHeader}>
                  <span>Правило #{index + 1}</span>
                  <button
                    type="button"
                    className={styles.removeButton}
                    aria-label={`Удалить правило #${index + 1}`}
                    title="Удалить правило"
                    onClick={() => removeRule(rule.id)}
                  >
                    ×
                  </button>
                </div>

                <ColumnSelect
                  value={rule.column}
                  columns={columns}
                  ariaLabel={`Колонка для правила #${index + 1}`}
                  onChange={(column) => updateRule(rule.id, { column })}
                />

                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={rule.trim}
                    onChange={(e) =>
                      updateRule(rule.id, { trim: e.target.checked })
                    }
                  />
                  Убрать пробелы (TRIM)
                </label>

                <select
                  className={styles.select}
                  aria-label={`Преобразование регистра для правила #${index + 1}`}
                  value={rule.caseTransform}
                  onChange={(e) =>
                    updateRule(rule.id, {
                      caseTransform: e.target.value as
                        | "none"
                        | "lower"
                        | "upper",
                    })
                  }
                >
                  <option value="none">Регистр: без изменений</option>
                  <option value="lower">Нижний регистр (LOWER)</option>
                  <option value="upper">Верхний регистр (UPPER)</option>
                </select>

                <DebouncedInput
                  placeholder="Замена NULL (COALESCE)..."
                  ariaLabel={`Замена NULL для правила #${index + 1}`}
                  value={rule.coalesceValue}
                  onChange={(coalesceValue) =>
                    updateRule(rule.id, { coalesceValue })
                  }
                />
              </div>
            ))}

            <button
              type="button"
              className={styles.addButton}
              onClick={addRule}
            >
              + Добавить правило
            </button>
          </>
        )}
      </div>
    </aside>
  );
}

export default InspectorPanel;
