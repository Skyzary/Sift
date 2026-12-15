// ============================================================
// 9. Join
// ============================================================

JoinDecl
  = "join"i !IdentPart __ ref:NodeRef WS "{" WS entries:JoinEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "join",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

JoinEntryList
  = head:JoinEntry tail:(StmtSep item:JoinEntry { return item; })* {
      return [head, ...tail];
    }

JoinEntry
  = ColorEntry
  / "type"i !IdentPart _ ":" _ joinType:Identifier {
      return { kind: "type", joinType: joinType.toUpperCase(), loc: makeLoc(location()) };
    }
  / "on"i !IdentPart _ ":" _ keys:JoinKeyList {
      return { kind: "on", keys, loc: makeLoc(location()) };
    }
  / "suffix"i !IdentPart _ ":" _ value:StringLiteral {
      return { kind: "suffix", value, loc: makeLoc(location()) };
    }

JoinKeyList
  = head:JoinKeyPair tail:(_ "," _ item:JoinKeyPair { return item; })* {
      return [head, ...tail];
    }

JoinKeyPair
  = left:ColName _ ("is"i !IdentPart / "=") _ right:ColName {
      return { left, right, loc: makeLoc(location()) };
    }

// ============================================================
// 10. Union
// ============================================================

UnionDecl
  = "union"i !IdentPart __ ref:NodeRef WS "{" WS entries:UnionEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "union",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

UnionEntryList
  = head:UnionEntry tail:(StmtSep item:UnionEntry { return item; })* {
      return [head, ...tail];
    }

UnionEntry
  = ColorEntry
  / "distinct"i !IdentPart _ ":" _ value:BooleanLiteral {
      return { kind: "distinct", value, loc: makeLoc(location()) };
    }

// ============================================================
// 11. Fuzzy Match
// ============================================================

FuzzyDecl
  = "fuzzy"i !IdentPart __ ref:NodeRef WS "{" WS entries:FuzzyEntryList? WS "}" {
      const { color, rest } = extractColor(entries);
      return {
        type: "NodeDecl",
        kind: "fuzzy",
        ref,
        entries: rest,
        color,
        loc: makeLoc(location()),
      };
    }

FuzzyEntryList
  = head:FuzzyEntry tail:(StmtSep item:FuzzyEntry { return item; })* {
      return [head, ...tail];
    }

FuzzyEntry
  = ColorEntry
  / "on"i !IdentPart _ ":" _ left:ColName _ "~=" _ right:ColName {
      return { kind: "on", left, right, loc: makeLoc(location()) };
    }
  / "algo"i !IdentPart _ ":" _ algorithm:Identifier {
      return { kind: "algo", algorithm: algorithm.toLowerCase(), loc: makeLoc(location()) };
    }
  / "threshold"i !IdentPart _ ":" _ value:NumberLiteral {
      return { kind: "threshold", value, loc: makeLoc(location()) };
    }
  / "best_only"i !IdentPart _ ":" _ value:BooleanLiteral {
      return { kind: "best_only", value, loc: makeLoc(location()) };
    }
  / "suffix"i !IdentPart _ ":" _ value:StringLiteral {
      return { kind: "suffix", value, loc: makeLoc(location()) };
    }
