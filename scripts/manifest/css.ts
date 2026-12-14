/**
 * CSS catalogue for src/*.css: every class block (BEM block with its elements,
 * modifiers and `.is-*` / `.has-*` state hooks) per module, the component knobs
 * (`--talos-*` custom properties a module reads that tokens.css does not
 * declare), keyframes, and every token in tokens.css with its value.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export interface ClassBlock {
  name: string;
  /** Other modules that also style this block (the block is listed under the module with the most rules). */
  alsoStyledIn?: string[];
  rules?: number;
  elements: string[];
  modifiers: string[];
  states: string[];
}
export interface CssModule {
  file: string;
  import: string;
  summary: string;
  inAllCss: boolean;
  blocks: ClassBlock[];
  /** `--talos-*` properties this module declares on `:root` (e.g. the `--talos-code-*` palette). */
  tokens: Token[];
  /** `--talos-*` properties the module reads or sets per component, for the consumer to override. */
  knobs: Array<{ name: string; default?: string }>;
  keyframes: string[];
}
export interface Token { name: string; value: string; section?: string }
export interface ClassCatalogue {
  package: string;
  modules: CssModule[];
  tokens: Token[];
}

/** Modules in all.css import order first, then the opt-in modules alphabetically. */
export function cssModuleFiles(root: string): { files: string[]; inAll: Set<string> } {
  const all = readFileSync(join(root, "src/all.css"), "utf8");
  const inAll = new Set([...stripComments(all).text.matchAll(/@import\s+"\.\/([^"]+)"/g)].map((m) => m[1]));
  const rest = readdirSync(join(root, "src"))
    .filter((f) => f.endsWith(".css") && f !== "all.css" && f !== "tailwind.css" && f !== "tokens.css" && !inAll.has(f))
    .sort();
  return { files: [...inAll, ...rest], inAll };
}

export function buildCatalogue(root: string, pkgName: string): ClassCatalogue {
  const tokenText = readFileSync(join(root, "src/tokens.css"), "utf8");
  const tokens = parseTokens(tokenText);
  const tokenNames = new Set(tokens.map((t) => t.name));
  const { files, inAll } = cssModuleFiles(root);
  const modules: CssModule[] = files.map((file) => {
    const text = readFileSync(join(root, "src", file), "utf8");
    return { file, import: `${pkgName}/${file}`, inAllCss: inAll.has(file), ...parseModule(text, tokenNames) };
  });
  assignHomes(modules);
  // tokens.css carries one class of its own (.talos-focus-ring); list it under talos.css,
  // which imports tokens.css.
  const tokenBlocks = parseModule(tokenText, tokenNames).blocks;
  const core = modules.find((m) => m.file === "talos.css");
  if (core) for (const b of tokenBlocks) if (!core.blocks.some((x) => x.name === b.name)) core.blocks.push(b);
  return { package: pkgName, modules, tokens };
}

/**
 * A block styled in several modules (the chamfer engine in talos.css lists
 * timeline, graph and drawer selectors) is kept once, under the module with the
 * most rules for it, with the elements, modifiers and states of every module.
 */
function assignHomes(modules: CssModule[]): void {
  const byName = new Map<string, Array<{ mod: CssModule; block: ClassBlock }>>();
  for (const mod of modules) for (const block of mod.blocks) byName.set(block.name, [...(byName.get(block.name) ?? []), { mod, block }]);
  for (const [name, entries] of byName) {
    const home = entries.reduce((a, b) => ((b.block.rules ?? 0) > (a.block.rules ?? 0) ? b : a));
    const merged = home.block;
    for (const { mod, block } of entries) {
      if (block === merged) continue;
      for (const k of ["elements", "modifiers", "states"] as const) merged[k] = [...new Set([...merged[k], ...block[k]])].sort();
      merged.alsoStyledIn = [...(merged.alsoStyledIn ?? []), mod.file].sort();
      mod.blocks = mod.blocks.filter((b) => b.name !== name);
    }
  }
  for (const mod of modules) for (const b of mod.blocks) delete b.rules;
}

// ---------------------------------------------------------------------------

interface Stripped { text: string; sections: Array<{ at: number; title: string }>; header: string }

/** Replace comments with spaces (offsets preserved); record "--- Title ---" section comments. */
function stripComments(css: string): Stripped {
  const sections: Stripped["sections"] = [];
  let header = "";
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c, at: number) => {
    const first = !header;
    if (first) header = c;
    const t = c.match(/^\/\*\s*[-=]{2,}\s*(.+?)\s*[-=]{2,}\s*\*\/$/);
    if (t) sections.push({ at, title: sectionTitle(t[1]) });
    else if (!first && /^\/\*\s*[-=]{4,}\s*\n/.test(c)) {
      // Banner style: a rule line, then "TITLE — prose" on the next line.
      const line = c.split("\n").slice(1).map((l) => l.trim()).find((l) => l && !/^[-=*\/ ]+$/.test(l));
      if (line) sections.push({ at, title: sectionTitle(line) });
    }
    return c.replace(/[^\n]/g, " ");
  });
  return { text, sections, header };
}

