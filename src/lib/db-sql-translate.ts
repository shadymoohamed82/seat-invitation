/**
 * Translate one SQLite-dialect statement to Postgres dialect.
 * Verified assumption: no `?` occurs inside a string literal in the
 * codebase's SQL (checked by grep), but the scanner skips single-quoted
 * literals anyway ('' is an escaped quote), so a literal 'what?' would
 * survive untouched.
 */
export function translateSqliteToPg(sql: string): string {
  let out = sql;
  const ignore = /^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(out);
  if (ignore) out = out.replace(/INSERT\s+OR\s+IGNORE\s+INTO/i, "INSERT INTO");
  // Scanner: `?` is a placeholder only outside single-quoted literals, double-quoted identifiers, and -- / /* */ comments.
  // (DB slice C: the old scanner only skipped single quotes, so a `?` in a comment or identifier shifted every later $n and the
  // query bound the wrong params on Postgres while SQLite was fine.)
  let result = "";
  let n = 0;
  let i = 0;
  while (i < out.length) {
    const ch = out[i];
    const next = out[i + 1];
    if (ch === "'" || ch === '"') {
      result += ch;
      i++;
      while (i < out.length) {
        result += out[i];
        if (out[i] === ch) {
          if (out[i + 1] === ch) {
            result += ch;
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "-" && next === "-") {
      while (i < out.length && out[i] !== "\n") result += out[i++];
      continue;
    }
    if (ch === "/" && next === "*") {
      result += "/*";
      i += 2;
      while (i < out.length && !(out[i] === "*" && out[i + 1] === "/")) {
        result += out[i++];
      }
      if (i < out.length) {
        result += "*/";
        i += 2;
      }
      continue;
    }
    if (ch === "?") {
      n++;
      result += `$${n}`;
      i++;
      continue;
    }
    result += ch;
    i++;
  }
  if (ignore) {
    // ON CONFLICT belongs before RETURNING (and before a trailing semicolon); appending it at the very end produced invalid
    // Postgres for INSERT OR IGNORE ... RETURNING.
    const semi = /;\s*$/.test(result);
    let body = semi ? result.replace(/;\s*$/, "") : result;
    const returning = /\bRETURNING\b/i.exec(body);
    body = returning
      ? `${body.slice(0, returning.index)}ON CONFLICT DO NOTHING ${body.slice(returning.index)}`
      : `${body.trimEnd()} ON CONFLICT DO NOTHING`;
    result = semi ? `${body};` : body;
  }
  return result;
}

