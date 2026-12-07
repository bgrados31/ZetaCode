export interface HighlightSpan {
  text: string;
  className?: string;
}

const JS_TS_KEYWORDS = new Set([
  "import",
  "export",
  "from",
  "default",
  "const",
  "let",
  "var",
  "function",
  "return",
  "if",
  "else",
  "for",
  "while",
  "switch",
  "case",
  "break",
  "continue",
  "try",
  "catch",
  "finally",
  "throw",
  "async",
  "await",
  "new",
  "class",
  "extends",
  "implements",
  "interface",
  "type",
  "enum",
  "readonly",
  "as",
  "in",
  "of",
  "typeof",
  "keyof",
  "void",
  "true",
  "false",
  "null",
  "undefined",
]);

const RUST_KEYWORDS = new Set([
  "use",
  "pub",
  "fn",
  "let",
  "mut",
  "const",
  "static",
  "struct",
  "enum",
  "impl",
  "trait",
  "for",
  "while",
  "loop",
  "if",
  "else",
  "match",
  "return",
  "async",
  "await",
  "move",
  "mod",
  "where",
  "crate",
  "self",
  "Self",
  "super",
  "true",
  "false",
  "unsafe",
  "extern",
  "as",
  "in",
  "ref",
]);

const SQL_KEYWORDS = new Set([
  "SELECT",
  "FROM",
  "WHERE",
  "CREATE",
  "TABLE",
  "INDEX",
  "IF",
  "NOT",
  "EXISTS",
  "PRIMARY",
  "KEY",
  "AUTOINCREMENT",
  "INTEGER",
  "TEXT",
  "REAL",
  "BLOB",
  "DATETIME",
  "DEFAULT",
  "CURRENT_TIMESTAMP",
  "NULL",
  "INSERT",
  "INTO",
  "VALUES",
  "UPDATE",
  "SET",
  "DELETE",
  "ON",
  "AND",
  "OR",
  "ORDER",
  "BY",
  "LIMIT",
  "JOIN",
  "LEFT",
  "INNER",
  "ALTER",
  "DROP",
  "UNIQUE",
  "REFERENCES",
]);

const PY_KEYWORDS = new Set([
  "def",
  "class",
  "import",
  "from",
  "as",
  "return",
  "if",
  "elif",
  "else",
  "for",
  "while",
  "in",
  "not",
  "and",
  "or",
  "try",
  "except",
  "finally",
  "with",
  "async",
  "await",
  "True",
  "False",
  "None",
  "pass",
  "raise",
  "yield",
]);

export function detectLanguageLabel(filePath: string): string {
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "ts":
      return "TypeScript";
    case "tsx":
      return "TSX";
    case "js":
    case "mjs":
      return "JavaScript";
    case "jsx":
      return "JSX";
    case "rs":
      return "Rust";
    case "sql":
      return "SQL";
    case "json":
      return "JSON";
    case "css":
      return "CSS";
    case "html":
      return "HTML";
    case "md":
      return "Markdown";
    case "py":
      return "Python";
    case "toml":
      return "TOML";
    case "yml":
    case "yaml":
      return "YAML";
    case "sh":
    case "ps1":
      return "Shell";
    default:
      return ext ? ext.toUpperCase() : "TEXT";
  }
}

function getKeywordSet(ext: string): Set<string> | null {
  if (["ts", "tsx", "js", "jsx", "mjs", "cjs"].includes(ext)) return JS_TS_KEYWORDS;
  if (ext === "rs") return RUST_KEYWORDS;
  if (ext === "sql") return SQL_KEYWORDS;
  if (ext === "py") return PY_KEYWORDS;
  return null;
}

/**
 * Lightweight, zero-dependency line tokenizer using ZetaCode semantic `--zc-syn-*` tokens.
 */
export function highlightCodeLine(line: string, filePath: string): HighlightSpan[] {
  if (!line) return [{ text: " " }];

  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  const trimmed = line.trimStart();

  // Full-line comments
  if (
    trimmed.startsWith("//") ||
    (ext === "sql" && trimmed.startsWith("--")) ||
    (["py", "sh", "toml", "yaml", "yml"].includes(ext) && trimmed.startsWith("#")) ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("*")
  ) {
    return [{ text: line, className: "text-syn-comment italic" }];
  }

  const keywords = getKeywordSet(ext);
  const spans: HighlightSpan[] = [];
  const tokenRegex =
    /(\/\/.*$|--.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      spans.push({ text: line.slice(lastIdx, match.index) });
    }

    const tok = match[0];
    let cls: string | undefined;

    if (tok.startsWith("//") || (ext === "sql" && tok.startsWith("--"))) {
      cls = "text-syn-comment italic";
    } else if (
      tok.startsWith('"') ||
      tok.startsWith("'") ||
      tok.startsWith("`")
    ) {
      // JSON keys vs string values
      const after = line.slice(match.index + tok.length).trimStart();
      cls = ext === "json" && after.startsWith(":") ? "text-syn-fn" : "text-syn-str";
    } else if (/^\d/.test(tok)) {
      cls = "text-syn-num";
    } else if (
      keywords &&
      (ext === "sql" ? keywords.has(tok.toUpperCase()) : keywords.has(tok))
    ) {
      cls = "text-syn-kw font-medium";
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok) && tok.length > 1) {
      cls = "text-syn-type";
    } else if (line[match.index + tok.length] === "(") {
      cls = "text-syn-fn";
    }

    spans.push({ text: tok, className: cls });
    lastIdx = match.index + tok.length;
  }

  if (lastIdx < line.length) {
    spans.push({ text: line.slice(lastIdx) });
  }

  return spans;
}
