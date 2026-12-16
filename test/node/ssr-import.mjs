/**
 * Imports every built JavaScript entry in plain Node, with no DOM preload, and
 * fails on the first throw. Guards the SSR contract: talos modules load where
 * there is no HTMLElement or customElements (Astro frontmatter, Next/Nuxt SSR).
 * Runs after `bun run build` (`bun run test:ssr`).
 */
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dist = resolve(import.meta.dirname, "../../dist");
const entries = [
  ...readdirSync(join(dist, "wc")).filter((f) => f.endsWith(".js")).map((f) => join(dist, "wc", f)),
  join(dist, "ambient.js"),
  join(dist, "theme.js"),
  join(dist, "dialog.js"),
  join(dist, "toast.js"),
  join(dist, "sound.js"),
  join(dist, "motion.js"),
  join(dist, "speed.js"),
  join(dist, "scheme.js"),
  join(dist, "gestures.js"),
  join(dist, "icons.js"),
  join(dist, "livewire.js"),
  join(dist, "canvas/index.js"),
];
if (typeof globalThis.HTMLElement !== "undefined") throw new Error("ssr-import must run without a DOM");

let failed = 0;
for (const file of entries) {
  try {
    await import(pathToFileURL(file).href);
  } catch (e) {
    failed++;
    console.error(`FAIL ${file}: ${e.message}`);
  }
}
console.log(`ssr-import: ${entries.length - failed}/${entries.length} entries load without a DOM`);
process.exit(failed ? 1 : 0);
