import { useEffect, useState } from "react";
import type { PivotAggregate } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import styles from "./node-forms.module.css";

export const makeId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export const PIVOT_AGGREGATES: PivotAggregate[] = [
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
];

export function nextUniqueAlias(prefix: string, existing: string[]): string {
  const used = new Set(existing.map((a) => a.trim().toLowerCase()));
  let idx = 1;
  while (used.has(`${prefix}_${idx}`.toLowerCase())) {
    idx += 1;
  }
  return `${prefix}_${idx}`;
}

interface ColumnSelectProps {
  label?: string;
  value: string;
  columns: ColumnSchema[];
  placeholder?: string;
  allowEmpty?: boolean;
  onChange: (value: string) => void;
}

export function ColumnSelect({
  label,
  value,
  columns,
  placeholder = "Выберите колонку...",
  allowEmpty = true,
  onChange,
}: ColumnSelectProps) {
  const hasSelectedInColumns =
    !value || columns.some((col) => col.column_name === value);

  return (
    <div className={styles.field}>
      {label && <span className={styles.fieldLabel}>{label}</span>}
      <select
        className={styles.select}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {allowEmpty && <option value="">{placeholder}</option>}
        {!hasSelectedInColumns && (
          <option value={value}>{value}</option>
        )}
        {columns.map((col) => (
          <option key={col.column_name} value={col.column_name}>
            {col.column_name} ({col.column_type})
          </option>
        ))}
      </select>
    </div>
  );
}

interface ColumnMultiSelectProps {
  label?: string;
  selected: string[];
  columns: ColumnSchema[];
  onChange: (next: string[]) => void;
}

export function ColumnMultiSelect({
  label,
  selected,
  columns,
  onChange,
}: ColumnMultiSelectProps) {
  const toggle = (colName: string) => {
    if (selected.includes(colName)) {
      onChange(selected.filter((c) => c !== colName));
    } else {
      onChange([...selected, colName]);
    }
  };

  return (
    <div className={styles.field}>
      {label && <span className={styles.fieldLabel}>{label}</span>}
      <div className={styles.checkboxList}>
        {columns.length === 0 ? (
          <span className={styles.hint}>Нет входных колонок</span>
        ) : (
          columns.map((col) => (
            <label key={col.column_name} className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={selected.includes(col.column_name)}
                onChange={() => toggle(col.column_name)}
              />
              <span>{col.column_name}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}

interface NumberInputProps {
  label?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}

export function NumberInput({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: NumberInputProps) {
  const [raw, setRaw] = useState(() =>
    Number.isFinite(value) ? String(value) : "",
  );

  useEffect(() => {
    const parsed = raw.trim() === "" ? Number.NaN : Number(raw);
    if (Number.isFinite(value) && parsed !== value) {
      setRaw(String(value));
    }
  }, [value, raw]);

  return (
    <div className={styles.field}>
      {label && <span className={styles.fieldLabel}>{label}</span>}
      <input
        type="number"
        className={styles.input}
        value={raw}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const nextRaw = e.target.value;
          setRaw(nextRaw);
          if (nextRaw.trim() !== "") {
            const parsed = Number(nextRaw);
            if (Number.isFinite(parsed)) {
              onChange(parsed);
            }
          }
        }}
      />
    </div>
  );
}

interface TextInputProps {
  label?: string;
  value: string;
  placeholder?: string;
  list?: string;
  onChange: (value: string) => void;
}

export function TextInput({
  label,
  value,
  placeholder,
  list,
  onChange,
}: TextInputProps) {
  return (
    <div className={styles.field}>
      {label && <span className={styles.fieldLabel}>{label}</span>}
      <input
        type="text"
        className={styles.input}
        value={value}
        placeholder={placeholder}
        list={list}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
