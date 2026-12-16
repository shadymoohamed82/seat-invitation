/**
 * Translate one SQLite-dialect statement to Postgres dialect.
 * Verified assumption: no `?` occurs inside a string literal in the
 * codebase's SQL (checked by grep), but the scanner skips single-quoted
 * literals anyway ('' is an escaped quote), so a literal 'what?' would
 * survive untouched.
 */
/**
 * Blank out string literals, quoted identifiers and comments so
 * token scans (placeholder counting, dialect guard) never match
 * inside them. Same skipping rules as the translator scanner below.
 */
export function stripSqlLiteralsAndComments(sql: string): string {
  let result = "";
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "'" || ch === '"') {
      result += " ";
      i++;
      while (i < sql.length) {
        if (sql[i] === ch) {
          if (sql[i + 1] === ch) {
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
      while (i < sql.length && sql[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
      i = Math.min(i + 2, sql.length);
      result += " ";
      continue;
    }
    result += ch;
    i++;
  }
  return result;
}

/** `?` placeholders outside literals/identifiers/comments. */
export function countPlaceholders(sql: string): number {
  return (stripSqlLiteralsAndComments(sql).match(/\?/g) ?? []).length;
}

/**
 * Dialect guard (hardening slice C). One SQL dialect is written for
 * both stores; the translator covers `?` and INSERT OR IGNORE only.
 * Anything below would either fail obscurely on the other store or
 * — worse — silently mean something different there (LIKE case
 * folding is handled at the call site; GLOB/COLLATE NOCASE have no
 * Postgres meaning at all). Refuse by name at the adapter boundary
 * so the author branches on `adapter.kind` explicitly, the way
 * FOR UPDATE / PRAGMA table_info / information_schema already do.
 * INSERT OR IGNORE is deliberately absent: it is translated.
 */
const SQLITE_ONLY: Array<[string, RegExp]> = [
  ["PRAGMA", /\bPRAGMA\b/i],
  ["GLOB", /\bGLOB\b/i],
  ["COLLATE NOCASE/RTRIM", /\bCOLLATE\s+(?:NOCASE|RTRIM)\b/i],
  ["INSERT OR REPLACE/ABORT/FAIL/ROLLBACK", /\bINSERT\s+OR\s+(?:REPLACE|ABORT|FAIL|ROLLBACK)\b/i],
  ["AUTOINCREMENT", /\bAUTOINCREMENT\b/i],
  ["sqlite_master/sqlite_sequence", /\bsqlite_(?:master|sequence|stat\d*)\b/i],
  ["strftime/datetime/julianday/unixepoch", /\b(?:strftime|datetime|julianday|unixepoch)\s*\(/i],
  ["printf/ifnull/iif/instr/typeof", /\b(?:printf|ifnull|iif|instr|typeof)\s*\(/i],
  ["last_insert_rowid/changes/total_changes", /\b(?:last_insert_rowid|changes|total_changes)\s*\(/i],
  ["randomblob/zeroblob", /\b(?:randomblob|zeroblob)\s*\(/i],
  ["ISNULL/NOTNULL postfix", /\b(?:ISNULL|NOTNULL)\b/i],
];

const PG_ONLY: Array<[string, RegExp]> = [
  ["$n placeholder", /\$\d+/],
  [":: cast", /::/],
  ["ILIKE", /\bILIKE\b/i],
  ["FOR UPDATE/SHARE", /\bFOR\s+(?:UPDATE|SHARE|NO\s+KEY\s+UPDATE|KEY\s+SHARE)\b/i],
  ["information_schema", /\binformation_schema\b/i],
  ["pg_* function/catalog", /\bpg_[a-z_]+\b/i],
  ["SET LOCAL", /\bSET\s+LOCAL\b/i],
];

function assertPortable(
  sql: string,
  table: Array<[string, RegExp]>,
  onlyOn: string,
): void {
  const bare = stripSqlLiteralsAndComments(sql);
  for (const [label, pattern] of table) {
    if (pattern.test(bare)) {
      throw new Error(
        `SQL is not portable to this store: ${label} is ${onlyOn}-only. ` +
          `Branch on adapter.kind explicitly instead of sending it to both stores.`,
      );
    }
  }
}

/** Refuse SQLite-only SQL before it reaches Postgres. */
export function assertPgCompatibleSql(sql: string): void {
  assertPortable(sql, SQLITE_ONLY, "SQLite");
}

/** Refuse Postgres-only SQL before it reaches SQLite. */
export function assertSqliteCompatibleSql(sql: string): void {
  assertPortable(sql, PG_ONLY, "Postgres");
}

export function translateSqliteToPg(sql: string): string {
  assertPgCompatibleSql(sql);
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

