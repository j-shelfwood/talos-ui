/** The styling surface an element's source declares: `part` names, `<slot>`s and `--talos-*` custom properties. */
import ts from "typescript";
import type { CemNamed } from "./cem";
import { visit } from "./source";

/** `part="a b"` in string/template literals, and `x.setAttribute("part", "a")`. */
export function parts(sf: ts.SourceFile): string[] {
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

export function slots(sf: ts.SourceFile): CemNamed[] {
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
export function cssProperties(sf: ts.SourceFile): CemNamed[] {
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
