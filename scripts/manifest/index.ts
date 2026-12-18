/**
 * One entry for every generated artifact. `generate()` is pure (reads src/,
 * README.md and package.json, returns strings); `write()` puts them on disk.
 * The README gets the generated reference block and the CDN version pin. The
 * test compares `generate()` with the committed llms.txt and README.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildManifest } from "./elements";
import type { Cem } from "./cem";
import { buildCatalogue, type ClassCatalogue } from "./css";
import { pinCdnVersion, renderLlms, renderReadmeReference, spliceReadme, unresolvedHints } from "./render";
import { renderJsx } from "./jsx";
import { renderVscodeCss, renderVscodeHtml, renderWebTypes } from "./ide";

export interface Generated {
  cem: Cem;
  catalogue: ClassCatalogue;
  /** Repo-relative path → text. The root files are committed or shipped from the root; dist/ ones ship in the tarball. */
  files: Record<"custom-elements.json" | "talos-classes.json" | "llms.txt" | "README.md", string> & Record<string, string>;
}

export function generate(root: string): Generated {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const cem = buildManifest(root);
  const catalogue = buildCatalogue(root, pkg.name);

  // Label each element's CSS property as a design token or its own knob.
  const tokens = new Set(catalogue.tokens.map((t) => t.name));
  for (const el of cem.modules.flatMap((m) => m.declarations)) {
    for (const p of el.cssProperties) p.description = tokens.has(p.name) ? "Design token (tokens.css)." : "Component knob: set it on the element or an ancestor.";
  }

  const missing = unresolvedHints(cem, catalogue);
  if (missing.length) throw new Error(`llms.txt "do not re-implement" references nothing: ${missing.join(", ")}`);

  const astro = readdirSync(join(root, "src/astro")).filter((f) => f.endsWith(".astro")).sort();
  const llms = renderLlms({ pkg, cem, catalogue, astro });
  const readme = pinCdnVersion(spliceReadme(readFileSync(join(root, "README.md"), "utf8"), renderReadmeReference(cem)), pkg.name, pkg.version);
  return {
    cem,
    catalogue,
    files: {
      "custom-elements.json": JSON.stringify(cem, null, 2) + "\n",
      "talos-classes.json": JSON.stringify(catalogue, null, 2) + "\n",
      "llms.txt": llms,
      "README.md": readme,
      ...renderJsx(cem),
      "dist/vscode.html-custom-data.json": renderVscodeHtml(cem),
      "dist/vscode.css-custom-data.json": renderVscodeCss(cem, catalogue),
      "dist/web-types.json": renderWebTypes(cem, pkg),
    },
  };
}

export function write(root: string, g: Generated = generate(root)): string[] {
  const written: string[] = [];
  for (const [file, text] of Object.entries(g.files)) {
    const path = join(root, file);
    let prev: string | null = null;
    try {
      prev = readFileSync(path, "utf8");
    } catch {}
    if (prev !== text) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
      written.push(file);
    }
  }
  return written;
}
