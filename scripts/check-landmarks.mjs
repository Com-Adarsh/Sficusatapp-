#!/usr/bin/env node
// Checks that every page has exactly one <main> landmark.
//
// Usage:
//   node scripts/check-landmarks.mjs           source check of app/**/*.tsx
//   node scripts/check-landmarks.mjs --built   also checks prerendered HTML in
//                                              .next/server/app (run after next build)
//
// Source rules (catch malformed JSX from automated edits before the build):
//   - <main> and </main> counts balance in every .tsx file
//   - no <main> is nested inside <PageShell>...</PageShell>, because
//     PageShell already provides one
//   - every page.tsx renders either <PageShell> or its own <main>
// Built rule:
//   - every prerendered page has exactly one <main> element
//
// Dynamic (server-rendered on demand) routes are not prerendered, so they are
// covered by the source rules only.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

// Framework fallbacks that never render page content.
const BUILT_ALLOWLIST = new Set(["_global-error.html"]);

const OPEN_MAIN = /<main(?=[\s>/])/g;
const CLOSE_MAIN = /<\/main\s*>/g;
const SELF_CLOSING_MAIN = /<main\b[^>]*\/>/g;
const PAGE_SHELL = /<PageShell(?=[\s>/])/;
const SHELL_OR_MAIN = /<PageShell\b[^>]*?(\/?)>|<\/PageShell\s*>|<main(?=[\s>/])/g;

// Returns the line numbers of <main> tags written inside <PageShell>...</PageShell>.
function mainsInsideShell(src) {
  const lines = [];
  let depth = 0;
  for (const m of src.matchAll(SHELL_OR_MAIN)) {
    const tag = m[0];
    if (tag.startsWith("</PageShell")) depth = Math.max(0, depth - 1);
    else if (tag.startsWith("<PageShell")) { if (m[1] !== "/") depth++; }
    else if (depth > 0) lines.push(src.slice(0, m.index).split("\n").length);
  }
  return lines;
}

function walk(dir, filter) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : walk(path, filter);
    return filter(entry.name) ? [path] : [];
  });
}

function stripJsComments(src) {
  // Keep newlines so reported line numbers still match the file.
  return src.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, "")).replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

function count(re, text) {
  return (text.match(re) || []).length;
}

function checkSources(errors) {
  const files = walk("app", (name) => name.endsWith(".tsx"));
  for (const file of files) {
    const name = relative(process.cwd(), file);
    if (name === join("app", "components", "PageShell.tsx")) continue;

    const src = stripJsComments(readFileSync(file, "utf8"));
    const opens = count(OPEN_MAIN, src) - count(SELF_CLOSING_MAIN, src);
    const closes = count(CLOSE_MAIN, src);
    const usesShell = PAGE_SHELL.test(src);

    if (opens !== closes) {
      errors.push(`${name}: ${opens} <main> opening tag(s) but ${closes} closing tag(s)`);
    }
    for (const line of mainsInsideShell(src)) {
      errors.push(`${name}:${line}: <main> nested inside <PageShell>, which already provides the main landmark`);
    }
    if (file.endsWith(`${sep}page.tsx`) && !usesShell && opens === 0) {
      errors.push(`${name}: page renders neither <PageShell> nor a <main> landmark`);
    }
  }
  return files.length;
}

function checkBuilt(errors) {
  const root = join(".next", "server", "app");
  if (!existsSync(root)) {
    errors.push(`${root} not found; run next build before --built`);
    return 0;
  }
  const files = walk(root, (name) => name.endsWith(".html"));
  for (const file of files) {
    const name = relative(root, file);
    if (BUILT_ALLOWLIST.has(name)) continue;
    const html = readFileSync(file, "utf8")
      .replace(/<script\b[\s\S]*?<\/script>/gi, "")
      .replace(/<template\b[\s\S]*?<\/template>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "");
    const mains = count(/<main(?=[\s>])/gi, html);
    if (mains !== 1) {
      errors.push(`.next/server/app/${name}: rendered page has ${mains} <main> landmarks, expected exactly 1`);
    }
  }
  if (files.length === 0) errors.push(`no prerendered HTML found in ${root}`);
  return files.length;
}

const errors = [];
const sourceCount = checkSources(errors);
const builtCount = process.argv.includes("--built") ? checkBuilt(errors) : 0;

if (errors.length) {
  for (const e of errors) {
    console.error(e);
    if (process.env.GITHUB_ACTIONS) console.log(`::error::${e}`);
  }
  console.error(`\nLandmark check failed with ${errors.length} problem(s).`);
  process.exit(1);
}

console.log(
  `Landmark check passed: ${sourceCount} source file(s)` +
    (builtCount ? `, ${builtCount} prerendered page(s)` : "") +
    ".",
);
