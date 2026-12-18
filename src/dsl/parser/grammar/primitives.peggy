// ============================================================
// Shared Primitives & Whitespace
// ============================================================

NodeRef
  = name:StringLiteral {
      return { type: "NodeRef", name, quoted: true, loc: makeLoc(location()) };
    }
  / name:Identifier {
      return { type: "NodeRef", name, quoted: false, loc: makeLoc(location()) };
    }

ColList
  = head:ColName tail:(_ "," _ item:ColName { return item; })* {
      return [head, ...tail];
    }

ColName
  = StringLiteral
  / Identifier

ScalarValue
  = ParamRef
  / StringLiteral
  / n:NumberLiteral { return String(n); }
  / b:BooleanLiteral { return String(b); }
  / Identifier

ParamRef
  = "$" "{" name:Identifier "}" { return "${" + name + "}"; }
  / "$" name:Identifier { return "$" + name; }

ColorEntry
  = "color"i !IdentPart _ ":" _ value:ColorValue {
      return { kind: "__color", color: { value, loc: makeLoc(location()) } };
    }

StrictColorEntry
  = "color"i !IdentPart _ ":" _ value:StrictColorValue {
      return { kind: "__color", color: { value, loc: makeLoc(location()) } };
    }

TrailingColor
  = __ "color"i !IdentPart _ (":" _)? value:ColorValue {
      return { value, loc: makeLoc(location()) };
    }

ColorValue
  = HexColor
  / StringLiteral
  / Identifier

StrictColorValue
  = HexColor
  / QuotedHexColor
  / ColorPresetName

HexColor
  = $("#" [0-9a-fA-F]+)

QuotedHexColor
  = '"' hex:HexColor '"' { return hex; }

ColorPresetName
  = name:Identifier &{
      return /^(blue|sky|cyan|purple|violet|green|emerald|amber|yellow|orange|pink|rose|red)$/i.test(name);
    } { return name; }

BooleanLiteral
  = "true"i !IdentPart { return true; }
  / "false"i !IdentPart { return false; }

NumberLiteral
  = raw:$("-"? [0-9]+ ("." [0-9]+)?) {
      return Number(raw);
    }

TripleStringLiteral
  = '"""' chars:(!'"""' c:. { return c; })* '"""' {
      return dedentTripleString(chars.join(""));
    }

StringLiteral
  = !'"""' '"' chars:StringChar* '"' {
      return chars.join("");
    }

StringChar
  = "\\" esc:EscapeSeq { return esc; }
  / [^"\\\r\n]

EscapeSeq
  = '"' { return '"'; }
  / "\\" { return "\\"; }
  / "n" { return "\n"; }
  / "r" { return "\r"; }
  / "t" { return "\t"; }
  / "u" hex:$([0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]) {
      return String.fromCharCode(parseInt(hex, 16));
    }

Identifier
  = $(IdentStart IdentPart*)

IdentStart
  = [A-Za-z_\u00C0-\u024F\u0400-\u04FF]

IdentPart
  = [A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]

Comment
  = "//" [^\r\n]*

LineBreak
  = "\r\n" / "\n" / "\r"

_
  = [ \t]*

__
  = [ \t]+

StmtSep
  = (_ Comment? LineBreak)+ WS

WS
  = ([ \t] / Comment / LineBreak)*
