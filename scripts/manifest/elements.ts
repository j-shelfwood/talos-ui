/**
 * Custom Elements Manifest (schema 2.1.0) extractor for src/wc.
 *
 * Written instead of @custom-elements-manifest/analyzer 0.11.0 because that
 * analyzer only follows `customElements.define()` with the class declared in
 * the same file (talos registers through `define()` in register.ts), reads
 * attribute and part docs only from `@attr` / `@part` JSDoc tags (talos
 * documents attributes in a free-form "Attributes:" block and declares parts in
 * template strings and `setAttribute("part", …)`), and resolves event names only
 * from a string literal passed straight to `new CustomEvent` inside a method
 * (talos-orbital routes both of its events through a private `emit(type, …)`).
 */
import ts from "typescript";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

export interface CemType { text: string }
/**
 * The control range of a numeric attribute (custom field `x-talos-range`): a
 * bound is a number or the name of another attribute of the same element
 * (`warn` runs from the element's `min` to its `max`).
 */
export interface TalosRange { min: number | string; max: number | string; step: number }
export interface CemAttribute {
  name: string;
  type?: CemType;
  default?: string;
  "x-talos-range"?: TalosRange;
  description?: string;
  fieldName?: string;
  deprecated?: boolean | string;
}
export interface CemParameter { name: string; type?: CemType; optional?: boolean }
export interface CemMember {
  kind: "method" | "field";
  name: string;
  description?: string;
  type?: CemType;
  readonly?: boolean;
  parameters?: CemParameter[];
  return?: { type: CemType };
}
export interface CemEvent { name: string; type: CemType; description?: string }
export interface CemNamed { name: string; description?: string; default?: string }
export interface CemElement {
  kind: "class";
  customElement: true;
  name: string;
  tagName: string;
  summary: string;
  description: string;
  superclass: { name: string };
  attributes: CemAttribute[];
  members: CemMember[];
  events: CemEvent[];
  cssParts: CemNamed[];
  cssProperties: CemNamed[];
  slots: CemNamed[];
}
export interface CemModule {
  kind: "javascript-module";
  path: string;
  declarations: CemElement[];
  exports: Array<
    | { kind: "js"; name: string; declaration: { name: string; module: string } }
    | { kind: "custom-element-definition"; name: string; declaration: { name: string; module: string } }
  >;
}
export interface Cem { schemaVersion: string; readme: string; modules: CemModule[] }

/** tag → class name, from every `define("tag", Class)` call in the barrel and the per-tag entries. */
export function registeredTags(root: string): Map<string, string> {
  const files = [
    join(root, "src/wc/index.ts"),
    ...readdirSync(join(root, "src/wc/register"))
      .filter((f) => f.endsWith(".ts"))
      .sort()
      .map((f) => join(root, "src/wc/register", f)),
  ];
  const tags = new Map<string, string>();
  for (const file of files) {
    const sf = parse(file);
    visit(sf, (node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "define" &&
        node.arguments.length === 2 &&
        ts.isStringLiteral(node.arguments[0]) &&
        ts.isIdentifier(node.arguments[1])
      ) {
        const tag = node.arguments[0].text;
        const cls = node.arguments[1].text;
        const prev = tags.get(tag);
        if (prev && prev !== cls) throw new Error(`${tag} is defined as both ${prev} and ${cls}`);
        tags.set(tag, cls);
      }
    });
  }
  return tags;
}

/** Tags defined in the barrel but with no per-tag entry, or the reverse. */
export function registrationGaps(root: string): string[] {
  const barrel = new Set<string>();
  visit(parse(join(root, "src/wc/index.ts")), (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "define" && ts.isStringLiteral(n.arguments[0])) {
      barrel.add(n.arguments[0].text);
    }
  });
  const entries = new Set(
    readdirSync(join(root, "src/wc/register")).filter((f) => f.endsWith(".ts")).map((f) => f.replace(/\.ts$/, "")),
  );
  const gaps: string[] = [];
  for (const t of barrel) if (!entries.has(t)) gaps.push(`${t}: no src/wc/register/${t}.ts`);
  for (const t of entries) if (!barrel.has(t)) gaps.push(`${t}: not defined in src/wc/index.ts`);
  return gaps.sort();
}

