#!/usr/bin/env node
// Fails when a SQL file has unbalanced or malformed dollar quotes.
//
// Usage: node scripts/check-sql-dollar-tags.mjs [file-or-dir ...]
// Default target: supabase/migrations
//
// The scanner walks each file the way PostgreSQL's lexer does for the parts
// that matter here: it skips -- and /* */ comments, '...' and E'...' strings
// and "..." identifiers, then tracks $tag$ ... $tag$ bodies. It reports:
//   - a dollar-quoted body that is never closed (e.g. $fn$ opened, $ closed)
//   - a stray "$" outside any quote that is not a $1-style parameter
//     (the "$fn$ became $" failure from the master development plan)
//   - an unterminated string, identifier or block comment
// Untagged $$ bodies are allowed but listed, since tagged delimiters such as
// $fn$ or $body$ are preferred.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const TAG_START = /[A-Za-z_\u0080-￿]/;
const TAG_CHAR = /[A-Za-z0-9_\u0080-￿]/;
const IDENT_CHAR = /[A-Za-z0-9_$\u0080-￿]/;

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

// Returns the full delimiter ("$$" or "$tag$") starting at i, or null.
function readDollarTag(sql, i) {
  if (sql[i] !== "$") return null;
  let j = i + 1;
  if (sql[j] === "$") return "$$";
  if (!TAG_START.test(sql[j] ?? "")) return null;
  while (j < sql.length && TAG_CHAR.test(sql[j])) j++;
  return sql[j] === "$" ? sql.slice(i, j + 1) : null;
}

export function scanSql(sql) {
  const errors = [];
  const untagged = [];
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];

    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? n : end + 1;
      continue;
    }

    if (c === "/" && next === "*") {
      // PostgreSQL block comments nest.
      const start = i;
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (sql[i] === "/" && sql[i + 1] === "*") { depth++; i += 2; }
        else if (sql[i] === "*" && sql[i + 1] === "/") { depth--; i += 2; }
        else i++;
      }
      if (depth > 0) errors.push({ line: lineOf(sql, start), message: "unterminated /* block comment" });
      continue;
    }

    if (c === "'") {
      const start = i;
      const prev = sql[i - 1];
      const escapes = (prev === "E" || prev === "e") && !IDENT_CHAR.test(sql[i - 2] ?? "");
      i++;
      let closed = false;
      while (i < n) {
        if (escapes && sql[i] === "\\") { i += 2; continue; }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") { i += 2; continue; }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) errors.push({ line: lineOf(sql, start), message: "unterminated '...' string literal" });
      continue;
    }

    if (c === '"') {
      const start = i;
      i++;
      let closed = false;
      while (i < n) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') { i += 2; continue; }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) errors.push({ line: lineOf(sql, start), message: 'unterminated "..." quoted identifier' });
      continue;
    }

    if (c === "$") {
      // A "$" inside an identifier (e.g. foo$bar) is not a delimiter.
      if (IDENT_CHAR.test(sql[i - 1] ?? "")) { i++; continue; }

      if (/[0-9]/.test(next ?? "")) { i += 2; continue; } // $1 parameter

      const tag = readDollarTag(sql, i);
      if (!tag) {
        errors.push({
          line: lineOf(sql, i),
          message: "stray '$' outside a dollar-quoted body (was a tag like $fn$ shortened to $?)",
        });
        i++;
        continue;
      }

      const start = i;
      const close = sql.indexOf(tag, i + tag.length);
      if (close === -1) {
        errors.push({
          line: lineOf(sql, start),
          message: `dollar-quoted body opened with ${tag} is never closed`,
        });
        i = n;
        continue;
      }
      if (tag === "$$") untagged.push(lineOf(sql, start));
      i = close + tag.length;
      continue;
    }

    i++;
  }

  return { errors, untagged };
}

function collectSqlFiles(target, out) {
  const stat = statSync(target);
  if (stat.isDirectory()) {
    for (const name of readdirSync(target).sort()) collectSqlFiles(join(target, name), out);
  } else if (target.endsWith(".sql")) {
    out.push(target);
  }
  return out;
}

function main() {
  const targets = process.argv.slice(2);
  if (targets.length === 0) targets.push("supabase/migrations");

  const files = targets.flatMap((t) => collectSqlFiles(t, []));
  if (files.length === 0) {
    console.error(`No .sql files found in: ${targets.join(", ")}`);
    process.exit(1);
  }

  let failed = 0;
  for (const file of files) {
    const name = relative(process.cwd(), file);
    const { errors, untagged } = scanSql(readFileSync(file, "utf8"));
    for (const e of errors) {
      console.error(`${name}:${e.line}: ${e.message}`);
      if (process.env.GITHUB_ACTIONS) console.log(`::error file=${name},line=${e.line}::${e.message}`);
    }
    for (const line of untagged) {
      console.log(`${name}:${line}: note: untagged $$ body; prefer a tagged delimiter such as $fn$`);
    }
    if (errors.length) failed++;
  }

  if (failed) {
    console.error(`\nSQL dollar-quote check failed in ${failed} of ${files.length} file(s).`);
    process.exit(1);
  }
  console.log(`SQL dollar-quote check passed for ${files.length} file(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
