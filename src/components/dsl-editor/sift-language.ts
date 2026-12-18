import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
  type StringStream,
} from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

interface SiftStreamState {
  inTripleString: boolean;
}

const NODE_KIND_KEYWORDS = new Set([
  "source",
  "select",
  "cast",
  "filter",
  "formula",
  "clean",
  "deduplicate",
  "aggregate",
  "join",
  "union",
  "fuzzy",
  "window",
  "pivot",
  "unpivot",
  "json",
  "timeseries",
  "geo",
  "health_check",
  "custom_sql",
  "custom_js",
  "object_type",
  "link_type",
  "define",
  "use",
]);

const CLAUSE_AND_OP_KEYWORDS = new Set([
  "is",
  "be",
  "not",
  "null",
  "and",
  "or",
  "to",
  "like",
  "ilike",
  "between",
  "at",
  "least",
  "most",
  "one",
  "of",
  "matches",
  "unique",
  "keep",
  "drop",
  "rename",
  "by",
  "order",
  "type",
  "on",
  "suffix",
  "distinct",
  "algo",
  "threshold",
  "best_only",
  "partition",
  "value",
  "agg",
  "columns",
  "name",
  "cast_varchar",
  "op",
  "time",
  "values",
  "interval",
  "lat",
  "lon",
  "ref",
  "radius",
  "alias",
  "bbox",
  "pk",
  "title",
  "properties",
  "link",
  "from",
  "color",
]);

const BUILTIN_TYPES_AND_ENUMS = new Set([
  "varchar",
  "bigint",
  "double",
  "date",
  "timestamp",
  "boolean",
  "inner",
  "left",
  "right",
  "full",
  "semi",
  "anti",
  "asc",
  "desc",
  "jaro_winkler",
  "levenshtein",
  "resample",
  "moving_average",
  "delta",
  "fill_forward",
  "distance",
  "radius_filter",
  "bbox_filter",
  "blue",
  "sky",
  "cyan",
  "purple",
  "violet",
  "green",
  "emerald",
  "amber",
  "yellow",
  "orange",
  "pink",
  "rose",
  "red",
]);

const BUILTIN_FUNCTIONS = new Set([
  "sum",
  "avg",
  "min",
  "max",
  "count",
  "count_distinct",
  "list",
  "row_number",
  "rank",
  "dense_rank",
  "lag",
  "lead",
  "cumulative_sum",
  "moving_avg",
  "trim",
  "collapse_spaces",
  "lower",
  "upper",
  "title",
  "coalesce",
  "extract",
  "unnest",
  "flatten",
]);

const BOOLEAN_LITERALS = new Set(["true", "false"]);

const siftStreamLanguage = StreamLanguage.define<SiftStreamState>({
  name: "sift-dsl",
  startState: () => ({ inTripleString: false }),
  token(stream: StringStream, state: SiftStreamState): string | null {
    if (state.inTripleString) {
      while (!stream.eol()) {
        if (stream.match('"""')) {
          state.inTripleString = false;
          return "string";
        }
        stream.next();
      }
      return "string";
    }

    if (stream.eatSpace()) {
      return null;
    }

    // Line comment
    if (stream.match("//")) {
      stream.skipToEnd();
      return "lineComment";
    }

    // Triple-quoted string
    if (stream.match('"""')) {
      state.inTripleString = true;
      while (!stream.eol()) {
        if (stream.match('"""')) {
          state.inTripleString = false;
          break;
        }
        stream.next();
      }
      return "string";
    }

    // Double-quoted string
    if (stream.peek() === '"') {
      stream.next();
      let escaped = false;
      while (!stream.eol()) {
        const ch = stream.next();
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          break;
        }
      }
      return "string";
    }

    // Single-quoted SQL string (in formula expressions)
    if (stream.peek() === "'") {
      stream.next();
      while (!stream.eol()) {
        const ch = stream.next();
        if (ch === "'") {
          if (stream.peek() === "'") {
            stream.next();
          } else {
            break;
          }
        }
      }
      return "string";
    }

    // Hex color literal (#38bdf8)
    if (stream.match(/^#[0-9a-fA-F]{3,8}\b/)) {
      return "atom";
    }

    // Parameter reference ($min_amount, ${min_amount})
    if (stream.match(/^\$(?:\{[A-Za-z_][A-Za-z0-9_]*\}|[A-Za-z_][A-Za-z0-9_]*)/)) {
      return "variableName.special";
    }

    // Port access (.valid, .quarantine, .left, .right)
    if (stream.match(/\.[A-Za-z_][A-Za-z0-9_]*/)) {
      return "propertyName";
    }

    // Range operator (..)
    if (stream.match("..")) {
      return "operator";
    }

    // Numbers
    if (stream.match(/^-?\d+(?:\.\d+)?/)) {
      return "number";
    }

    // Multi-char operators
    if (stream.match(/^(?:~=|!=|>=|<=)/)) {
      return "operator";
    }

    // Single-char operators & punctuation
    if (stream.match(/^[><=!:*]/)) {
      return "operator";
    }
    if (stream.match(/^[{}()[\],]/)) {
      return "punctuation";
    }

    // Identifiers & keywords
    if (
      stream.match(
        /^[A-Za-z_\u00C0-\u024F\u0400-\u04FF][A-Za-z0-9_\u00C0-\u024F\u0400-\u04FF]*/,
      )
    ) {
      const word = stream.current().toLowerCase();
      if (NODE_KIND_KEYWORDS.has(word)) {
        return "definitionKeyword";
      }
      if (BOOLEAN_LITERALS.has(word)) {
        return "bool";
      }
      if (BUILTIN_FUNCTIONS.has(word)) {
        return "function";
      }
      if (BUILTIN_TYPES_AND_ENUMS.has(word)) {
        return "typeName";
      }
      if (CLAUSE_AND_OP_KEYWORDS.has(word)) {
        return "keyword";
      }
      return "variableName";
    }

    stream.next();
    return null;
  },
});

