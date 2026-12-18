/**
 * The "Attributes:" block of a docblock: entries, their declared union, range
 * and default, and the entries shared modules (format.ts, state.ts, bands.ts, …)
 * declare for the elements that import them.
 */
import ts from "typescript";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { TalosRange } from "./cem";
import { cleanDoc, oneLine, visit } from "./source";

export interface DocAttr { names: string[]; text: string }

/**
 * Parse the "Attributes…:" block of a component docblock. An entry starts at the
 * block's entry indent with a name list (`value`, `min / max`, `x1 y1 x2 y2`,
 * `warn/crit`), separated from its text by two spaces or " : "; deeper-indented
 * lines continue it. `known` resolves the "width / height px" case, where a
 * single space separates the names from the text.
 */
export function parseAttrBlock(doc: string, known: Set<string>): DocAttr[] {
  const lines = doc.split("\n");
  const start = lines.findIndex((l) => /^Attributes\b.*:\s*$/.test(l.trim()));
  if (start < 0) return [];
  const out: DocAttr[] = [];
  let indent = -1;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) break;
    const ind = line.length - line.trimStart().length;
    if (indent < 0) indent = ind;
    if (ind > indent && out.length) {
      out[out.length - 1].text += " " + line.trim();
      continue;
    }
    if (ind < indent) break;
    const entry = splitEntry(line.trim(), known);
    if (!entry) break;
    out.push(entry);
  }
  return out.map((e) => ({ ...e, text: oneLine(e.text) }));
}

function splitEntry(s: string, known: Set<string>): DocAttr | null {
  const colon = s.match(/^([a-z][a-z0-9-]*(?:\s*\/\s*[a-z][a-z0-9-]*)*)\s*:\s+(.*)$/);
  if (colon) return { names: colon[1].split("/").map((n) => n.trim()), text: colon[2] };
  const tokens = s.split(/(\s+)/);
  const names: string[] = [];
  let i = 0;
  for (; i < tokens.length; i += 2) {
    // "warn, crit, invert": a comma continues the list, for known attributes only.
    const comma = tokens[i].endsWith(",");
    const tok = comma ? tokens[i].slice(0, -1) : tokens[i];
    const parts = tok.split("/").filter(Boolean);
    const isList = tok === "/" || (parts.length > 0 && parts.every((p) => /^[a-z][a-z0-9-]*$/.test(p)));
    if (!isList || (comma && !parts.every((p) => known.has(p)))) break;
    if (tok !== "/") {
      const fresh = parts.filter((p) => !names.includes(p));
      const followsSlash = i >= 2 && (tokens[i - 2] === "/" || tokens[i - 2].endsWith(","));
      const wide = (tokens[i + 1] ?? "").length >= 2;
      // A name is accepted when it is a known attribute, follows a slash, or is
      // the first token and is followed by the two-space column gap.
      if (!(parts.every((p) => known.has(p)) || followsSlash || (names.length === 0 && wide))) break;
      names.push(...fresh);
    }
    if ((tokens[i + 1] ?? "").length >= 2) { i += 2; break; }
  }
  if (!names.length) return null;
  return { names, text: tokens.slice(i).join("").trim() };
}

/** The "(default …)" group with balanced parens, or null. */
export function defaultGroup(text: string): { start: number; end: number; inner: string } | null {
  const start = text.search(/\(default\b/);
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) {
      return { start, end: i + 1, inner: text.slice(start + "(default".length, i).replace(/^:?\s*/, "") };
    }
  }
  return { start, end: text.length, inner: text.slice(start + "(default".length).replace(/^:?\s*/, "") };
}

function unquote(v: string): string {
  return v.replace(/^"(.*)"$/, "$1");
}

/**
 * "(default X)" → per-name defaults; a "a / b" default splits across a two-name entry.
 * "(default: the idle label)", with a colon, is prose, not a value: no default.
 */