export function buildManifest(root: string): Cem {
  const tags = registeredTags(root);
  const modules: CemModule[] = [];
  for (const [tag, cls] of [...tags].sort(([a], [b]) => a.localeCompare(b))) {
    const file = join(root, "src/wc", `${tag}.ts`);
    const el = extractElement(file, tag, cls);
    const path = `dist/wc/${tag}.js`;
    modules.push({
      kind: "javascript-module",
      path,
      declarations: [el],
      exports: [
        { kind: "js", name: cls, declaration: { name: cls, module: path } },
        { kind: "custom-element-definition", name: tag, declaration: { name: cls, module: path } },
      ],
    });
  }
  return { schemaVersion: "2.1.0", readme: "README.md", modules };
}

// ---------------------------------------------------------------------------

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
}

function visit(node: ts.Node, fn: (n: ts.Node) => void): void {
  fn(node);
  node.forEachChild((c) => visit(c, fn));
}

const LIFECYCLE = new Set([
  "connectedCallback",
  "disconnectedCallback",
  "attributeChangedCallback",
  "adoptedCallback",
]);

function isPrivate(m: ts.ClassElement): boolean {
  if (m.name && ts.isPrivateIdentifier(m.name)) return true;
  const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) ?? [] : [];
  return mods.some(
    (x) => x.kind === ts.SyntaxKind.PrivateKeyword || x.kind === ts.SyntaxKind.ProtectedKeyword,
  );
}
function isStatic(m: ts.ClassElement): boolean {
  const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) ?? [] : [];
  return mods.some((x) => x.kind === ts.SyntaxKind.StaticKeyword);
}

/** The cleaned text of the `/** … *\/` comment directly before a node. */
function leadingDoc(node: ts.Node, sf: ts.SourceFile): string {
  const ranges = ts.getLeadingCommentRanges(sf.text, node.getFullStart()) ?? [];
  const doc = ranges.filter((r) => sf.text.startsWith("/**", r.pos)).pop();
  return doc ? cleanDoc(sf.text.slice(doc.pos, doc.end)) : "";
}

