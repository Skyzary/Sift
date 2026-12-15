import {
  ArrowLeftRight,
  Braces,
  Box,
  Calculator,
  Clock,
  Code2,
  Columns3,
  CopyMinus,
  Database,
  FileCode2,
  Filter,
  GitMerge,
  Layers,
  Link2,
  MapPin,
  Puzzle,
  Rows3,
  ShieldCheck,
  Sigma,
  Sparkles,
  SquareFunction,
  TableProperties,
  Type,
  type LucideIcon,
} from "lucide-react";
import type { NodeKind } from "@/engine/types";

const ICON_BY_KIND: Record<NodeKind, LucideIcon> = {
  source: Database,
  select: Columns3,
  filter: Filter,
  cast: Type,
  formula: Calculator,
  clean: Sparkles,
  deduplicate: CopyMinus,
  aggregate: Sigma,
  join: GitMerge,
  union: Layers,
  fuzzy: ArrowLeftRight,
  window: SquareFunction,
  pivot: TableProperties,
  unpivot: Rows3,
  json: Braces,
  timeseries: Clock,
  geo: MapPin,
  customSql: Code2,
  customJs: FileCode2,
  healthCheck: ShieldCheck,
  objectType: Box,
  linkType: Link2,
  customNode: Puzzle,
};

export function NodeIcon({
  kind,
  size = 12,
}: {
  kind: NodeKind;
  size?: number;
}) {
  const Icon = ICON_BY_KIND[kind] ?? Box;
  return <Icon size={size} style={{ flexShrink: 0 }} />;
}