export function docDefaults(e: DocAttr): Map<string, string> {
  const g = defaultGroup(e.text);
  const map = new Map<string, string>();
  if (!g || /\(default:/.test(e.text.slice(g.start, g.end))) return map;
  const raw = g.inner.replace(/;.*$/, "").trim();
  const pieces = raw.split(/\s+\/\s+/);
  if (pieces.length === e.names.length && e.names.length > 1) e.names.forEach((n, i) => map.set(n, unquote(pieces[i])));
  else if (e.names.length === 1 || !/[/×,]/.test(raw)) e.names.forEach((n) => map.set(n, unquote(raw)));
  return map;
}

/**
 * `{"a" | "b"}` or `{number | "auto"}`: the declared type of an entry.
 * `{ICON_NAMES}` names a const string array the element file declares or imports.
 */
const UNION = /\{\s*((?:"[^"]*"|number|string|boolean)(?:\s*\|\s*(?:"[^"]*"|number|string|boolean))*|[A-Z][A-Z0-9_]*)\s*\}/;
/** `(range 48..320 step 8)`; a bound may name another attribute: `(range min..max step 1)`. */
const RANGE = /\(range\s+(-?[\d.]+|[a-z][a-z0-9-]*)\s*\.\.\s*(-?[\d.]+|[a-z][a-z0-9-]*)\s+step\s+([\d.]+)\)/;

export function docUnion(e: DocAttr): string | undefined {
  const m = e.text.match(UNION);
  return m ? m[1].split("|").map((t) => t.trim()).join(" | ") : undefined;
}

export function docRange(e: DocAttr): TalosRange | undefined {
  const m = e.text.match(RANGE);
  if (!m) return undefined;
  const bound = (b: string) => (/^-?[\d.]+$/.test(b) ? Number(b) : b);
  return { min: bound(m[1]), max: bound(m[2]), step: Number(m[3]) };
}

export function cleanAttrText(text: string): string {
  const g = defaultGroup(text);
  const t = (g ? text.slice(0, g.start) + text.slice(g.end) : text).replace(UNION, "").replace(RANGE, "");
  return oneLine(t.replace(/\((optional|flag|required|reactive|declarative seed)\)/g, ""))
    .replace(/\s+([.,;])/g, "$1")
    .replace(/^[\s,;:]+|[\s,;]+$/g, "");
}

/**
 * The "Attributes" entries of the shared modules the element file imports
 * (format.ts, state.ts, bands.ts, loop.ts, form.ts, talos-action.ts for
 * ACTION_ATTRS, …), by name. An element
 * inherits an entry for each attribute its own block does not document, so a
 * shared contract attribute declares its union, default and range once.
 */
const sharedCache = new Map<string, DocAttr[]>();

/** The union each shared module declares per attribute: file → name → type text. */
export function sharedUnions(file: string): Map<string, string> {
  const first = readFileSync(file, "utf8").match(/^\s*\/\*\*[\s\S]*?\*\//);
  const out = new Map<string, string>();
  for (const e of first ? parseAttrBlock(cleanDoc(first[0]), new Set()) : []) {
    const u = docUnion(e);
    if (u) for (const n of e.names) out.set(n, u);
  }
  return out;
}
export function sharedDocs(sf: ts.SourceFile, known: Set<string>): Map<string, DocAttr> {
  const out = new Map<string, DocAttr>();
  visit(sf, (n) => {
    if (!ts.isImportDeclaration(n) || !ts.isStringLiteral(n.moduleSpecifier) || !n.moduleSpecifier.text.startsWith("./")) return;
    const spec = n.moduleSpecifier.text;
    const file = join(dirname(sf.fileName), `${spec}.ts`);
    let entries = sharedCache.get(file);
    if (!entries) {
      const text = readFileSync(file, "utf8");
      const first = text.match(/^\s*\/\*\*[\s\S]*?\*\//);
      entries = first ? parseAttrBlock(cleanDoc(first[0]), new Set()) : [];
      sharedCache.set(file, entries);
    }
    for (const e of entries) for (const name of e.names) if (!out.has(name) && (known.size === 0 || known.has(name))) out.set(name, e);
  });
  return out;
}
