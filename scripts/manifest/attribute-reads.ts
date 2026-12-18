/**
 * What the class body reveals about its attributes: the observed list, each
 * read (`num()`, `bandOf()`, `getAttribute`, `hasAttribute`, private numeric
 * readers) with its fallback, and the literal lists a read value is validated against.
 */
import ts from "typescript";
import { isStatic, isThisCall, literalStrings, stripParens, visit } from "./source";

export interface CodeRead { kind: "num" | "has" | "get"; fallback?: string }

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

/**
 * Attribute reads in the class body: `num(this, "x", d)`, `bandOf(this, …)`
 * (warn / crit / invert), `this.getAttribute("x")` (numeric when parsed), and
 * private numeric readers such as `dim(attr, fallback)` resolved at their call
 * sites or through a literal-union parameter type.
 */
export function codeReads(cls: ts.ClassDeclaration): Map<string, CodeRead[]> {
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

export function observedAttributes(cls: ts.ClassDeclaration): string[] {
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

/**
 * Attributes validated against a literal list: `const v = this.getAttribute("x")`
 * followed by `[…].includes(v)` or `VALID.includes(v)` → `"a" | "b"`.
 */
export function enumTypes(cls: ts.ClassDeclaration): Map<string, string> {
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
