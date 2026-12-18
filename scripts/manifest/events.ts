/** The events an element dispatches: its own `CustomEvent`s (also through a private emit helper), `fireValueChange` and `emitBand`. */
import ts from "typescript";
import type { CemEvent } from "./cem";
import { visit } from "./source";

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
export function events(cls: ts.ClassDeclaration): CemEvent[] {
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
