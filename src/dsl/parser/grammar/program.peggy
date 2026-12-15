{{
  function dedentTripleString(raw) {
    let text = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (text.startsWith("\n")) {
      text = text.slice(1);
    }
    const lines = text.split("\n");
    // Drop trailing line if it contains only spaces/tabs (closing delimiter indentation)
    if (lines.length > 0 && /^[ \t]*$/.test(lines[lines.length - 1])) {
      lines.pop();
    }
    let minIndent = Infinity;
    for (const line of lines) {
      if (line.trim().length === 0) continue;
      const match = /^[ \t]*/.exec(line);
      if (match && match[0].length < minIndent) {
        minIndent = match[0].length;
      }
    }
    if (!Number.isFinite(minIndent) || minIndent === 0) {
      return lines.join("\n");
    }
    return lines
      .map((line) => (line.trim().length === 0 ? "" : line.slice(minIndent)))
      .join("\n");
  }

  function makeLoc(loc) {
    return {
      start: {
        line: loc.start.line,
        column: loc.start.column,
        offset: loc.start.offset,
      },
      end: {
        line: loc.end.line,
        column: loc.end.column,
        offset: loc.end.offset,
      },
    };
  }

  function extractColor(items) {
    let color = null;
    const rest = [];
    for (const item of items ?? []) {
      if (item && item.kind === "__color") {
        color = item.color;
      } else {
        rest.push(item);
      }
    }
    return { color, rest };
  }
}}

Program
  = WS statements:StatementList? WS {
      return {
        type: "Program",
        statements: statements ?? [],
        loc: makeLoc(location()),
      };
    }

StatementList
  = head:Statement tail:(StmtSep stmt:Statement { return stmt; })* {
      return [head, ...tail];
    }

Statement
  = DefineTemplate
  / NodeDecl
  / EdgeChain

NodeDecl
  = SourceDecl
  / SelectDecl
  / CastDecl
  / FilterDecl
  / FormulaDecl
  / CleanDecl
  / DeduplicateDecl
  / AggregateDecl
  / JoinDecl
  / UnionDecl
  / FuzzyDecl
  / WindowDecl
  / PivotDecl
  / UnpivotDecl
  / JsonDecl
  / TimeSeriesDecl
  / GeoDecl
  / HealthCheckDecl
  / CustomSqlDecl
  / CustomJsDecl
  / ObjectTypeDecl
  / LinkTypeDecl
  / UseNodeDecl
