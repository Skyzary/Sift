// ============================================================
// 20. Custom Nodes: define & use
// ============================================================

DefineTemplate
  = "define"i !IdentPart __ ref:NodeRef params:DefineParamGroup? WS "{" WS body:StatementList? WS "}" {
      return {
        type: "DefineTemplate",
        ref,
        params: params ?? [],
        statements: body ?? [],
        loc: makeLoc(location()),
      };
    }

DefineParamGroup
  = _ "(" WS list:DefineParamList? WS ")" {
      return list ?? [];
    }

DefineParamList
  = head:DefineParam tail:(WS "," WS item:DefineParam { return item; })* {
      return [head, ...tail];
    }

DefineParam
  = name:Identifier def:(_ "=" _ v:ScalarValue { return v; })? {
      return {
        name,
        defaultValue: def ?? "",
        loc: makeLoc(location()),
      };
    }

UseNodeDecl
  = "use"i !IdentPart __ templateRef:NodeRef __ ref:NodeRef args:(UseBlockArgs / UseParenArgs)? trailingColor:TrailingColor? {
      const blockColor = args && !Array.isArray(args) ? args.color : null;
      const argList = args
        ? Array.isArray(args)
          ? args
          : args.args
        : [];
      return {
        type: "NodeDecl",
        kind: "customNode",
        templateRef,
        ref,
        args: argList,
        color: trailingColor ?? blockColor,
        loc: makeLoc(location()),
      };
    }

UseParenArgs
  = _ "(" WS list:UseParenArgList? WS ")" {
      return list ?? [];
    }

UseParenArgList
  = head:UseParenArg tail:(WS "," WS item:UseParenArg { return item; })* {
      return [head, ...tail];
    }

UseParenArg
  = name:Identifier _ ("=" / ":") _ value:ScalarValue {
      return { name, value, loc: makeLoc(location()) };
    }
  / value:ScalarValue {
      return { name: null, value, loc: makeLoc(location()) };
    }

UseBlockArgs
  = WS "{" WS list:UseBlockArgList? WS "}" {
      const { color, rest } = extractColor(list);
      return { color, args: rest };
    }

UseBlockArgList
  = head:UseBlockArg tail:(StmtSep item:UseBlockArg { return item; })* {
      return [head, ...tail];
    }

UseBlockArg
  = StrictColorEntry
  / name:Identifier _ ":" _ value:ScalarValue {
      return { name, value, loc: makeLoc(location()) };
    }
