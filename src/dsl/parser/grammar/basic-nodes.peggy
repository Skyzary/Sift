// ============================================================
// 1. Source
// ============================================================

SourceDecl
  = "source"i !IdentPart __ ref:NodeRef __ "is"i !IdentPart __ fileName:StringLiteral color:(TrailingColor / SourceColorBlock)? {
      return {
        type: "NodeDecl",
        kind: "source",
        ref,
        fileName,
        color: color ?? null,
        loc: makeLoc(location()),
      };
    }

SourceColorBlock
  = WS "{" WS entry:ColorEntry? WS "}" {
      return entry ? entry.color : null;
    }

// ============================================================
// 2. Select
// ============================================================

SelectDecl
  = "select"i !IdentPart __ ref:NodeRef WS "{" WS entries:SelectEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "select",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

SelectEntryList
  = head:SelectEntry tail:(StmtSep item:SelectEntry { return item; })* {
      return [head, ...tail];
    }

SelectEntry
  = ColorEntry
  / "keep"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "keep", columns, loc: makeLoc(location()) };
    }
  / "drop"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "drop", columns, loc: makeLoc(location()) };
    }
  / "rename"i !IdentPart _ ":" _ renames:RenameList {
      return { kind: "rename", renames, loc: makeLoc(location()) };
    }

RenameList
  = head:RenameItem tail:(_ "," _ item:RenameItem { return item; })* {
      return [head, ...tail];
    }

RenameItem
  = from:ColName __ "to"i !IdentPart __ to:ColName {
      return { from, to, loc: makeLoc(location()) };
    }

// ============================================================
// 3. Cast
// ============================================================

CastDecl
  = "cast"i !IdentPart __ ref:NodeRef WS "{" WS entries:CastEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "cast",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

CastEntryList
  = head:CastEntry tail:(StmtSep item:CastEntry { return item; })* {
      return [head, ...tail];
    }

CastEntry
  = StrictColorEntry
  / column:ColName _ ":" _ targetType:Identifier strict:"!"? {
      return {
        column,
        targetType: targetType.toUpperCase(),
        tryCast: strict === null,
        loc: makeLoc(location()),
      };
    }

// ============================================================
// 4. Filter
// ============================================================

FilterDecl
  = "filter"i !IdentPart __ ref:NodeRef WS "{" WS lines:FilterLineList? WS "}" {
      const { color, rest } = extractColor(lines);
      const conditions = rest.flat();
      return {
        type: "NodeDecl",
        kind: "filter",
        ref,
        conditions,
        color,
        loc: makeLoc(location()),
      };
    }

FilterLineList
  = head:FilterFirstItem tail:(StmtSep line:FilterNextItem { return line; })* {
      return [head, ...tail];
    }

FilterFirstItem
  = ColorEntry
  / FilterFirstLine

FilterNextItem
  = ColorEntry
  / FilterNextLine

FilterFirstLine
  = first:FilterAtom rest:(__ comb:FilterCombinator __ atom:FilterAtom {
      return { ...atom, combinator: comb };
    })* {
      return [{ ...first, combinator: null }, ...rest];
    }

FilterNextLine
  = comb:FilterCombinator __ first:FilterAtom rest:(__ c2:FilterCombinator __ atom:FilterAtom {
      return { ...atom, combinator: c2 };
    })* {
      return [{ ...first, combinator: comb }, ...rest];
    }
  / first:FilterAtom rest:(__ c2:FilterCombinator __ atom:FilterAtom {
      return { ...atom, combinator: c2 };
    })* {
      return [{ ...first, combinator: null }, ...rest];
    }

FilterCombinator
  = "and"i !IdentPart { return "AND"; }
  / "or"i !IdentPart { return "OR"; }

FilterAtom
  = column:ColName __ ("is"i / "to"i !IdentPart __ "be"i) !IdentPart __ "not"i !IdentPart __ "null"i !IdentPart {
      return {
        combinator: null,
        column,
        operator: "IS NOT NULL",
        value: "",
        loc: makeLoc(location()),
      };
    }
  / column:ColName __ ("is"i / "to"i !IdentPart __ "be"i) !IdentPart __ "null"i !IdentPart {
      return {
        combinator: null,
        column,
        operator: "IS NULL",
        value: "",
        loc: makeLoc(location()),
      };
    }
  / column:ColName _ op:FilterBinaryOp _ value:FilterValue {
      return {
        combinator: null,
        column,
        operator: op,
        value,
        loc: makeLoc(location()),
      };
    }

