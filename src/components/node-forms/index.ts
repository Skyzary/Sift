import type { ComponentType } from "react";
import type { NodeKind, PipelineNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { AggregateForm } from "./aggregate-form";
import { CastForm } from "./cast-form";
import { CleanForm } from "./clean-form";
import { CustomJsForm } from "./custom-js-form";
import { CustomNodeForm } from "./custom-node-form";
import { CustomSqlForm } from "./custom-sql-form";
import { DeduplicateForm } from "./deduplicate-form";
import { FilterForm } from "./filter-form";
import { FormulaForm } from "./formula-form";
import { FuzzyForm } from "./fuzzy-form";
import { GeoForm } from "./geo-form";
import { HealthCheckForm } from "./health-check-form";
import { JoinForm } from "./join-form";
import { JsonForm } from "./json-form";
import { LinkTypeForm } from "./link-type-form";
import { ObjectTypeForm } from "./object-type-form";
import { PivotForm } from "./pivot-form";
import { SelectForm } from "./select-form";
import { TimeSeriesForm } from "./timeseries-form";
import { UnionForm } from "./union-form";
import { UnpivotForm } from "./unpivot-form";
import { WindowForm } from "./window-form";

export interface NodeFormProps<D extends PipelineNodeData = PipelineNodeData> {
  data: D;
  inputSchemas: Record<string, ColumnSchema[]>;
  onChange: (next: D) => void;
}

export type FormRegistry = {
  [K in NodeKind]?: ComponentType<
    NodeFormProps<Extract<PipelineNodeData, { kind: K }>>
  >;
};

export const FORM_REGISTRY: FormRegistry = {
  filter: FilterForm,
  clean: CleanForm,
  select: SelectForm,
  cast: CastForm,
  formula: FormulaForm,
  deduplicate: DeduplicateForm,
  aggregate: AggregateForm,
  join: JoinForm,
  union: UnionForm,
  fuzzy: FuzzyForm,
  window: WindowForm,
  pivot: PivotForm,
  unpivot: UnpivotForm,
  json: JsonForm,
  timeseries: TimeSeriesForm,
  geo: GeoForm,
  customSql: CustomSqlForm,
  customJs: CustomJsForm,
  healthCheck: HealthCheckForm,
  objectType: ObjectTypeForm,
  linkType: LinkTypeForm,
  customNode: CustomNodeForm,
};
