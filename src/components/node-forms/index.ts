import type { ComponentType } from "react";
import type { NodeKind, PipelineNodeData } from "@/engine/types";
import type { ColumnSchema } from "@/services/dataset-service";
import { CleanForm } from "./clean-form";
import { FilterForm } from "./filter-form";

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
};