FilterBinaryOp
  = "to"i !IdentPart __ "be"i !IdentPart __ "not"i !IdentPart { return "!="; }
  / "to"i !IdentPart __ "be"i !IdentPart { return "="; }
  / "is"i !IdentPart __ "not"i !IdentPart { return "!="; }
  / "is"i !IdentPart { return "="; }
  / "ilike"i !IdentPart { return "ILIKE"; }
  / "like"i !IdentPart { return "LIKE"; }
  / "!=" { return "!="; }
  / ">=" { return ">="; }
  / "<=" { return "<="; }
  / ">" { return ">"; }
  / "<" { return "<"; }
  / "=" { return "="; }

FilterValue
  = ParamRef
  / StringLiteral
  / n:NumberLiteral { return String(n); }
  / b:BooleanLiteral { return String(b); }
  / !((("and"i / "or"i) !IdentPart)) id:Identifier { return id; }

// ============================================================
// 5. Formula
// ============================================================

FormulaDecl
  = "formula"i !IdentPart __ ref:NodeRef WS "{" WS entries:FormulaEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "formula",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

FormulaEntryList
  = head:FormulaEntry tail:(StmtSep item:FormulaEntry { return item; })* {
      return [head, ...tail];
    }

FormulaEntry
  = StrictColorEntry
  / name:ColName _ ":" _ expression:(TripleStringLiteral / RawFormulaExpr) {
      return {
        name,
        expression: expression.trim(),
        loc: makeLoc(location()),
      };
    }

RawFormulaExpr
  = chars:FormulaChunk+ {
      return chars.join("").trim();
    }

FormulaChunk
  = "'" parts:("''" / [^'\r\n])* "'" { return "'" + parts.join("") + "'"; }
  / '"' parts:('""' / [^"\r\n])* '"' { return '"' + parts.join("") + '"'; }
  / !"//" !LineBreak !"}" ch:. { return ch; }

// ============================================================
// 6. Clean
// ============================================================

CleanDecl
  = "clean"i !IdentPart __ ref:NodeRef WS "{" WS entries:CleanEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "clean",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

CleanEntryList
  = head:CleanEntry tail:(StmtSep item:CleanEntry { return item; })* {
      return [head, ...tail];
    }

CleanEntry
  = column:ColName _ ":" _ actions:CleanActionList {
      return { column, actions, loc: makeLoc(location()) };
    }
  / ColorEntry

CleanActionList
  = head:CleanAction tail:(_ "," _ item:CleanAction { return item; })* {
      return [head, ...tail];
    }

CleanAction
  = "coalesce"i !IdentPart _ "(" _ value:ScalarValue _ ")" {
      return { kind: "coalesce", value, loc: makeLoc(location()) };
    }
  / "collapse_spaces"i !IdentPart {
      return { kind: "collapse_spaces", loc: makeLoc(location()) };
    }
  / "trim"i !IdentPart {
      return { kind: "trim", loc: makeLoc(location()) };
    }
  / "lower"i !IdentPart {
      return { kind: "lower", loc: makeLoc(location()) };
    }
  / "upper"i !IdentPart {
      return { kind: "upper", loc: makeLoc(location()) };
    }
  / "title"i !IdentPart {
      return { kind: "title", loc: makeLoc(location()) };
    }

// ============================================================
// 7. Deduplicate
// ============================================================

DeduplicateDecl
  = "deduplicate"i !IdentPart __ ref:NodeRef WS "{" WS entries:DeduplicateEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "deduplicate",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

DeduplicateEntryList
  = head:DeduplicateEntry tail:(StmtSep item:DeduplicateEntry { return item; })* {
      return [head, ...tail];
    }

DeduplicateEntry
  = ColorEntry
  / "by"i !IdentPart _ ":" _ keys:ColList {
      return { kind: "by", keys, loc: makeLoc(location()) };
    }
  / "order"i !IdentPart _ ":" _ column:ColName dir:(__ d:SortDir { return d; })? {
      return { kind: "order", column, dir: dir ?? "ASC", loc: makeLoc(location()) };
    }

SortDir
  = "ASC"i !IdentPart { return "ASC"; }
  / "DESC"i !IdentPart { return "DESC"; }

// ============================================================
// 8. Aggregate
// ============================================================

AggregateDecl
  = "aggregate"i !IdentPart __ ref:NodeRef WS "{" WS entries:AggregateEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "aggregate",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

AggregateEntryList
  = head:AggregateEntry tail:(StmtSep item:AggregateEntry { return item; })* {
      return [head, ...tail];
    }

AggregateEntry
  = alias:ColName _ ":" _ fn:Identifier _ "(" _ arg:AggArg? _ ")" {
      return {
        kind: "agg",
        alias,
        fn: fn.toUpperCase(),
        column: arg ?? "",
        loc: makeLoc(location()),
      };
    }
  / ColorEntry
  / "by"i !IdentPart _ ":" _ columns:ColList {
      return { kind: "by", columns, loc: makeLoc(location()) };
    }

AggArg
  = "*" { return ""; }
  / ColName
