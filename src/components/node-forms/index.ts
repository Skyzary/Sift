import type { ComponentType } from "react";
import type { NodeKind, PipelineNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { AggregateForm } from "./aggregate-form";
import { CastForm } from "./cast-form";
import { CleanForm } from "./clean-form";
import { DeduplicateForm } from "./deduplicate-form";
import { FilterForm } from "./filter-form";
import { FormulaForm } from "./formula-form";
import { JoinForm } from "./join-form";
import { SelectForm } from "./select-form";
import { UnionForm } from "./union-form";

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
};
