import { escapeIdentifier } from "../sql-utils";
import type { GeoNodeData } from "../types";
import { defineNode } from "./types";

export const geoNodeDef = defineNode<GeoNodeData>({
  kind: "geo",
  title: "Geo",
  description: "Расстояние Haversine, фильтр по радиусу и BBox",
  category: "Продвинутые",
  inputs: ["in"],
  outputs: ["out"],
  createData: () => ({
    kind: "geo",
    label: "Geo",
    operation: "distance",
    latColumn: "",
    lonColumn: "",
    refLat: 52.52,
    refLon: 13.405,
    radiusKm: 50,
    minLat: -90,
    maxLat: 90,
    minLon: -180,
    maxLon: 180,
    alias: "distance_km",
  }),
  compile: (data, ctx) => {
    const parent = ctx.inputs.in!;
    if (!data.latColumn.trim() || !data.lonColumn.trim()) {
      return {
        ctes: [{ name: ctx.cteName, sql: `SELECT * FROM ${parent}` }],
        outputs: { out: ctx.cteName },
      };
    }

    const lat = `CAST(${escapeIdentifier(data.latColumn)} AS DOUBLE)`;
    const lon = `CAST(${escapeIdentifier(data.lonColumn)} AS DOUBLE)`;
    const refLat = Number(data.refLat) || 0;
    const refLon = Number(data.refLon) || 0;

    const haversine = `(2 * 6371 * ASIN(SQRT(POWER(SIN(RADIANS(${lat} - ${refLat}) / 2), 2) + COS(RADIANS(${refLat})) * COS(RADIANS(${lat})) * POWER(SIN(RADIANS(${lon} - ${refLon}) / 2), 2))))`;
    const alias = escapeIdentifier(data.alias.trim() || "distance_km");

    let sql: string;
    switch (data.operation) {
      case "distance":
        sql = `SELECT *, ${haversine} AS ${alias} FROM ${parent}`;
        break;
      case "radius_filter":
        sql = `SELECT *, ${haversine} AS ${alias} FROM ${parent} WHERE ${haversine} <= ${Number(data.radiusKm) || 0}`;
        break;
      case "bbox_filter":
        sql = `SELECT * FROM ${parent} WHERE ${lat} BETWEEN ${Number(data.minLat)} AND ${Number(data.maxLat)} AND ${lon} BETWEEN ${Number(data.minLon)} AND ${Number(data.maxLon)}`;
        break;
    }

    return {
      ctes: [{ name: ctx.cteName, sql }],
      outputs: { out: ctx.cteName },
    };
  },
  summary: (data) => data.operation,
});
