/** Which tags the package registers: the `define("tag", Class)` calls in the barrel and in each per-tag entry. */
import ts from "typescript";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { parse, visit } from "./source";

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
