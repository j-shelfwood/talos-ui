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
import { join } from "node:path";
import type { Cem, CemAttribute, CemElement, CemModule } from "./cem";
import { registeredTags } from "./registration";
import { cleanAttrText, defaultGroup, docDefaults, docRange, docUnion, parseAttrBlock, sharedDocs, type DocAttr } from "./attribute-docs";
import { codeReads, enumTypes, observedAttributes } from "./attribute-reads";
import { cleanDoc, constInit, leadingDoc, literalStrings, oneLine, parse, visit } from "./source";
import { cssProperties, parts, slots } from "./shadow";
import { events } from "./events";
import { inheritedMembers } from "./members";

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
