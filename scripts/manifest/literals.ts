/**
 * The string literals an element's source compares each attribute against.
 *
 * Starting from every `this.getAttribute("x")` (and `renamedAttr(this, "x", …)`)
 * in the class, the value is followed through `??` / `||` fallbacks, `.trim()`,
 * `.toLowerCase()`, local variables, private getters and argument-free methods
 * that return it, and plain functions or private methods it is passed to (in
 * the same module or a relative import). A literal is collected where the value
 * meets `===` / `!==`, a `switch` case, `[…].includes(v)`, `SET.has(v)` or a
 * `MAP[v]` lookup on an object literal. The manifest test uses this to require
 * a union type on every attribute the code branches on.
 */
import ts from "typescript";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

type Literals = Map<string, Set<string>>;

const files = new Map<string, ts.SourceFile>();
function parse(file: string): ts.SourceFile {
  let sf = files.get(file);
  if (!sf) {
    sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
    files.set(file, sf);
  }
  return sf;
}

function visit(node: ts.Node, fn: (n: ts.Node) => void): void {
  fn(node);
  node.forEachChild((c) => visit(c, fn));
}

function strip(e: ts.Expression): ts.Expression {
  while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isNonNullExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression;
  return e;
}

function isThisCall(n: ts.Node, method: string): n is ts.CallExpression {
  return (
    ts.isCallExpression(n) &&
    ts.isPropertyAccessExpression(n.expression) &&
    n.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
    n.expression.name.text === method
  );
}

/** A declaration named `id` in `sf`, or in the relative module `sf` imports it from. */
function declaration(sf: ts.SourceFile, id: string, depth = 0): ts.Node | undefined {
  let found: ts.Node | undefined;
  let from: string | undefined;
  visit(sf, (n) => {
    if (found) return;
    if ((ts.isVariableDeclaration(n) || ts.isFunctionDeclaration(n)) && n.name && ts.isIdentifier(n.name) && n.name.text === id) found = n;
    if (
      !from && ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier) && n.moduleSpecifier.text.startsWith(".") &&
      n.importClause?.namedBindings && ts.isNamedImports(n.importClause.namedBindings) &&
      n.importClause.namedBindings.elements.some((s) => s.name.text === id && !s.propertyName)
    ) from = n.moduleSpecifier.text;
  });
  if (found || !from || depth > 3) return found;
  return declaration(parse(join(dirname(sf.fileName), `${from}.ts`)), id, depth + 1);
}

/** The string elements of an array literal, `new Set([...])`, or an identifier bound to one. */
function listLiterals(e: ts.Expression, sf: ts.SourceFile): string[] {
  e = strip(e);
  if (ts.isIdentifier(e)) {
    const d = declaration(sf, e.text);
    return d && ts.isVariableDeclaration(d) && d.initializer ? listLiterals(d.initializer, d.getSourceFile()) : [];
  }
  if (ts.isNewExpression(e) && e.arguments?.[0]) return listLiterals(e.arguments[0], sf);
  if (ts.isArrayLiteralExpression(e)) {
    const out: string[] = [];
    for (const el of e.elements) {
      if (ts.isStringLiteral(el) || ts.isNoSubstitutionTemplateLiteral(el)) out.push(el.text);
      else if (ts.isSpreadElement(el)) out.push(...listLiterals(el.expression, sf));
      else if (ts.isArrayLiteralExpression(el) && el.elements[0] && ts.isStringLiteral(el.elements[0])) out.push(el.elements[0].text);
    }
    return out;
  }
  return [];
}

/** The string keys of an object literal (or an identifier bound to one). */
function objectKeys(e: ts.Expression, sf: ts.SourceFile): string[] {
  e = strip(e);
  if (ts.isIdentifier(e)) {
    const d = declaration(sf, e.text);
    return d && ts.isVariableDeclaration(d) && d.initializer ? objectKeys(d.initializer, d.getSourceFile()) : [];
  }
  if (!ts.isObjectLiteralExpression(e)) return [];
  return e.properties.flatMap((p) => {
    if (!p.name) return [];
    if (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) return [p.name.text];
    return [];
  });
}