const siftHighlightStyle = HighlightStyle.define([
  {
    tag: tags.definitionKeyword,
    color: "var(--color-accent-text)",
    fontWeight: "600",
  },
  {
    tag: tags.keyword,
    color: "#8b5cf6",
    fontWeight: "500",
  },
  {
    tag: tags.typeName,
    color: "var(--color-warning)",
    fontWeight: "500",
  },
  {
    tag: tags.function(tags.variableName),
    color: "#0ea5e9",
  },
  {
    tag: tags.string,
    color: "var(--color-success)",
  },
  {
    tag: tags.number,
    color: "#d97706",
  },
  {
    tag: tags.bool,
    color: "#ec4899",
    fontWeight: "500",
  },
  {
    tag: tags.propertyName,
    color: "#0284c7",
  },
  {
    tag: tags.operator,
    color: "var(--color-text-muted)",
  },
  {
    tag: tags.punctuation,
    color: "var(--color-text-muted)",
  },
  {
    tag: tags.lineComment,
    color: "var(--color-text-subtle)",
    fontStyle: "italic",
  },
  {
    tag: tags.atom,
    color: "#ec4899",
    fontWeight: "600",
  },
  {
    tag: tags.special(tags.variableName),
    color: "#ec4899",
    fontWeight: "600",
  },
  {
    tag: tags.variableName,
    color: "var(--color-text-primary)",
  },
]);

const siftEditorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--color-bg-code)",
    color: "var(--color-text-primary)",
    fontFamily: "var(--font-mono)",
    fontSize: "12.5px",
  },
  ".cm-scroller": {
    overflow: "auto",
    lineHeight: "1.6",
    fontFamily: "var(--font-mono)",
  },
  ".cm-content": {
    caretColor: "var(--color-accent)",
    padding: "10px 0",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--color-accent)",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    {
      backgroundColor: "var(--color-accent-soft)",
    },
  ".cm-activeLine": {
    backgroundColor: "var(--color-bg-hover)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--color-bg-surface)",
    color: "var(--color-text-subtle)",
    borderRight: "1px solid var(--color-border-subtle)",
    fontSize: "11px",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--color-bg-hover)",
    color: "var(--color-text-primary)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--color-bg-surface)",
    border: "1px solid var(--color-border-default)",
    borderRadius: "var(--radius-sm)",
    boxShadow: "var(--shadow-menu)",
    color: "var(--color-text-primary)",
    fontFamily: "var(--font-sans)",
    fontSize: "var(--font-size-xs)",
  },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--color-accent-soft)",
    color: "var(--color-text-primary)",
  },
  ".cm-diagnostic-error": {
    borderLeft: "3px solid var(--color-danger)",
    backgroundColor: "var(--color-danger-bg)",
    color: "var(--color-text-primary)",
    padding: "4px 8px",
  },
  ".cm-lintRange-error": {
    textDecoration: "wavy underline var(--color-danger)",
  },
});

export function siftDslLanguageExtension(): Extension {
  return [
    siftStreamLanguage,
    syntaxHighlighting(siftHighlightStyle),
    siftEditorTheme,
  ];
}