/** Strip the comment frame; keep line structure and indentation after "* ". */
function cleanDoc(raw: string): string {
  return raw
    .replace(/^\/\*\*\s?/, "")
    .replace(/\s*\*\/$/, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\* ?/, "").replace(/^\s*\*$/, ""))
    .join("\n")
    .trim();
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** First paragraph, with a leading `<tag …>` usage line and "<tag> — " prefix removed. */
function describe(doc: string, tag: string): { summary: string; description: string } {
  const paras = doc.split(/\n\s*\n/);
  let first = paras[0] ?? "";
  const lines = first.split("\n");
  if (lines[0] && new RegExp(`^<${tag}[^>]*>\\s*$`).test(lines[0].trim())) lines.shift();
  first = oneLine(lines.join(" ")).replace(new RegExp(`^<${tag}>\\s*[—-]\\s*`), "");
  first = first.charAt(0).toUpperCase() + first.slice(1);
  const sentence = first.match(/^(.+?[.!?])(\s|$)/);
  let summary = sentence ? sentence[1] : first;
  // A long first sentence keeps its head clause: "A labelled statistic cell: an eyebrow …" → "A labelled statistic cell."
  if (summary.length > 110) {
    const head = summary.split(/:\s|\s[—–]\s|\s\(/)[0].replace(/[,;]$/, "");
    if (head.length < summary.length) summary = `${head}.`;
  }
  return { summary, description: first };
}

interface DocAttr { names: string[]; text: string }

/**
 * Parse the "Attributes…:" block of a component docblock. An entry starts at the
 * block's entry indent with a name list (`value`, `min / max`, `x1 y1 x2 y2`,
 * `warn/crit`), separated from its text by two spaces or " : "; deeper-indented
 * lines continue it. `known` resolves the "width / height px" case, where a
 * single space separates the names from the text.
 */
function parseAttrBlock(doc: string, known: Set<string>): DocAttr[] {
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
function defaultGroup(text: string): { start: number; end: number; inner: string } | null {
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
function docDefaults(e: DocAttr): Map<string, string> {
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

function docUnion(e: DocAttr): string | undefined {
  const m = e.text.match(UNION);
  return m ? m[1].split("|").map((t) => t.trim()).join(" | ") : undefined;
}

function docRange(e: DocAttr): TalosRange | undefined {
  const m = e.text.match(RANGE);
  if (!m) return undefined;
  const bound = (b: string) => (/^-?[\d.]+$/.test(b) ? Number(b) : b);
  return { min: bound(m[1]), max: bound(m[2]), step: Number(m[3]) };
}

function cleanAttrText(text: string): string {
  const g = defaultGroup(text);
  const t = (g ? text.slice(0, g.start) + text.slice(g.end) : text).replace(UNION, "").replace(RANGE, "");
  return oneLine(t.replace(/\((optional|flag|required|reactive|declarative seed)\)/g, ""))
    .replace(/\s+([.,;])/g, "$1")
    .replace(/^[\s,;:]+|[\s,;]+$/g, "");
}

interface CodeRead { kind: "num" | "has" | "get"; fallback?: string }

function isThisCall(n: ts.Node, method: string): n is ts.CallExpression {
  return (
    ts.isCallExpression(n) &&
    ts.isPropertyAccessExpression(n.expression) &&
    n.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
    n.expression.name.text === method
  );
}

/** Is this expression's value fed to parseFloat / parseInt / Number? */
function parsedAsNumber(n: ts.Node): boolean {
  let p: ts.Node = n;
  while (p.parent && (ts.isBinaryExpression(p.parent) || ts.isParenthesizedExpression(p.parent))) p = p.parent;
  const call = p.parent;
  return !!call && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && ["parseFloat", "parseInt", "Number"].includes(call.expression.text);
}

/** `const low = this.getAttribute("low")` later passed to parseFloat / parseInt / Number. */
function variableParsedAsNumber(call: ts.CallExpression): boolean {
  let p: ts.Node = call;
  while (p.parent && (ts.isBinaryExpression(p.parent) || ts.isParenthesizedExpression(p.parent))) p = p.parent;
  const decl = p.parent;
  if (!decl || !ts.isVariableDeclaration(decl) || !ts.isIdentifier(decl.name)) return false;
  const id = decl.name.text;
  let scope: ts.Node | undefined = decl.parent;
  while (scope && !ts.isBlock(scope)) scope = scope.parent;
  let numeric = false;
  if (scope) {
    visit(scope, (n) => {
      if (numeric || !ts.isIdentifier(n) || n.text !== id || n === decl.name) return;
      if (parsedAsNumber(n)) numeric = true;
    });
  }
  return numeric;
}

/** The string literals a parameter type admits: "a" | "b", or (typeof LIST)[number]. */
function admittedNames(type: ts.TypeNode | undefined, cls: ts.ClassDeclaration): string[] {
  if (!type) return [];
  const sf = cls.getSourceFile();
  if (ts.isUnionTypeNode(type)) return type.types.flatMap((t) => admittedNames(t, cls));
  if (ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal)) return [type.literal.text];
  if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName)) {
    const id = type.typeName.text;
    let alias: ts.TypeAliasDeclaration | undefined;
    visit(sf, (n) => {
      if (!alias && ts.isTypeAliasDeclaration(n) && n.name.text === id) alias = n;
    });
    return alias ? admittedNames(alias.type, cls) : [];
  }
  if (ts.isParenthesizedTypeNode(type)) return admittedNames(type.type, cls);
  if (ts.isIndexedAccessTypeNode(type) && ts.isTypeQueryNode(stripParens(type.objectType))) {
    const q = stripParens(type.objectType) as ts.TypeQueryNode;
    if (ts.isIdentifier(q.exprName)) {
      const id = q.exprName.text;
      let init: ts.Expression | undefined;
      visit(sf, (n) => {
        if (!init && ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === id) init = n.initializer;
      });
      while (init && (ts.isAsExpression(init) || ts.isSatisfiesExpression(init))) init = init.expression;
      if (init && ts.isArrayLiteralExpression(init)) return literalStrings(init, cls);
    }
  }
  return [];
}
function stripParens(t: ts.TypeNode): ts.TypeNode {
  return ts.isParenthesizedTypeNode(t) ? stripParens(t.type) : t;
}

/**
 * Attribute reads in the class body: `num(this, "x", d)`, `bandOf(this, …)`
 * (warn / crit / invert), `this.getAttribute("x")` (numeric when parsed), and
 * private numeric readers such as `dim(attr, fallback)` resolved at their call
 * sites or through a literal-union parameter type.
 */
function codeReads(cls: ts.ClassDeclaration): Map<string, CodeRead[]> {
  const reads = new Map<string, CodeRead[]>();
  const add = (name: string, r: CodeRead) => reads.set(name, [...(reads.get(name) ?? []), r]);

  // Private helpers that read the attribute named by a parameter and parse it as a number.
  const numericReaders = new Map<string, number>();
  for (const m of cls.members) {
    if (!ts.isMethodDeclaration(m) || !m.body) continue;
    const params = m.parameters.map((p) => p.name.getText());
    let paramIdx = -1;
    let numeric = /\bnumber\b/.test(m.type?.getText() ?? "");
    visit(m.body, (n) => {
      if (isThisCall(n, "getAttribute") && n.arguments[0] && ts.isIdentifier(n.arguments[0])) {
        const i = params.indexOf(n.arguments[0].text);
        if (i >= 0) {
          paramIdx = i;
          if (parsedAsNumber(n)) numeric = true;
        }
      }
    });
    if (paramIdx >= 0 && numeric) {
      numericReaders.set(m.name.getText(), paramIdx);
      for (const name of admittedNames(m.parameters[paramIdx].type, cls)) add(name, { kind: "num" });
    }
  }

  visit(cls, (n) => {
    if (!ts.isCallExpression(n)) return;
    const callee = n.expression;
    const [a0, a1, a2] = n.arguments;
    if (ts.isIdentifier(callee) && callee.text === "num" && a0?.kind === ts.SyntaxKind.ThisKeyword && a1 && ts.isStringLiteral(a1)) {
      add(a1.text, { kind: "num", fallback: a2?.getText() });
    }
    if (ts.isIdentifier(callee) && callee.text === "bandOf" && a0?.kind === ts.SyntaxKind.ThisKeyword) {
      add("warn", { kind: "num" });
      add("crit", { kind: "num" });
      add("invert", { kind: "has" });
    }
    if (isThisCall(n, "getAttribute") && a0 && ts.isStringLiteral(a0)) {
      let fallback: string | undefined;
      if (ts.isBinaryExpression(n.parent) && n.parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && ts.isStringLiteral(n.parent.right)) {
        fallback = n.parent.right.text || undefined;
      }
      add(a0.text, parsedAsNumber(n) || variableParsedAsNumber(n) ? { kind: "num", fallback } : { kind: "get" });
    }
    if (isThisCall(n, "hasAttribute") && a0 && ts.isStringLiteral(a0)) add(a0.text, { kind: "has" });
    for (const [helper, idx] of numericReaders) {
      const arg = n.arguments[idx];
      if (isThisCall(n, helper) && arg && ts.isStringLiteral(arg)) {
        add(arg.text, { kind: "num", fallback: n.arguments[idx + 1]?.getText() });
      }
    }
  });
  return reads;
}

function observedAttributes(cls: ts.ClassDeclaration): string[] {
  for (const m of cls.members) {
    if (!isStatic(m) || !m.name || m.name.getText() !== "observedAttributes") continue;
    let arr: ts.ArrayLiteralExpression | undefined;
    if (ts.isGetAccessor(m) && m.body) {
      visit(m.body, (n) => {
        if (!arr && ts.isReturnStatement(n) && n.expression && ts.isArrayLiteralExpression(n.expression)) arr = n.expression;
      });
    } else if (ts.isPropertyDeclaration(m) && m.initializer && ts.isArrayLiteralExpression(m.initializer)) {
      arr = m.initializer;
    }
    if (!arr) throw new Error(`${cls.name?.text}: observedAttributes is not a literal array`);
    return literalStrings(arr, cls);
  }
  return [];
}

/** String elements of an array literal; `...NAME` spreads a `const NAME = [...]`
 *  declared in the same module or imported from a relative one (`format.ts`
 *  FORMAT_ATTRS, `state.ts` STATE_ATTRS). */
function literalStrings(arr: ts.ArrayLiteralExpression, cls: ts.ClassDeclaration): string[] {
  const out: string[] = [];
  for (const e of arr.elements) {
    if (ts.isStringLiteral(e)) out.push(e.text);
    else if (ts.isSpreadElement(e) && ts.isIdentifier(e.expression)) {
      const id = e.expression.text;
      const init = constArray(cls.getSourceFile(), id);
      if (!init) throw new Error(`${cls.name?.text}: cannot resolve ...${id}`);
      out.push(...literalStrings(init, cls));
    } else throw new Error(`${cls.name?.text}: non-literal observed attribute ${e.getText()}`);
  }
  return out;
}

/** The array literal a `const id` holds in `sf`, following one relative import. */
function constArray(sf: ts.SourceFile, id: string): ts.ArrayLiteralExpression | undefined {
  const init = constInit(sf, id);
  return init && ts.isArrayLiteralExpression(init) ? init : undefined;
}

/** The initializer of a `const id` in `sf`, following one relative import. */
function constInit(sf: ts.SourceFile, id: string): ts.Expression | undefined {
  let init: ts.Expression | undefined;
  let from: string | undefined;
  visit(sf, (n) => {
    if (!init && ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === id) init = n.initializer;
    if (
      !from && ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) &&
      n.moduleSpecifier.text.startsWith(".") && n.importClause?.namedBindings &&
      ts.isNamedImports(n.importClause.namedBindings) &&
      n.importClause.namedBindings.elements.some((s) => s.name.text === id && !s.propertyName)
    ) from = n.moduleSpecifier.text;
  });
  while (init && (ts.isAsExpression(init) || ts.isSatisfiesExpression(init))) init = init.expression;
  if (init) return init;
  if (!from) return undefined;
  return constInit(parse(join(dirname(sf.fileName), `${from}.ts`)), id);
}

