// ============================================================
// 12. Window
// ============================================================

WindowDecl
  = "window"i !IdentPart __ ref:NodeRef WS "{" WS entries:WindowEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "window",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

WindowEntryList
  = head:WindowEntry tail:(StmtSep item:WindowEntry { return item; })* {
      return [head, ...tail];
    }

WindowEntry
  = alias:ColName _ ":" _ fn:Identifier _ "(" _ args:WindowArgs? _ ")" {
      return {
        kind: "fn",
        alias,
        fn: fn.toUpperCase(),
        column: args ? args.column : "",
        offset: args ? args.offset : null,
        loc: makeLoc(location()),
      };
    }
  / ColorEntry
  / "partition"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "partition", columns, loc: makeLoc(location()) };
    }
  / "order"i !IdentPart _ ":" _ items:WindowOrderList {
      return { kind: "order", items, loc: makeLoc(location()) };
    }

WindowArgs
  = column:ColName offset:(_ "," _ n:NumberLiteral { return n; })? {
      return { column, offset };
    }

WindowOrderList
  = head:WindowOrderItem tail:(_ "," _ item:WindowOrderItem { return item; })* {
      return [head, ...tail];
    }

WindowOrderItem
  = column:ColName dir:(__ d:SortDir { return d; })? {
      return { column, dir: dir ?? "ASC", loc: makeLoc(location()) };
    }

// ============================================================
// 13. Pivot & Unpivot
// ============================================================

PivotDecl
  = "pivot"i !IdentPart __ ref:NodeRef WS "{" WS entries:PivotEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "pivot",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

PivotEntryList
  = head:PivotEntry tail:(StmtSep item:PivotEntry { return item; })* {
      return [head, ...tail];
    }

PivotEntry
  = ColorEntry
  / "on"i !IdentPart _ ":" _ column:ColName {
      return { kind: "on", column, loc: makeLoc(location()) };
    }
  / "value"i !IdentPart _ ":" _ column:ColName {
      return { kind: "value", column, loc: makeLoc(location()) };
    }
  / "agg"i !IdentPart _ ":" _ aggregate:Identifier {
      return { kind: "agg", aggregate: aggregate.toUpperCase(), loc: makeLoc(location()) };
    }
  / "by"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "by", columns, loc: makeLoc(location()) };
    }

UnpivotDecl
  = "unpivot"i !IdentPart __ ref:NodeRef WS "{" WS entries:UnpivotEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "unpivot",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

UnpivotEntryList
  = head:UnpivotEntry tail:(StmtSep item:UnpivotEntry { return item; })* {
      return [head, ...tail];
    }

UnpivotEntry
  = ColorEntry
  / "columns"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "columns", columns, loc: makeLoc(location()) };
    }
  / "name"i !IdentPart _ ":" _ value:ColName {
      return { kind: "name", value, loc: makeLoc(location()) };
    }
  / "value"i !IdentPart _ ":" _ value:ColName {
      return { kind: "value", value, loc: makeLoc(location()) };
    }
  / "cast_varchar"i !IdentPart _ ":" _ value:BooleanLiteral {
      return { kind: "cast_varchar", value, loc: makeLoc(location()) };
    }

// ============================================================
// 14. JSON / Struct
// ============================================================

JsonDecl
  = "json"i !IdentPart __ ref:NodeRef WS "{" WS entries:JsonEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "json",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

JsonEntryList
  = head:JsonEntry tail:(StmtSep item:JsonEntry { return item; })* {
      return [head, ...tail];
    }

JsonEntry
  = alias:ColName _ ":" _ "extract"i !IdentPart _ "(" _ column:ColName _ "," _ path:StringLiteral _ ")" {
      return { kind: "extract", alias, column, path, loc: makeLoc(location()) };
    }
  / alias:ColName _ ":" _ "unnest"i !IdentPart _ "(" _ column:ColName _ ")" {
      return { kind: "unnest", alias, column, loc: makeLoc(location()) };
    }
  / "unnest"i !IdentPart _ "(" _ column:ColName _ ")" {
      return { kind: "unnest", alias: "", column, loc: makeLoc(location()) };
    }
  / "flatten"i !IdentPart _ "(" _ column:ColName _ ")" {
      return { kind: "flatten", column, loc: makeLoc(location()) };
    }
  / ColorEntry

// ============================================================
// 15. Time Series
// ============================================================

TimeSeriesDecl
  = "timeseries"i !IdentPart __ ref:NodeRef WS "{" WS entries:TimeSeriesEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "timeseries",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

TimeSeriesEntryList
  = head:TimeSeriesEntry tail:(StmtSep item:TimeSeriesEntry { return item; })* {
      return [head, ...tail];
    }

TimeSeriesEntry
  = ColorEntry
  / "op"i !IdentPart _ ":" _ operation:Identifier {
      return { kind: "op", operation: operation.toLowerCase(), loc: makeLoc(location()) };
    }
  / "time"i !IdentPart _ ":" _ column:ColName {
      return { kind: "time", column, loc: makeLoc(location()) };
    }
  / "values"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "values", columns, loc: makeLoc(location()) };
    }
  / "partition"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "partition", columns, loc: makeLoc(location()) };
    }
  / "interval"i !IdentPart _ ":" _ value:StringLiteral {
      return { kind: "interval", value, loc: makeLoc(location()) };
    }
  / "agg"i !IdentPart _ ":" _ aggregate:Identifier {
      return { kind: "agg", aggregate: aggregate.toUpperCase(), loc: makeLoc(location()) };
    }
  / "window"i !IdentPart _ ":" _ value:NumberLiteral {
      return { kind: "window", value, loc: makeLoc(location()) };
    }

