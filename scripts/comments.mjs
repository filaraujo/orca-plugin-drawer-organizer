import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const C_STYLE = /\.(ts|mts|cts|tsx|js|mjs|cjs|jsonc)$/;
const HASH = /(\.(py|sh|yml|yaml|toml)|(^|\/)\.git(ignore|attributes)|(^|\/)\.npmrc)$/;
const HTML = /\.html$/;

const DIRECTIVE =
  /^(#!|\/\/\/\s*<reference|\s*(eslint|prettier-ignore|@ts-|istanbul|c8 |v8 |@vite-ignore|#__PURE__|@__PURE__|@vitest-environment|biome-ignore|noqa|type:|pragma|-\*-|yaml-language-server|shellcheck|@license|@preserve|webpackIgnore|@jsx|BUNDLE\*\/$))/;

export function trackedFiles(cwd = ".") {
  return execFileSync("git", ["ls-files", "-z"], { cwd, encoding: "utf8" })
    .split("\0")
    .filter((f) => f && (C_STYLE.test(f) || HASH.test(f) || HTML.test(f)));
}

function lineAt(src, i) {
  let n = 1;
  for (let k = 0; k < i; k++) if (src.charCodeAt(k) === 10) n++;
  return n;
}

function cComments(src, base = 0) {
  const out = [];
  const braces = [];
  let i = 0;
  let prev = "";
  const regexAllowed = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]$/.test(prev) || /\b(return|typeof|case|do|else|in|of|void|yield|await|delete|throw|new)$/.test(prev);
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === "/" && d === "/") {
      const end = src.indexOf("\n", i);
      const stop = end === -1 ? src.length : end;
      out.push({ start: base + i, end: base + stop, text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (c === "/" && d === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out.push({ start: base + i, end: base + stop, text: src.slice(i, stop) });
      i = stop;
      continue;
    }
    if (c === "'" || c === '"') {
      i++;
      while (i < src.length && src[i] !== c && src[i] !== "\n") i += src[i] === "\\" ? 2 : 1;
      i++;
      prev = "x";
      continue;
    }
    if (c === "`") {
      i++;
      while (i < src.length && src[i] !== "`") {
        if (src[i] === "\\") i += 2;
        else if (src[i] === "$" && src[i + 1] === "{") {
          braces.push(0);
          i += 2;
          prev = "{";
          break;
        } else i++;
      }
      if (src[i] === "`") {
        i++;
        prev = "x";
      }
      continue;
    }
    if (c === "{" && braces.length) braces[braces.length - 1]++;
    if (c === "}" && braces.length) {
      if (braces[braces.length - 1] === 0) {
        braces.pop();
        i++;
        while (i < src.length && src[i] !== "`") {
          if (src[i] === "\\") i += 2;
          else if (src[i] === "$" && src[i + 1] === "{") {
            braces.push(0);
            i += 2;
            break;
          } else i++;
        }
        if (src[i] === "`") i++;
        prev = "x";
        continue;
      }
      braces[braces.length - 1]--;
    }
    if (c === "/" && regexAllowed()) {
      let k = i + 1;
      let cls = false;
      while (k < src.length && src[k] !== "\n") {
        if (src[k] === "\\") k++;
        else if (src[k] === "[") cls = true;
        else if (src[k] === "]") cls = false;
        else if (src[k] === "/" && !cls) break;
        k++;
      }
      if (src[k] === "/") {
        i = k + 1;
        prev = "x";
        continue;
      }
    }
    if (!/\s/.test(c)) {
      if (/[\w$]/.test(c)) {
        let k = i;
        while (k < src.length && /[\w$]/.test(src[k])) k++;
        prev = src.slice(i, k);
        i = k;
        continue;
      }
      prev = c;
    }
    i++;
  }
  return out;
}

function hashComments(src) {
  const out = [];
  src = src.replace(/^# \/\/\/ script\n(#.*\n)*?# \/\/\/$/m, (m) => m.replace(/[^\n]/g, " "));
  let quote = "";
  for (let k = 0; k < src.length; k++) {
    const ch = src[k];
    if (quote) {
      if (ch === "\\") k++;
      else if (src.startsWith(quote, k)) {
        k += quote.length - 1;
        quote = "";
      } else if (ch === "\n" && quote.length === 1) quote = "";
    } else if (src.startsWith('"""', k) || src.startsWith("'''", k)) {
      quote = src.slice(k, k + 3);
      k += 2;
    } else if ((ch === "'" || ch === '"') && /[\w\s=(,:[{]|^$/.test(src[k - 1] ?? "")) quote = ch;
    else if (ch === "#" && (k === 0 || /\s/.test(src[k - 1]))) {
      const end = src.indexOf("\n", k);
      const stop = end === -1 ? src.length : end;
      out.push({ start: k, end: stop, text: src.slice(k, stop) });
      k = stop - 1;
    }
  }
  return out;
}

function htmlComments(src) {
  const out = [];
  for (const m of src.matchAll(/<!--[\s\S]*?-->/g)) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  for (const m of src.matchAll(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const at = m.index + m[0].indexOf(">") + 1;
    out.push(...cComments(m[2], at));
  }
  return out;
}

export const isDirective = (text) => DIRECTIVE.test(text.replace(/^(\/\/|\/\*+|#)/, ""));

export function commentsIn(file, src = readFileSync(file, "utf8")) {
  const raw = C_STYLE.test(file) ? cComments(src) : HTML.test(file) ? htmlComments(src) : hashComments(src);
  const items = raw
    .filter((c) => !isDirective(c.text) && !(c.start === 0 && c.text.startsWith("#!")))
    .map((c) => ({ ...c, line: lineAt(src, c.start), endLine: lineAt(src, c.end) }))
    .sort((a, b) => a.start - b.start);
  const blocks = [];
  for (const c of items) {
    const last = blocks[blocks.length - 1];
    const own = src.slice(src.lastIndexOf("\n", c.start - 1) + 1, c.start).trim() === "";
    if (last && own && last.own && c.line === last.endLine + 1 && !c.text.startsWith("/*")) {
      last.endLine = c.endLine;
      last.text += "\n" + c.text;
    } else blocks.push({ line: c.line, endLine: c.endLine, own, text: c.text });
  }
  return blocks.map((b) => ({ line: b.line, endLine: b.endLine, lines: b.endLine - b.line + 1, text: b.text }));
}

export function countLines(cwd = ".") {
  const counts = {};
  for (const f of trackedFiles(cwd)) {
    const n = commentsIn(f, readFileSync(`${cwd}/${f}`, "utf8")).reduce((s, b) => s + b.lines, 0);
    if (n) counts[f] = n;
  }
  return counts;
}

export const BASELINE = "test/comments-baseline.json";

export function ratchet(cwd = ".") {
  const baseline = JSON.parse(readFileSync(`${cwd}/${BASELINE}`, "utf8"));
  const counts = countLines(cwd);
  const over = [];
  const under = [];
  for (const f of new Set([...Object.keys(baseline), ...Object.keys(counts)])) {
    const now = counts[f] ?? 0;
    const allowed = baseline[f] ?? 0;
    if (now > allowed) over.push(`${f}: ${now} comment lines, baseline ${allowed}`);
    if (now < allowed) under.push(`${f}: ${now} comment lines, baseline ${allowed}`);
  }
  return { over, under };
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv.includes("--update")) {
  const counts = Object.fromEntries(Object.entries(countLines()).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + "\n");
  console.log(`${BASELINE}: ${Object.values(counts).reduce((s, n) => s + n, 0)} comment lines in ${Object.keys(counts).length} files`);
}