/** `part="a b"` in string/template literals, and `x.setAttribute("part", "a")`. */
function parts(sf: ts.SourceFile): string[] {
  const found = new Set<string>();
  visit(sf, (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      for (const m of n.text.matchAll(/\bpart="([^"$]+)"/g)) m[1].split(/\s+/).filter(Boolean).forEach((p) => found.add(p));
    }
    if (
      ts.isCallExpression(n) &&
      ts.isPropertyAccessExpression(n.expression) &&
      n.expression.name.text === "setAttribute" &&
      n.arguments.length === 2 &&
      ts.isStringLiteral(n.arguments[0]) &&
      n.arguments[0].text === "part" &&
      ts.isStringLiteral(n.arguments[1])
    ) {
      n.arguments[1].text.split(/\s+/).filter(Boolean).forEach((p) => found.add(p));
    }
  });
  return [...found].sort();
}

function slots(sf: ts.SourceFile): CemNamed[] {
  const found = new Map<string, CemNamed>();
  visit(sf, (n) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      for (const m of n.text.matchAll(/<slot\b([^>]*)>/g)) {
        const name = m[1].match(/\bname="([^"]+)"/)?.[1] ?? "";
        found.set(name, { name, description: name ? `Named slot "${name}".` : "Default slot." });
      }
    }
  });
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** `var(--talos-x[, fallback])` references in the component's styles. */
function cssProperties(sf: ts.SourceFile): CemNamed[] {
  const props = new Map<string, CemNamed>();
  for (const m of sf.text.matchAll(/var\(\s*(--talos-[a-z0-9-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g)) {
    const name = m[1];
    const fallback = m[2]?.trim();
    const prev = props.get(name);
    if (!prev) props.set(name, fallback ? { name, default: fallback } : { name });
    else if (!prev.default && fallback) prev.default = fallback;
  }
  return [...props.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Detail shape of `new CustomEvent(name, { detail })`, as type text. */
function detailType(opts: ts.Expression | undefined, scope: ts.Node): string {
  if (!opts || !ts.isObjectLiteralExpression(opts)) return "CustomEvent";
  const prop = opts.properties.find((p) => p.name && p.name.getText() === "detail");
  if (!prop) return "CustomEvent";
  let init: ts.Expression | undefined;
  if (ts.isShorthandPropertyAssignment(prop)) {
    // `{ detail }` — use the local variable's annotation or literal.
    let decl: ts.VariableDeclaration | undefined;
    visit(scope, (n) => {
      if (!decl && ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === "detail") decl = n;
    });
    if (decl?.type) return `CustomEvent<${decl.type.getText()}>`;
    init = decl?.initializer;
  } else if (ts.isPropertyAssignment(prop)) {
    init = prop.initializer;
  }
  if (init && ts.isObjectLiteralExpression(init)) {
    const keys = init.properties.map((p) => p.name?.getText()).filter(Boolean);
    return `CustomEvent<{ ${keys.join(", ")} }>`;
  }
  return "CustomEvent";
}

/** Events the element dispatches on itself: `this.dispatchEvent(new CustomEvent(…))`. */
function events(cls: ts.ClassDeclaration): CemEvent[] {
  const found = new Map<string, CemEvent>();
  const methods = new Map<string, ts.MethodDeclaration>();
  for (const m of cls.members) if (ts.isMethodDeclaration(m) && m.name) methods.set(m.name.getText(), m);

  visit(cls, (n) => {
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return;
    if (n.expression.name.text !== "dispatchEvent" || n.expression.expression.kind !== ts.SyntaxKind.ThisKeyword) return;
    const ev = n.arguments[0];
    if (!ev || !ts.isNewExpression(ev) || !ev.arguments?.length) return;
    const fn = enclosingFunction(n);
    const type = detailType(ev.arguments[1], fn ?? cls);
    const nameArg = ev.arguments[0];
    const names: string[] = [];
    if (ts.isStringLiteral(nameArg)) names.push(nameArg.text);
    else if (ts.isIdentifier(nameArg) && fn && ts.isMethodDeclaration(fn)) {
      // Routed through a helper: `private emit(type, …)` called as this.emit("talos:x", …).
      const idx = fn.parameters.findIndex((p) => p.name.getText() === nameArg.text);
      const helper = fn.name.getText();
      visit(cls, (c) => {
        if (
          idx >= 0 &&
          ts.isCallExpression(c) &&
          ts.isPropertyAccessExpression(c.expression) &&
          c.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
          c.expression.name.text === helper &&
          c.arguments[idx] &&
          ts.isStringLiteral(c.arguments[idx])
        ) {
          names.push((c.arguments[idx] as ts.StringLiteral).text);
        }
      });
    }
    if (!names.length) throw new Error(`${cls.name?.text}: cannot resolve the event name in ${n.getText()}`);
    for (const name of names) if (!found.has(name)) found.set(name, { name, type: { text: type }, description: "Bubbles and is composed." });
  });
  // A user value change goes through form.ts fireValueChange(this, detail): native input and change, then talos:change.
  visit(cls, (n) => {
    if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression) || n.expression.text !== "fireValueChange") return;
    const d = n.arguments[1];
    const keys = d && ts.isObjectLiteralExpression(d) ? d.properties.map((p) => p.name?.getText()).filter(Boolean) : [];
    const native = "Native, bubbling: what Livewire `wire:model` and Alpine `x-model` listen for before reading `.value`.";
    if (!found.has("input")) found.set("input", { name: "input", type: { text: "Event" }, description: `${native} Composed.` });
    if (!found.has("change")) found.set("change", { name: "change", type: { text: "Event" }, description: native });
    if (!found.has("talos:change")) {
      found.set("talos:change", { name: "talos:change", type: { text: keys.length ? `CustomEvent<{ ${keys.join(", ")} }>` : "CustomEvent" }, description: "Bubbles and is composed." });
    }
  });
  // The shared band event goes through bands.ts emitBand(this, …).
  visit(cls, (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "emitBand" && !found.has("talos:band")) {
      found.set("talos:band", {
        name: "talos:band",
        type: { text: "CustomEvent<BandEventDetail>" },
        description: "Fired when the band changes (not on first render): detail { from, to, value }. Bubbles and is composed.",
      });
    }
  });
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function enclosingFunction(n: ts.Node): ts.FunctionLikeDeclaration | undefined {
  let p: ts.Node | undefined = n.parent;
  // Skip arrow callbacks so a dispatch inside a listener still resolves to its method.
  while (p && !(ts.isMethodDeclaration(p) || ts.isConstructorDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p))) p = p.parent;
  return p as ts.FunctionLikeDeclaration | undefined;
}

function members(cls: ts.ClassDeclaration, sf: ts.SourceFile): CemMember[] {
  const out = new Map<string, CemMember>();
  for (const m of cls.members) {
    if (isPrivate(m) || isStatic(m) || !m.name) continue;
    const name = m.name.getText();
    const description = oneLine(leadingDoc(m, sf)) || undefined;
    if (ts.isMethodDeclaration(m)) {
      if (LIFECYCLE.has(name)) continue;
      out.set(name, {
        kind: "method",
        name,
        ...(description ? { description } : {}),
        parameters: m.parameters.map((p) => ({
          name: p.name.getText(),
          ...(p.type ? { type: { text: p.type.getText() } } : {}),
          ...(p.questionToken || p.initializer ? { optional: true } : {}),
        })),
        ...(m.type ? { return: { type: { text: m.type.getText() } } } : {}),
      });
    } else if (ts.isSetAccessor(m) || ts.isGetAccessor(m)) {
      const prev = out.get(name);
      const typeText = ts.isSetAccessor(m) ? m.parameters[0]?.type?.getText() : m.type?.getText();
      const field: CemMember = prev ?? { kind: "field", name, readonly: true };
      if (ts.isSetAccessor(m)) delete field.readonly;
      if (typeText && !field.type) field.type = { text: typeText };
      if (description && !field.description) field.description = description;
      out.set(name, field);
    } else if (ts.isPropertyDeclaration(m)) {
      out.set(name, {
        kind: "field",
        name,
        ...(m.type ? { type: { text: m.type.getText() } } : {}),
        ...(description ? { description } : {}),
      });
    }
  }
  return [...out.values()];
}

/**
 * Attributes validated against a literal list: `const v = this.getAttribute("x")`
 * followed by `[…].includes(v)` or `VALID.includes(v)` → `"a" | "b"`.
 */
function enumTypes(cls: ts.ClassDeclaration): Map<string, string> {
  const vars = new Map<string, string>();
  visit(cls, (n) => {
    if (!ts.isVariableDeclaration(n) || !ts.isIdentifier(n.name) || !n.initializer) return;
    let init: ts.Expression = n.initializer;
    if (ts.isBinaryExpression(init) && init.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) init = init.left;
    if (isThisCall(init, "getAttribute") && init.arguments[0] && ts.isStringLiteral(init.arguments[0])) vars.set(n.name.text, init.arguments[0].text);
  });
  const out = new Map<string, string>();
  visit(cls, (n) => {
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== "includes") return;
    const arg = n.arguments[0];
    if (!arg || !ts.isIdentifier(arg) || !vars.has(arg.text)) return;
    let list: ts.Expression | undefined = n.expression.expression;
    if (ts.isIdentifier(list)) {
      const id = list.text;
      list = undefined;
      visit(cls.getSourceFile(), (d) => {
        if (!list && ts.isVariableDeclaration(d) && ts.isIdentifier(d.name) && d.name.text === id) list = d.initializer;
      });
    }
    while (list && (ts.isAsExpression(list) || ts.isSatisfiesExpression(list))) list = list.expression;
    if (list && ts.isArrayLiteralExpression(list) && list.elements.every(ts.isStringLiteral)) {
      out.set(vars.get(arg.text)!, list.elements.map((e) => JSON.stringify((e as ts.StringLiteral).text)).join(" | "));
    }
  });
  return out;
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
function sharedDocs(sf: ts.SourceFile, known: Set<string>): Map<string, DocAttr> {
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

/**
 * The talos base classes `cls` extends (`class X extends FormControl`), nearest
 * first, each from the relative module it is imported from. `elementBase()`
 * ends the chain.
 */
function superclasses(cls: ts.ClassDeclaration, file: string): { cls: ts.ClassDeclaration; sf: ts.SourceFile }[] {
  const ext = cls.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression;
  if (!ext || !ts.isIdentifier(ext)) return [];
  let spec: string | undefined;
  visit(cls.getSourceFile(), (n) => {
    if (spec || !ts.isImportDeclaration(n) || !ts.isStringLiteral(n.moduleSpecifier)) return;
    const named = n.importClause?.namedBindings;
    if (named && ts.isNamedImports(named) && named.elements.some((e) => e.name.text === ext.text)) spec = n.moduleSpecifier.text;
  });
  if (!spec?.startsWith(".")) return [];
  const baseFile = join(dirname(file), `${spec}.ts`);
  const sf = parse(baseFile);
  let base: ts.ClassDeclaration | undefined;
  visit(sf, (n) => {
    if (ts.isClassDeclaration(n) && n.name?.text === ext.text) base = n;
  });
  if (!base) throw new Error(`${cls.name?.text}: base class ${ext.text} not found in ${baseFile}`);
  return [{ cls: base, sf }, ...superclasses(base, baseFile)];
}

/** Members of the class and its talos base classes; an own member replaces an inherited one of the same name. */
function inheritedMembers(c: ts.ClassDeclaration, sf: ts.SourceFile, file: string): CemMember[] {
  const out = new Map<string, CemMember>();
  for (const b of superclasses(c, file).reverse()) for (const m of members(b.cls, b.sf)) out.set(m.name, m);
  for (const m of members(c, sf)) out.set(m.name, m);
  return [...out.values()];
}

function extractElement(file: string, tag: string, clsName: string): CemElement {
  const sf = parse(file);
  let cls: ts.ClassDeclaration | undefined;
  visit(sf, (n) => {
    if (ts.isClassDeclaration(n) && n.name?.text === clsName) cls = n;
  });
  if (!cls) throw new Error(`${tag}: class ${clsName} not found in ${file}`);
  const c = cls as ts.ClassDeclaration;

  // The component doc: the first docblock that names the tag, else the class's own.
  const blocks = [...sf.text.matchAll(/\/\*\*[\s\S]*?\*\//g)].map((m) => cleanDoc(m[0]));
  const doc = blocks.find((b) => b.includes(`<${tag}`)) ?? leadingDoc(c, sf);
  const { summary, description } = describe(doc, tag);

  const observed = observedAttributes(c);
  const reads = codeReads(c);
  const enums = enumTypes(c);
  const known = new Set([...observed, ...reads.keys()]);
  const docAttrs = parseAttrBlock(doc, known);
  const docByName = new Map<string, DocAttr>();
  for (const e of docAttrs) for (const n of e.names) if (!docByName.has(n)) docByName.set(n, e);
  // A documented name inherits too: `static` is read inside motionOff(), not by the element's own code.
  const shared = sharedDocs(sf, new Set([...known, ...docByName.keys()]));
  for (const [n, e] of shared) if (!docByName.has(n)) docByName.set(n, e);

  const ignoredReads = new Set(["role", "aria-label", "tabindex", "data-band", "part", "class", "id", "style"]);
  const names: string[] = [...observed];
  for (const e of docAttrs) for (const n of e.names) if (!names.includes(n)) names.push(n);
  for (const n of reads.keys()) if (!names.includes(n) && !ignoredReads.has(n) && !n.startsWith("aria-") && !n.startsWith("data-")) names.push(n);

  const attributes: CemAttribute[] = names.map((name) => {
    // An own entry keeps its text and inherits what it leaves out from the shared module's.
    const s = shared.get(name);
    const d = docByName.get(name);
    const r = reads.get(name) ?? [];
    const text = d ? cleanAttrText(d.text) : "";
    const isFlag = [d, s].some((e) => !!e && /\(flag\)|^if present\b/i.test(e.text));
    let type = "string";
    const range = (d && docRange(d)) ?? (s && docRange(s));
    let enumType = (d && docUnion(d)) ?? (s && docUnion(s)) ?? enums.get(name);
    if (enumType && /^[A-Z][A-Z0-9_]*$/.test(enumType)) {
      // A const string array, or the keys of a const object (ICONS).
      const init = constInit(sf, enumType);
      const values = init && ts.isArrayLiteralExpression(init)
        ? literalStrings(init, c)
        : init && ts.isObjectLiteralExpression(init)
          ? init.properties.map((p) => (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : "")).filter(Boolean)
          : [];
      if (!values.length) throw new Error(`${tag} ${name}: {${enumType}} is not a const array or object in reach`);
      enumType = values.map((v) => JSON.stringify(v)).join(" | ");
    }
    if (enumType) type = enumType;
    else if (range || (r.some((x) => x.kind === "num") && !r.some((x) => x.kind === "get"))) type = "number";
    // warn / crit are numeric thresholds by the shared band contract (bands.ts), also
    // where a component parses them in a local helper.
    else if (name === "warn" || name === "crit") type = "number";
    else if (isFlag || (r.length > 0 && r.every((x) => x.kind === "has"))) type = "boolean";
    const def = d ? docDefaults(d).get(name) : undefined;
    // An own union replaces the shared vocabulary, and with it the shared default (led `state`).
    const sharedDef = s && s !== d && !(d && docUnion(d)) ? docDefaults(s).get(name) : undefined;
    const numFallback = r.find((x) => x.kind === "num")?.fallback;
    const reactive = observed.includes(name);
    // A numeric attribute keeps a non-numeric default ("auto", a CSS token) as prose.
    const numericDef = type === "number" && def !== undefined ? def.match(/^-?[\d.]+(?=[\s,;]|$)/)?.[0] : def;
    // A default group the entry could not split per name ("auto, nice") stays as prose too.
    const rawDef = d && def === undefined ? defaultGroup(d.text)?.inner.replace(/;.*$/, "").trim() : undefined;
    const prose = def !== undefined && numericDef === undefined ? def : rawDef;
    const notes = [text, prose ? `Default: ${prose}` : ""];
    if (!reactive) notes.push("Read on render, not observed: set it before the element connects.");
    const description = notes.filter(Boolean).map((t) => (/[.!?)]$/.test(t) ? t : `${t}.`)).join(" ");
    const attr: CemAttribute = { name, type: { text: type } };
    // A numeric default keeps its number only: "0 = straight" → "0".
    const defaultValue = numericDef ?? (numFallback && /^-?[\d.]+$/.test(numFallback) ? numFallback : undefined) ?? sharedDef;
    if (defaultValue !== undefined) attr.default = defaultValue;
    if (range) attr["x-talos-range"] = range;
    if (description) attr.description = description;
    if (d && /^deprecated\b/i.test(text)) attr.deprecated = text;
    if (!d) {
      // "(`points` is accepted as a deprecated alias)" inside another entry.
      const owner = docAttrs.find((e) => new RegExp("`" + name + "`[^.;)]*deprecated", "i").test(e.text));
      if (owner) {
        attr.deprecated = `Deprecated alias of \`${owner.names[0]}\`.`;
        attr.description = [attr.deprecated, attr.description].filter(Boolean).join(" ");
      }
    }
    return attr;
  });

  return {
    kind: "class",
    customElement: true,
    name: clsName,
    tagName: tag,
    summary,
    description,
    superclass: { name: "HTMLElement" },
    attributes,
    members: inheritedMembers(c, sf, file),
    events: events(c),
    cssParts: parts(sf).map((name) => ({ name })),
    cssProperties: cssProperties(sf),
    slots: slots(sf),
  };
}