// ============================================================
// 16. Geo
// ============================================================

GeoDecl
  = "geo"i !IdentPart __ ref:NodeRef WS "{" WS entries:GeoEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "geo",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

GeoEntryList
  = head:GeoEntry tail:(StmtSep item:GeoEntry { return item; })* {
      return [head, ...tail];
    }

GeoEntry
  = ColorEntry
  / "op"i !IdentPart _ ":" _ operation:Identifier {
      return { kind: "op", operation: operation.toLowerCase(), loc: makeLoc(location()) };
    }
  / "lat"i !IdentPart _ ":" _ column:ColName {
      return { kind: "lat", column, loc: makeLoc(location()) };
    }
  / "lon"i !IdentPart _ ":" _ column:ColName {
      return { kind: "lon", column, loc: makeLoc(location()) };
    }
  / "ref"i !IdentPart _ ":" _ "(" _ lat:NumberLiteral _ "," _ lon:NumberLiteral _ ")" {
      return { kind: "ref", lat, lon, loc: makeLoc(location()) };
    }
  / "radius"i !IdentPart _ ":" _ value:NumberLiteral {
      return { kind: "radius", value, loc: makeLoc(location()) };
    }
  / "alias"i !IdentPart _ ":" _ value:ColName {
      return { kind: "alias", value, loc: makeLoc(location()) };
    }
  / "bbox"i !IdentPart _ ":" _ "(" _ minLat:NumberLiteral _ ".." _ maxLat:NumberLiteral _ "," _ minLon:NumberLiteral _ ".." _ maxLon:NumberLiteral _ ")" {
      return { kind: "bbox", minLat, maxLat, minLon, maxLon, loc: makeLoc(location()) };
    }

// ============================================================
// 17. Health Check
// ============================================================

HealthCheckDecl
  = "health_check"i !IdentPart __ ref:NodeRef WS "{" WS rules:HealthRuleList? WS "}" {
      const { color, rest } = extractColor(rules);
      return {
        type: "NodeDecl",
        kind: "healthCheck",
        ref,
        rules: rest,
        color,
        loc: makeLoc(location()),
      };
    }

HealthRuleList
  = head:HealthRuleItem tail:(StmtSep item:HealthRuleItem { return item; })* {
      return [head, ...tail];
    }

HealthRuleItem
  = ColorEntry
  / HealthRule

HealthRule
  = column:ColName __ ("is"i !IdentPart __)? pred:HealthPredicate {
      return { ...pred, column, loc: makeLoc(location()) };
    }

HealthPredicate
  = "not"i !IdentPart __ "null"i !IdentPart {
      return { kind: "not_null" };
    }
  / "unique"i !IdentPart {
      return { kind: "unique" };
    }
  / "matches"i !IdentPart __ pattern:StringLiteral {
      return { kind: "regex", pattern };
    }
  / "between"i !IdentPart __ min:NumberLiteral __ "and"i !IdentPart __ max:NumberLiteral {
      return { kind: "range", min: String(min), max: String(max) };
    }
  / "at"i !IdentPart __ "least"i !IdentPart __ min:NumberLiteral {
      return { kind: "range", min: String(min), max: "" };
    }
  / "at"i !IdentPart __ "most"i !IdentPart __ max:NumberLiteral {
      return { kind: "range", min: "", max: String(max) };
    }
  / "one"i !IdentPart __ "of"i !IdentPart _ "[" WS values:ScalarList? WS "]" {
      return { kind: "one_of", values: values ?? [] };
    }

ScalarList
  = head:ScalarValue tail:(WS "," WS item:ScalarValue { return item; })* {
      return [head, ...tail];
    }

// ============================================================
// 18. Custom SQL & Custom JS
// ============================================================

CustomSqlDecl
  = "custom_sql"i !IdentPart __ ref:NodeRef WS "{" WS items:CodeBlockItemList? WS "}" {
      const { color, rest } = extractColor(items);
      return {
        type: "NodeDecl",
        kind: "customSql",
        ref,
        sql: rest[0] ?? "",
        color,
        loc: makeLoc(location()),
      };
    }

CustomJsDecl
  = "custom_js"i !IdentPart __ ref:NodeRef WS "{" WS items:CodeBlockItemList? WS "}" {
      const { color, rest } = extractColor(items);
      return {
        type: "NodeDecl",
        kind: "customJs",
        ref,
        code: rest[0] ?? "",
        color,
        loc: makeLoc(location()),
      };
    }

CodeBlockItemList
  = head:CodeBlockItem tail:(StmtSep item:CodeBlockItem { return item; })* {
      return [head, ...tail];
    }

CodeBlockItem
  = ColorEntry
  / CodeBlockBody

CodeBlockBody
  = TripleStringLiteral
  / StringLiteral
