import { useState } from "react";
import type { ObjectInstance, ObjectTypeMeta } from "@/services/ontology-service";
import { useOntologyStore } from "@/store/use-ontology-store";
import styles from "./object-inspector.module.css";

interface InspectorBodyProps {
  selectedObject: ObjectInstance;
  objectTypes: ObjectTypeMeta[];
  loading: boolean;
  expandObject: (typeName: string, primaryKey: string) => Promise<void>;
  editProperty: (
    typeName: string,
    primaryKey: string,
    property: string,
    newValue: string,
  ) => Promise<void>;
  createLink: (input: {
    linkName: string;
    sourceType: string;
    sourcePk: string;
    targetType: string;
    targetPk: string;
  }) => Promise<void>;
}

function ObjectInspectorBody({
  selectedObject,
  objectTypes,
  loading,
  expandObject,
  editProperty,
  createLink,
}: InspectorBodyProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>(
    () => selectedObject.properties,
  );
  const [linkName, setLinkName] = useState("manual_link");
  const [targetType, setTargetType] = useState("");
  const [targetPk, setTargetPk] = useState("");

  const effectiveTargetType = targetType || objectTypes[0]?.name || "";

  return (
    <aside className={styles.panel}>
      <div className={styles.header}>
        <span className={styles.title}>{selectedObject.title}</span>
        <span className={styles.badge}>{selectedObject.typeName}</span>
      </div>

      <div className={styles.body}>
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={loading}
          onClick={() =>
            void expandObject(
              selectedObject.typeName,
              selectedObject.primaryKey,
            )
          }
        >
          Search Around (раскрыть связи)
        </button>

        <div className={styles.sectionTitle}>Свойства (Actions)</div>
        {Object.entries(selectedObject.properties).map(([prop, value]) => (
          <div key={prop} className={styles.propCard}>
            <span className={styles.propName}>{prop}</span>
            <div className={styles.propRow}>
              <input
                className={styles.input}
                value={drafts[prop] ?? value}
                onChange={(e) =>
                  setDrafts((prev) => ({ ...prev, [prop]: e.target.value }))
                }
              />
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() =>
                  void editProperty(
                    selectedObject.typeName,
                    selectedObject.primaryKey,
                    prop,
                    drafts[prop] ?? value,
                  )
                }
              >
                Сохранить
              </button>
            </div>
          </div>
        ))}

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
              });
              setTargetPk("");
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
  const expandObject = useOntologyStore((s) => s.expandObject);
  const editProperty = useOntologyStore((s) => s.editProperty);
  const createLink = useOntologyStore((s) => s.createLink);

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
      expandObject={expandObject}
      editProperty={editProperty}
      createLink={createLink}
    />
  );
}

export default ObjectInspector;
