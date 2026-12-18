/**
 * Reading TypeScript source for the extractors: parse a file, walk its nodes,
 * class-member modifiers, docblock text, and the const string literals an
 * array or a spread resolves to (one relative import deep).
 */
import ts from "typescript";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
}

export function visit(node: ts.Node, fn: (n: ts.Node) => void): void {
  fn(node);
  node.forEachChild((c) => visit(c, fn));
}

export function isPrivate(m: ts.ClassElement): boolean {
  if (m.name && ts.isPrivateIdentifier(m.name)) return true;
  const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) ?? [] : [];
  return mods.some(
    (x) => x.kind === ts.SyntaxKind.PrivateKeyword || x.kind === ts.SyntaxKind.ProtectedKeyword,
  );
}
export function isStatic(m: ts.ClassElement): boolean {
  const mods = ts.canHaveModifiers(m) ? ts.getModifiers(m) ?? [] : [];
  return mods.some((x) => x.kind === ts.SyntaxKind.StaticKeyword);
}

/** The cleaned text of the `/** … *\/` comment directly before a node. */
export function leadingDoc(node: ts.Node, sf: ts.SourceFile): string {
  const ranges = ts.getLeadingCommentRanges(sf.text, node.getFullStart()) ?? [];
  const doc = ranges.filter((r) => sf.text.startsWith("/**", r.pos)).pop();
  return doc ? cleanDoc(sf.text.slice(doc.pos, doc.end)) : "";
}

/** Strip the comment frame; keep line structure and indentation after "* ". */
export function cleanDoc(raw: string): string {
  return raw
    .replace(/^\/\*\*\s?/, "")
    .replace(/\s*\*\/$/, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\* ?/, "").replace(/^\s*\*$/, ""))
    .join("\n")
    .trim();
}

export function oneLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function isThisCall(n: ts.Node, method: string): n is ts.CallExpression {
  return (
    ts.isCallExpression(n) &&
    ts.isPropertyAccessExpression(n.expression) &&
    n.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
    n.expression.name.text === method
  );
}

export function stripParens(t: ts.TypeNode): ts.TypeNode {
  return ts.isParenthesizedTypeNode(t) ? stripParens(t.type) : t;
}

/** String elements of an array literal; `...NAME` spreads a `const NAME = [...]`
 *  declared in the same module or imported from a relative one (`format.ts`
 *  FORMAT_ATTRS, `state.ts` STATE_ATTRS). */
export function literalStrings(arr: ts.ArrayLiteralExpression, cls: ts.ClassDeclaration): string[] {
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
export function constInit(sf: ts.SourceFile, id: string): ts.Expression | undefined {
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