/** "FIELD — vertical label + control stack." → "Field". */
function sectionTitle(raw: string): string {
  const t = raw.split(/\s+[—–]\s+|\.\s/)[0].replace(/[.:]$/, "").trim();
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

/** The module's own description: the header comment's prose after its title line. */
function moduleSummary(header: string): string {
  const lines = header
    .replace(/^\/\*+/, "")
    .replace(/\*+\/$/, "")
    .split("\n")
    .map((l) => l.replace(/^\s*\*?\s?/, "").trim());
  const title = lines.findIndex((l) => /@j_shelfwood\/talos-ui/.test(l));
  const body: string[] = [];
  for (const l of lines.slice(title + 1)) {
    if (!l || l.startsWith("<") || /^=+$/.test(l)) {
      if (body.length) break;
      continue;
    }
    body.push(l);
  }
  return body.join(" ").replace(/\s+/g, " ").trim();
}

interface Rule { selector: string; body: string; at: number }

/** Flatten style rules, descending into @media / @layer / @supports / @container. */
function rules(text: string): { rules: Rule[]; keyframes: string[] } {
  const out: Rule[] = [];
  const keyframes: string[] = [];
  const walk = (start: number, end: number) => {
    let i = start;
    let preludeStart = start;
    while (i < end) {
      const ch = text[i];
      if (ch === ";" ) {
        preludeStart = i + 1;
      } else if (ch === "{") {
        const close = matchBrace(text, i);
        const prelude = text.slice(preludeStart, i).trim();
        if (prelude.startsWith("@")) {
          const kf = prelude.match(/^@(?:-webkit-)?keyframes\s+([\w-]+)/);
          if (kf) keyframes.push(kf[1]);
          else if (/^@(media|layer|supports|container|scope)\b/.test(prelude)) walk(i + 1, close);
        } else if (prelude) {
          out.push({ selector: prelude, body: text.slice(i + 1, close), at: preludeStart });
          // Nested rules (CSS nesting) inside a style rule.
          if (text.slice(i + 1, close).includes("{")) walk(i + 1, close);
        }
        i = close;
        preludeStart = close + 1;
      } else if (ch === "}") {
        preludeStart = i + 1;
      }
      i++;
    }
  };
  walk(0, text.length);
  return { rules: out, keyframes };
}

function matchBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  throw new Error(`unbalanced brace at ${open}`);
}

const STATE = /^(is|has)-/;

function splitBem(cls: string): { block: string; element?: string; modifier?: string } {
  const m = cls.match(/^(.+?)(?:__([a-zA-Z0-9-]+?))?(?:--([a-zA-Z0-9-]+))?$/);
  if (!m) return { block: cls };
  return { block: m[1], element: m[2], modifier: m[3] };
}

