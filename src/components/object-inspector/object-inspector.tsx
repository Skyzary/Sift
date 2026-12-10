import { useEffect, useMemo, useState } from "react";
import type {
  ObjectInstance,
  ObjectTypeMeta,
  SearchAroundGroup,
} from "@/services/ontology-service";
import { useOntologyStore } from "@/store/use-ontology-store";
import styles from "./object-inspector.module.css";

interface InspectorBodyProps {
  selectedObject: ObjectInstance;
  objectTypes: ObjectTypeMeta[];
  loading: boolean;
  graphNodeIds: Set<string>;
  searchAroundPreview: SearchAroundGroup[];
  searchAroundLoading: boolean;
  searchAroundSearched: boolean;
  searchAroundError: string | null;
  previewSearchAround: (
    typeName: string,
    primaryKey: string,
    query?: string,
    limit?: number,
  ) => Promise<void>;
  addNeighboursToGraph: (
    centerType: string,
    centerPk: string,
    linkName: string,
    objects: ObjectInstance[],
  ) => void;
  editProperty: (
    typeName: string,
    primaryKey: string,
    property: string,
    newValue: string,
  ) => Promise<boolean>;
  createLink: (input: {
    linkName: string;
    sourceType: string;
    sourcePk: string;
    targetType: string;
    targetPk: string;
  }) => Promise<boolean>;
}

