/** The public API of an element class: methods, accessors and fields, including those inherited from talos base classes. */
import ts from "typescript";
import { dirname, join } from "node:path";
import type { CemMember } from "./cem";
import { isPrivate, isStatic, leadingDoc, oneLine, parse, visit } from "./source";

const LIFECYCLE = new Set([
  "connectedCallback",
  "disconnectedCallback",
  "attributeChangedCallback",
  "adoptedCallback",
]);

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
export function inheritedMembers(c: ts.ClassDeclaration, sf: ts.SourceFile, file: string): CemMember[] {
  const out = new Map<string, CemMember>();
  for (const b of superclasses(c, file).reverse()) for (const m of members(b.cls, b.sf)) out.set(m.name, m);
  for (const m of members(c, sf)) out.set(m.name, m);
  return [...out.values()];
}