const EQUALITY = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

/** Literals compared against a function's parameter `index`, cached per declaration. */
const paramCache = new Map<ts.Node, Set<string>>();
function paramLiterals(fn: ts.FunctionLikeDeclaration, index: number): Set<string> {
  const key = fn.parameters[index];
  if (!key) return new Set();
  const cached = paramCache.get(key);
  if (cached) return cached;
  const out = new Set<string>();
  paramCache.set(key, out);
  if (!ts.isIdentifier(key.name) || !fn.body) return out;
  const id = key.name.text;
  visit(fn.body, (n) => {
    if (ts.isIdentifier(n) && n.text === id && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) {
      for (const l of flow(n as ts.Expression, new Set())) out.add(l);
    }
  });
  return out;
}

function enclosingClass(n: ts.Node): ts.ClassLikeDeclaration | undefined {
  let p: ts.Node | undefined = n.parent;
  while (p && !ts.isClassLike(p)) p = p.parent;
  return p as ts.ClassLikeDeclaration | undefined;
}

/** Literals that the value of expression `e` is compared against, wherever it flows. */
function flow(e: ts.Expression, seen: Set<ts.Node>): Set<string> {
  const out = new Set<string>();
  if (seen.has(e)) return out;
  seen.add(e);
  const sf = e.getSourceFile();
  // Climb through wrappers that keep the value: (x), x ?? "d", x || "d", x.trim(), x.toLowerCase(), x as T.
  let cur: ts.Expression = e;
  for (;;) {
    const p = cur.parent;
    if (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p) || ts.isSatisfiesExpression(p)) cur = p;
    else if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === "String" && p.arguments[0] === cur) cur = p;
    else if (ts.isBinaryExpression(p) && p.left === cur && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(p.operatorToken.kind)) cur = p;
    else if (
      ts.isPropertyAccessExpression(p) && p.expression === cur && ["trim", "toLowerCase", "toUpperCase"].includes(p.name.text) &&
      ts.isCallExpression(p.parent) && p.parent.expression === p
    ) cur = p.parent;
    else break;
  }
  const p = cur.parent;
  const add = (xs: Iterable<string>) => { for (const x of xs) out.add(x); };

  if (ts.isBinaryExpression(p) && EQUALITY.has(p.operatorToken.kind)) {
    const other = strip(p.left === cur ? p.right : p.left);
    if (ts.isStringLiteral(other) || ts.isNoSubstitutionTemplateLiteral(other)) out.add(other.text);
  } else if (ts.isSwitchStatement(p) && p.expression === cur) {
    for (const c of p.caseBlock.clauses) if (ts.isCaseClause(c) && ts.isStringLiteral(c.expression)) out.add(c.expression.text);
  } else if (ts.isCallExpression(p) && p.arguments.includes(cur)) {
    const callee = p.expression;
    const idx = p.arguments.indexOf(cur);
    if (ts.isPropertyAccessExpression(callee) && ["includes", "has"].includes(callee.name.text) && idx === 0) {
      add(listLiterals(callee.expression, sf));
    } else if (ts.isIdentifier(callee)) {
      const d = declaration(sf, callee.text);
      if (d && ts.isFunctionDeclaration(d)) add(paramLiterals(d, idx));
      else if (d && ts.isVariableDeclaration(d) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) add(paramLiterals(d.initializer, idx));
    } else if (ts.isPropertyAccessExpression(callee) && callee.expression.kind === ts.SyntaxKind.ThisKeyword) {
      const cls = enclosingClass(p);
      const m = cls?.members.find((x) => ts.isMethodDeclaration(x) && x.name.getText() === callee.name.text) as ts.MethodDeclaration | undefined;
      if (m) add(paramLiterals(m, idx));
    }
  } else if (ts.isElementAccessExpression(p) && p.argumentExpression === cur) {
    add(objectKeys(p.expression, sf));
  } else if (ts.isVariableDeclaration(p) && p.initializer === cur && ts.isIdentifier(p.name)) {
    const id = p.name.text;
    let scope: ts.Node | undefined = p.parent;
    while (scope && !ts.isBlock(scope) && !ts.isSourceFile(scope)) scope = scope.parent;
    if (scope) {
      visit(scope, (n) => {
        if (ts.isIdentifier(n) && n.text === id && n !== p.name && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) add(flow(n, seen));
      });
    }
  } else if (ts.isReturnStatement(p) || (ts.isArrowFunction(p) && p.body === cur)) {
    // `get foo() { return v }` → every `this.foo`; `foo() { return v }` → every `this.foo()`.
    let fn: ts.Node | undefined = p;
    while (fn && !ts.isGetAccessor(fn) && !ts.isMethodDeclaration(fn) && !ts.isFunctionDeclaration(fn) && !ts.isArrowFunction(fn)) fn = fn.parent;
    const cls = fn && enclosingClass(fn);
    if (fn && cls && (ts.isGetAccessor(fn) || (ts.isMethodDeclaration(fn) && fn.parameters.length === 0))) {
      const name = (fn as ts.GetAccessorDeclaration | ts.MethodDeclaration).name.getText();
      const getter = ts.isGetAccessor(fn);
      visit(cls, (n) => {
        if (!ts.isPropertyAccessExpression(n) || n.expression.kind !== ts.SyntaxKind.ThisKeyword || n.name.text !== name) return;
        if (getter && !(ts.isCallExpression(n.parent) && n.parent.expression === n)) add(flow(n, seen));
        if (!getter && ts.isCallExpression(n.parent) && n.parent.expression === n) add(flow(n.parent, seen));
      });
    }
  }
  return out;
}

