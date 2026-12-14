/**
 * Editor data rendered from the manifest and the class catalogue, shipped in
 * dist/: VS Code HTML and CSS custom data (`html.customData` /
 * `css.customData` settings) and JetBrains web-types (found through the
 * package.json `web-types` field).
 */
import type { Cem, CemAttribute, CemElement } from "./elements";
import type { ClassCatalogue } from "./css";

function elements(cem: Cem): CemElement[] {
  return cem.modules.flatMap((m) => m.declarations).sort((a, b) => a.tagName.localeCompare(b.tagName));
}

/** The literal members of a `"a" | "b"` attribute type, or none. */
function literals(a: CemAttribute): string[] {
  const t = a.type?.text ?? "";
  const parts = t.split("|").map((s) => s.trim());
  return parts.every((p) => /^"[^"]*"$/.test(p)) ? parts.map((p) => p.slice(1, -1)) : [];
}

function elementDoc(el: CemElement): string {
  return el.description && el.description !== el.summary ? `${el.summary}\n\n${el.description}` : el.summary;
}

export function renderVscodeHtml(cem: Cem): string {
  const tags = elements(cem).map((el) => ({
    name: el.tagName,
    description: elementDoc(el),
    attributes: el.attributes.map((a) => {
      const values = literals(a);
      return {
        name: a.name,
        ...(a.description ? { description: a.description } : {}),
        ...(a.type?.text === "boolean" ? { valueSet: "v" } : {}),
        ...(values.length ? { values: values.map((name) => ({ name })) } : {}),
      };
    }),
  }));
  return JSON.stringify({ version: 1.1, tags }, null, 2) + "\n";
}

export function renderVscodeCss(cem: Cem, catalogue: ClassCatalogue): string {
  const props = new Map<string, string>();
  for (const t of catalogue.tokens) props.set(t.name, `${t.section ? `${t.section} token` : "Design token"}. Default: ${t.value}`);
  for (const el of elements(cem)) {
    for (const p of el.cssProperties) {
      if (!props.has(p.name)) props.set(p.name, `<${el.tagName}> knob.${p.default ? ` Default: ${p.default}` : ""}`);
    }
  }
  const properties = [...props].sort(([a], [b]) => a.localeCompare(b)).map(([name, description]) => ({ name, description }));
  return JSON.stringify({ version: 1.1, properties }, null, 2) + "\n";
}

export function renderWebTypes(cem: Cem, pkg: { name: string; version: string }): string {
  const html = elements(cem).map((el) => ({
    name: el.tagName,
    description: elementDoc(el),
    attributes: el.attributes.map((a) => {
      const values = literals(a);
      return {
        name: a.name,
        ...(a.description ? { description: a.description } : {}),
        ...(a.default !== undefined ? { default: a.default } : {}),
        value: values.length
          ? { kind: "plain", type: "enum" }
          : a.type?.text === "boolean"
            ? { kind: "no-value", type: "boolean" }
            : { kind: "plain", type: a.type?.text ?? "string" },
        ...(values.length ? { values: values.map((name) => ({ name })) } : {}),
      };
    }),
    slots: el.slots.map((s) => ({ name: s.name, ...(s.description ? { description: s.description } : {}) })),
    js: {
      properties: el.members
        .filter((m) => m.kind === "field")
        .map((m) => ({ name: m.name, ...(m.type ? { type: m.type.text } : {}), ...(m.description ? { description: m.description } : {}) })),
      events: el.events.map((e) => ({ name: e.name, ...(e.description ? { description: e.description } : {}) })),
    },
    css: {
      parts: el.cssParts.map((p) => ({ name: p.name, ...(p.description ? { description: p.description } : {}) })),
      properties: el.cssProperties.map((p) => ({ name: p.name, ...(p.description ? { description: p.description } : {}) })),
    },
  }));
  return (
    JSON.stringify(
      {
        $schema: "https://json.schemastore.org/web-types",
        name: pkg.name,
        version: pkg.version,
        "description-markup": "markdown",
        contributions: { html: { elements: html } },
      },
      null,
      2,
    ) + "\n"
  );
}