function parseModule(css: string, tokenNames: Set<string>): Omit<CssModule, "file" | "import" | "inAllCss"> {
  const s = stripComments(css);
  const { rules: rs, keyframes } = rules(s.text);
  const blocks = new Map<string, ClassBlock>();

  for (const r of rs) {
    // Drop strings and attribute selectors so `[class*="col-span-"]` adds no class.
    const sel = r.selector.replace(/"[^"]*"|'[^']*'/g, "").replace(/\[[^\]]*\]/g, "");
    for (const compound of sel.split(/[\s>+~,()]+/)) {
      // `\:` escapes keep responsive classes whole: `.md\:col-span-2` → "md:col-span-2".
      const classes = [...compound.matchAll(/\.(-?[a-zA-Z_](?:[a-zA-Z0-9_-]|\\.)*)/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
      const states = classes.filter((c) => STATE.test(c));
      for (const cls of classes) {
        if (STATE.test(cls)) continue;
        const { block, element, modifier } = splitBem(cls);
        let b = blocks.get(block);
        if (!b) {
          b = { name: block, elements: [], modifiers: [], states: [] };
          blocks.set(block, b);
        }
        b.rules = (b.rules ?? 0) + 1;
        if (element && !b.elements.includes(`__${element}`)) b.elements.push(`__${element}`);
        const mod = modifier ? `${element ? `__${element}` : ""}--${modifier}` : undefined;
        if (mod && !b.modifiers.includes(mod)) b.modifiers.push(mod);
        for (const st of states) if (!b.states.includes(st)) b.states.push(st);
      }
    }
  }

  const moduleTokens = parseTokens(css);
  const own = new Set(moduleTokens.map((t) => t.name));
  const knobs = new Map<string, { name: string; default?: string }>();
  for (const r of rs) {
    if (/(^|,)\s*:root\s*($|,)/.test(r.selector)) continue;
    for (const decl of r.body.replace(/\{[^{}]*\}/g, "").split(";")) {
      const m = decl.match(/^\s*(--talos-[a-z0-9-]+)\s*:\s*([\s\S]+?)\s*$/);
      if (m && !tokenNames.has(m[1]) && !own.has(m[1]) && !knobs.has(m[1])) knobs.set(m[1], { name: m[1], default: m[2].replace(/\s+/g, " ") });
    }
  }
  for (const m of s.text.matchAll(/var\(\s*(--talos-[a-z0-9-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g)) {
    if (tokenNames.has(m[1]) || own.has(m[1])) continue;
    const prev = knobs.get(m[1]);
    const def = m[2]?.trim().replace(/\s+/g, " ");
    if (!prev) knobs.set(m[1], def ? { name: m[1], default: def } : { name: m[1] });
    else if (!prev.default && def) prev.default = def;
  }

  const sortedBlocks = [...blocks.values()]
    .map((b) => ({ ...b, elements: b.elements.sort(), modifiers: b.modifiers.sort(), states: b.states.sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    summary: moduleSummary(s.header),
    blocks: sortedBlocks,
    tokens: moduleTokens,
    knobs: [...knobs.values()].sort((a, b) => a.name.localeCompare(b.name)),
    keyframes: [...new Set(keyframes)].sort(),
  };
}

/** The opt-in brand block: its new tokens are catalogued under their own section. */
const BRAND_SELECTOR = "[data-talos-brand]";

/**
 * `--talos-*: value;` declarations in tokens.css `:root`, in source order, with
 * their section, then the tokens `[data-talos-brand]` adds (its accent
 * overrides keep their `:root` entry).
 */
function parseTokens(css: string): Token[] {
  const s = stripComments(css);
  const { rules: rs } = rules(s.text);
  const seen = new Map<string, Token>();
  for (const r of rs) {
    const brand = r.selector.split(",").some((sel) => sel.trim() === BRAND_SELECTOR);
    if (!brand && !/(^|,)\s*:root\s*($|,)/.test(r.selector)) continue;
    let offset = 0;
    for (const decl of r.body.split(";")) {
      const m = decl.match(/^\s*(--talos-[a-z0-9-]+)\s*:\s*([\s\S]+?)\s*$/);
      const at = r.at + r.selector.length + offset;
      offset += decl.length + 1;
      if (!m || seen.has(m[1])) continue;
      const section = brand ? `Brand (${BRAND_SELECTOR})` : [...s.sections].reverse().find((x) => x.at < at + decl.indexOf(m[1]))?.title;
      seen.set(m[1], { name: m[1], value: m[2].replace(/\s+/g, " "), ...(section ? { section } : {}) });
    }
  }
  return [...seen.values()];
}
