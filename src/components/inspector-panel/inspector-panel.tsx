import type {
  CleanRule,
  FilterCondition,
  FilterOperator,
} from "@/engine/types";
import { usePipelineStore } from "@/store/use-pipeline-store";
import styles from "./inspector-panel.module.css";

const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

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

export function InspectorPanel() {
  const nodes = usePipelineStore((s) => s.nodes);
  const selectedNodeId = usePipelineStore((s) => s.selectedNodeId);
  const previewSchema = usePipelineStore((s) => s.previewSchema);
  const updateNodeData = usePipelineStore((s) => s.updateNodeData);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);
  if (!selectedNode || selectedNode.data.kind === "source") {
    return null;
  }

  const columns = previewSchema.map((c) => c.column_name);
  const { data } = selectedNode;

  if (data.kind === "filter") {
    const addCondition = () => {
      const next: FilterCondition = {
        id: makeId("cond"),
        column: columns[0] ?? "",
        operator: "=",
        value: "",
        combinator: "AND",
      };
      void updateNodeData(selectedNode.id, (prev) =>
        prev.kind === "filter"
          ? { ...prev, conditions: [...prev.conditions, next] }
          : prev,
      );
    };

    const updateCondition = (
      condId: string,
      patch: Partial<FilterCondition>,
    ) => {
      void updateNodeData(selectedNode.id, (prev) =>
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
      void updateNodeData(selectedNode.id, (prev) =>
        prev.kind === "filter"
          ? {
              ...prev,
              conditions: prev.conditions.filter((c) => c.id !== condId),
            }
          : prev,
      );
    };

    return (
      <aside className={styles.panel}>
        <div className={styles.header}>
          <span className={styles.title}>{data.label}</span>
          <span className={styles.badge}>Filter</span>
        </div>

        <div className={styles.body}>
          {data.conditions.map((cond, index) => (
            <div key={cond.id}>
              {index > 0 && (
                <div className={styles.combinatorRow}>
                  <div className={styles.combinatorToggle}>
                    {(["AND", "OR"] as const).map((op) => {
                      const active = (cond.combinator ?? data.combinator) === op;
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
                    onClick={() => removeCondition(cond.id)}
                  >
                    ×
                  </button>
                </div>

                <select
                  className={styles.select}
                  value={cond.column}
                  onChange={(e) =>
                    updateCondition(cond.id, { column: e.target.value })
                  }
                >
                  <option value="">Выберите колонку...</option>
                  {columns.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>

                <select
                  className={styles.select}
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
                    <input
                      className={styles.input}
                      placeholder="Значение..."
                      value={cond.value}
                      onChange={(e) =>
                        updateCondition(cond.id, { value: e.target.value })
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
        </div>
      </aside>
    );
  }

  const addRule = () => {
    const next: CleanRule = {
      id: makeId("rule"),
      column: columns[0] ?? "",
      trim: true,
      caseTransform: "none",
      coalesceValue: "",
    };
    void updateNodeData(selectedNode.id, (prev) =>
      prev.kind === "clean" ? { ...prev, rules: [...prev.rules, next] } : prev,
    );
  };

  const updateRule = (ruleId: string, patch: Partial<CleanRule>) => {
    void updateNodeData(selectedNode.id, (prev) =>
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
    void updateNodeData(selectedNode.id, (prev) =>
      prev.kind === "clean"
        ? { ...prev, rules: prev.rules.filter((r) => r.id !== ruleId) }
        : prev,
    );
  };

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>{data.label}</span>
        <span className={styles.badge}>Clean</span>
      </div>

      <div className={styles.body}>
        {data.rules.map((rule, index) => (
          <div key={rule.id} className={styles.card}>
            <div className={styles.cardHeader}>
              <span>Правило #{index + 1}</span>
              <button
                type="button"
                className={styles.removeButton}
                onClick={() => removeRule(rule.id)}
              >
                ×
              </button>
            </div>

            <select
              className={styles.select}
              value={rule.column}
              onChange={(e) => updateRule(rule.id, { column: e.target.value })}
            >
              <option value="">Выберите колонку...</option>
              {columns.map((col) => (
                <option key={col} value={col}>
                  {col}
                </option>
              ))}
            </select>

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
              value={rule.caseTransform}
              onChange={(e) =>
                updateRule(rule.id, {
                  caseTransform: e.target.value as "none" | "lower" | "upper",
                })
              }
            >
              <option value="none">Регистр: без изменений</option>
              <option value="lower">Нижний регистр (LOWER)</option>
              <option value="upper">Верхний регистр (UPPER)</option>
            </select>

            <input
              className={styles.input}
              placeholder="Замена NULL (COALESCE)..."
              value={rule.coalesceValue}
              onChange={(e) =>
                updateRule(rule.id, { coalesceValue: e.target.value })
              }
            />
          </div>
        ))}

        <button type="button" className={styles.addButton} onClick={addRule}>
          + Добавить правило
        </button>
      </div>
    </aside>
  );
}

export default InspectorPanel;