function ObjectInspectorBody({
  selectedObject,
  objectTypes,
  loading,
  graphNodeIds,
  searchAroundPreview,
  searchAroundLoading,
  searchAroundSearched,
  searchAroundError,
  previewSearchAround,
  addNeighboursToGraph,
  editProperty,
  createLink,
}: InspectorBodyProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>(
    () => selectedObject.properties,
  );
  const [aroundQuery, setAroundQuery] = useState("");
  const [aroundLimit, setAroundLimit] = useState(10);

  const [linkName, setLinkName] = useState("manual_link");
  const [targetType, setTargetType] = useState("");
  const [targetPk, setTargetPk] = useState("");

  useEffect(() => {
    setDrafts(selectedObject.properties);
  }, [selectedObject.properties]);

  const currentMeta = objectTypes.find(
    (ot) => ot.name === selectedObject.typeName,
  );
  const pkColumn = currentMeta?.primaryKey;
  const effectiveTargetType = targetType || objectTypes[0]?.name || "";

  const runSearchAround = () => {
    void previewSearchAround(
      selectedObject.typeName,
      selectedObject.primaryKey,
      aroundQuery,
      aroundLimit,
    );
  };

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>{selectedObject.title}</span>
        <span className={styles.badge}>{selectedObject.typeName}</span>
      </div>

      <div className={styles.body}>
        <div className={styles.sectionTitle}>Search Around (умный поиск связей)</div>
        <div className={styles.propCard}>
          <div className={styles.propRow}>
            <input
              className={styles.input}
              aria-label="Фильтр связей"
              placeholder="Фильтр (город, имя, ключ)..."
              value={aroundQuery}
              onChange={(e) => setAroundQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  runSearchAround();
                }
              }}
            />
            <select
              className={styles.limitSelect}
              value={aroundLimit}
              aria-label="Лимит связей"
              onChange={(e) => setAroundLimit(Number(e.target.value))}
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </div>

          <button
            type="button"
            className={styles.primaryBtn}
            disabled={searchAroundLoading}
            onClick={runSearchAround}
          >
            {searchAroundLoading ? "Поиск..." : "Найти связи"}
          </button>

          {searchAroundError && !searchAroundLoading && (
            <div className={styles.errorHint}>{searchAroundError}</div>
          )}

          {searchAroundSearched &&
            !searchAroundLoading &&
            !searchAroundError &&
            searchAroundPreview.length === 0 && (
              <div className={styles.hint}>Подходящих связей не найдено</div>
            )}

          {searchAroundPreview.map((group) => (
            <div
              key={`${group.linkName}:${group.typeName}`}
              className={styles.propCard}
            >
              <div className={styles.groupHeader}>
                <span
                  className={styles.groupHeaderTitle}
                  title={`${group.linkName} → ${group.typeName}`}
                >
                  {group.linkName} → {group.typeName} ({group.objects.length}/
                  {group.totalCount})
                </span>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() =>
                    addNeighboursToGraph(
                      selectedObject.typeName,
                      selectedObject.primaryKey,
                      group.linkName,
                      group.objects,
                    )
                  }
                >
                  + Все ({group.objects.length})
                </button>
              </div>

              <div className={styles.matchList}>
                {group.objects.map((obj) => {
                  const isOnGraph = graphNodeIds.has(
                    `${obj.typeName}:${obj.primaryKey}`,
                  );
                  const btnLabel = isOnGraph
                    ? `${obj.title} уже на графе`
                    : `Добавить ${obj.title} на граф`;
                  return (
                    <div
                      key={`${obj.typeName}:${obj.primaryKey}`}
                      className={styles.matchRow}
                    >
                      <span className={styles.matchTitle} title={obj.primaryKey}>
                        {obj.title}
                      </span>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        aria-label={btnLabel}
                        title={btnLabel}
                        onClick={() =>
                          addNeighboursToGraph(
                            selectedObject.typeName,
                            selectedObject.primaryKey,
                            group.linkName,
                            [obj],
                          )
                        }
                      >
                        {isOnGraph ? "✓" : "+"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className={styles.sectionTitle}>Свойства (Actions)</div>
        {Object.entries(selectedObject.properties).map(([prop, value]) => {
          const isPk = prop === pkColumn;
          const draftValue = drafts[prop] ?? value;
          const isUnchanged = draftValue === value;
          return (
            <div key={prop} className={styles.propCard}>
              <span className={styles.propName}>
                {prop}
                {isPk ? " (PK)" : ""}
              </span>
              <div className={styles.propRow}>
                <input
                  className={styles.input}
                  value={isPk ? value : draftValue}
                  readOnly={isPk}
                  disabled={isPk}
                  onChange={(e) => {
                    if (!isPk) {
                      setDrafts((prev) => ({ ...prev, [prop]: e.target.value }));
                    }
                  }}
                />
                {!isPk && (
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    disabled={loading || isUnchanged}
                    onClick={() =>
                      void editProperty(
                        selectedObject.typeName,
                        selectedObject.primaryKey,
                        prop,
                        draftValue,
                      )
                    }
                  >
                    Сохранить
                  </button>
                )}
              </div>
            </div>
          );
        })}

        <div className={styles.sectionTitle}>Создать связь (Action)</div>
        <div className={styles.propCard}>
          <input
            className={styles.input}
            placeholder="Имя связи"
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
          />
          <select
            className={styles.select}
            value={effectiveTargetType}
            onChange={(e) => setTargetType(e.target.value)}
          >
            {objectTypes.map((ot) => (
              <option key={ot.name} value={ot.name}>
                {ot.name}
              </option>
            ))}
          </select>
          <input
            className={styles.input}
            placeholder="Primary Key цели"
            value={targetPk}
            onChange={(e) => setTargetPk(e.target.value)}
          />
          <button
            type="button"
            className={styles.secondaryBtn}
            disabled={loading}
            onClick={() => {
              if (!effectiveTargetType || !targetPk.trim()) {
                return;
              }
              void createLink({
                linkName,
                sourceType: selectedObject.typeName,
                sourcePk: selectedObject.primaryKey,
                targetType: effectiveTargetType,
                targetPk: targetPk.trim(),
              }).then((ok) => {
                if (ok) {
                  setTargetPk("");
                }
              });
            }}
          >
            + Создать связь
          </button>
        </div>
      </div>
    </aside>
  );
}

export function ObjectInspector() {
  const selectedObject = useOntologyStore((s) => s.selectedObject);
  const objectTypes = useOntologyStore((s) => s.objectTypes);
  const loading = useOntologyStore((s) => s.loading);
  const nodes = useOntologyStore((s) => s.nodes);
  const searchAroundPreview = useOntologyStore((s) => s.searchAroundPreview);
  const searchAroundLoading = useOntologyStore((s) => s.searchAroundLoading);
  const searchAroundSearched = useOntologyStore((s) => s.searchAroundSearched);
  const searchAroundError = useOntologyStore((s) => s.searchAroundError);
  const previewSearchAround = useOntologyStore((s) => s.previewSearchAround);
  const addNeighboursToGraph = useOntologyStore((s) => s.addNeighboursToGraph);
  const editProperty = useOntologyStore((s) => s.editProperty);
  const createLink = useOntologyStore((s) => s.createLink);

  const graphNodeIds = useMemo(
    () => new Set(nodes.map((n) => n.id)),
    [nodes],
  );

  if (!selectedObject) {
    return (
      <aside className={styles.panel}>
        <div className={styles.empty}>
          Выберите объект в списке слева или на графе
        </div>
      </aside>
    );
  }

  return (
    <ObjectInspectorBody
      key={`${selectedObject.typeName}:${selectedObject.primaryKey}`}
      selectedObject={selectedObject}
      objectTypes={objectTypes}
      loading={loading}
      graphNodeIds={graphNodeIds}
      searchAroundPreview={searchAroundPreview}
      searchAroundLoading={searchAroundLoading}
      searchAroundSearched={searchAroundSearched}
      searchAroundError={searchAroundError}
      previewSearchAround={previewSearchAround}
      addNeighboursToGraph={addNeighboursToGraph}
      editProperty={editProperty}
      createLink={createLink}
    />
  );
}

export default ObjectInspector;