/** attribute → literals the class compares it against (empty-string checks excluded). */
export function comparedLiterals(cls: ts.ClassDeclaration): Literals {
  const out: Literals = new Map();
  visit(cls, (n) => {
    let attr: string | undefined;
    if (isThisCall(n, "getAttribute") && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) attr = n.arguments[0].text;
    if (
      ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "renamedAttr" &&
      n.arguments[0]?.kind === ts.SyntaxKind.ThisKeyword && n.arguments[1] && ts.isStringLiteral(n.arguments[1])
    ) attr = n.arguments[1].text;
    if (!attr) return;
    const lits = [...flow(n as ts.CallExpression, new Set())].filter((l) => l !== "");
    if (!lits.length) return;
    const set = out.get(attr) ?? new Set<string>();
    for (const l of lits) set.add(l);
    out.set(attr, set);
  });
  // Styles that branch on a value: `:host([shape="bar"])`.
  visit(cls.getSourceFile(), (n) => {
    if (!(ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n))) return;
    for (const m of n.text.matchAll(/:host\(\[([a-z][a-z0-9-]*)="([^"]+)"\]/g)) {
      const set = out.get(m[1]) ?? new Set<string>();
      set.add(m[2]);
      out.set(m[1], set);
    }
  });
  return out;
}

/** Same walk over a shared module (format.ts, state.ts): reads through any `el.getAttribute("x")`. */
export function moduleLiterals(file: string): Literals {
  const sf = parse(file);
  const out: Literals = new Map();
  visit(sf, (n) => {
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression) || n.expression.name.text !== "getAttribute") return;
    const a0 = n.arguments[0];
    if (!a0 || !ts.isStringLiteral(a0) || !ts.isIdentifier(n.expression.expression)) return;
    const lits = [...flow(n, new Set())].filter((l) => l !== "");
    if (!lits.length) return;
    const set = out.get(a0.text) ?? new Set<string>();
    for (const l of lits) set.add(l);
    out.set(a0.text, set);
  });
  return out;
}

export function classIn(file: string, name: string): ts.ClassDeclaration {
  let cls: ts.ClassDeclaration | undefined;
  visit(parse(file), (n) => {
    if (ts.isClassDeclaration(n) && n.name?.text === name) cls = n;
  });
  if (!cls) throw new Error(`class ${name} not found in ${file}`);
  return cls;
}
