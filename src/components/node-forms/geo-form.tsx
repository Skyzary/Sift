import type { GeoNodeData, GeoOperation } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { ColumnSelect, NumberInput, TextInput } from "./fields";
import styles from "./node-forms.module.css";

export interface GeoFormProps {
  data: GeoNodeData;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: GeoNodeData) => void;
}

export function GeoForm({ data, inputSchemas, onChange }: GeoFormProps) {
  const columns = inputSchemas.in ?? [];

  return (
    <div className={styles.section}>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>Операция</span>
        <select
          className={styles.select}
          value={data.operation}
          onChange={(e) =>
            onChange({ ...data, operation: e.target.value as GeoOperation })
          }
        >
          <option value="distance">Расстояние Haversine (км)</option>
          <option value="radius_filter">Фильтр по радиусу</option>
          <option value="bbox_filter">Фильтр по BBox</option>
        </select>
      </div>

      <ColumnSelect
        label="Широта (lat)"
        value={data.latColumn}
        columns={columns}
        onChange={(latColumn) => onChange({ ...data, latColumn })}
      />

      <ColumnSelect
        label="Долгота (lon)"
        value={data.lonColumn}
        columns={columns}
        onChange={(lonColumn) => onChange({ ...data, lonColumn })}
      />

      {data.operation !== "bbox_filter" ? (
        <>
          <NumberInput
            label="Опорная широта"
            value={data.refLat}
            min={-90}
            max={90}
            step={0.01}
            onChange={(refLat) => onChange({ ...data, refLat })}
          />
          <NumberInput
            label="Опорная долгота"
            value={data.refLon}
            min={-180}
            max={180}
            step={0.01}
            onChange={(refLon) => onChange({ ...data, refLon })}
          />
          {data.operation === "radius_filter" && (
            <NumberInput
              label="Макс. радиус (км)"
              value={data.radiusKm}
              min={0}
              onChange={(radiusKm) => onChange({ ...data, radiusKm })}
            />
          )}
          <TextInput
            label="Имя колонки расстояния"
            value={data.alias}
            onChange={(alias) => onChange({ ...data, alias })}
          />
        </>
      ) : (
        <>
          <NumberInput
            label="Min Lat"
            value={data.minLat}
            min={-90}
            max={90}
            step={0.1}
            onChange={(minLat) => onChange({ ...data, minLat })}
          />
          <NumberInput
            label="Max Lat"
            value={data.maxLat}
            min={-90}
            max={90}
            step={0.1}
            onChange={(maxLat) => onChange({ ...data, maxLat })}
          />
          <NumberInput
            label="Min Lon"
            value={data.minLon}
            min={-180}
            max={180}
            step={0.1}
            onChange={(minLon) => onChange({ ...data, minLon })}
          />
          <NumberInput
            label="Max Lon"
            value={data.maxLon}
            min={-180}
            max={180}
            step={0.1}
            onChange={(maxLon) => onChange({ ...data, maxLon })}
          />
        </>
      )}
    </div>
  );
}
