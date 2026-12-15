import { useState } from "react";
import { Search, X } from "lucide-react";
import styles from "./expandable-search.module.css";

interface ExpandableSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  width?: number;
}

export function ExpandableSearch({
  value,
  onChange,
  placeholder,
  ariaLabel,
  width = 175,
}: ExpandableSearchProps) {
  const [isOpen, setIsOpen] = useState(false);
  const expanded = isOpen || value.length > 0;

  if (!expanded) {
    return (
      <button
        type="button"
        className={styles.trigger}
        onClick={() => setIsOpen(true)}
        title={placeholder}
        aria-label={ariaLabel ?? placeholder}
      >
        <Search size={14} />
      </button>
    );
  }

  return (
    <div className={styles.box}>
      <Search size={13} className={styles.icon} />
      <input
        type="text"
        className={styles.input}
        style={{ width }}
        value={value}
        autoFocus
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (!value.trim()) setIsOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onChange("");
            setIsOpen(false);
          }
        }}
      />
      <button
        type="button"
        className={styles.clear}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          onChange("");
          setIsOpen(false);
        }}
        title="Закрыть поиск"
        aria-label="Закрыть поиск"
      >
        <X size={12} />
      </button>
    </div>
  );
}
