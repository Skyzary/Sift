import styles from "./context-menu.module.css";

export interface ContextMenuProps {
  x: number;
  y: number;
  sourceNodeId?: string;
  onSelect: (kind: "filter" | "clean") => void;
  onClose: () => void;
}

export function ContextMenu({
  x,
  y,
  sourceNodeId,
  onSelect,
  onClose,
}: ContextMenuProps) {
  return (
    <div
      data-context-menu="true"
      role="menu"
      className={styles.menu}
      style={{ left: x, top: y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className={styles.title}>
        {sourceNodeId ? "Добавить после ноды" : "Добавить трансформацию"}
      </div>
      <button
        type="button"
        className={styles.item}
        onClick={() => {
          onSelect("filter");
          onClose();
        }}
      >
        <span className={styles.itemLabel}>+ Filter</span>
        <span className={styles.itemDesc}>Фильтрация строк по условиям</span>
      </button>
      <button
        type="button"
        className={styles.item}
        onClick={() => {
          onSelect("clean");
          onClose();
        }}
      >
        <span className={styles.itemLabel}>+ Clean</span>
        <span className={styles.itemDesc}>Trim, регистр, замена NULL</span>
      </button>
    </div>
  );
}

export default ContextMenu;
