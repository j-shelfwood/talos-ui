/**
 * Resolves every subpath the installed package exports and imports each
 * JavaScript one in plain Node (no DOM). `./wc/*` expands to every file in
 * dist/wc; the other patterns (`./astro/*`, `./fonts/*`, ...) resolve one file.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const name = "@j_shelfwood/talos-ui";
const pkgUrl = import.meta.resolve(`${name}/package.json`);
const pkg = JSON.parse(readFileSync(fileURLToPath(pkgUrl), "utf8"));
const root = fileURLToPath(new URL(".", pkgUrl));

const samples = {
  "./wc/*": readdirSync(`${root}dist/wc`).filter((f) => f.endsWith(".js")).map((f) => f.slice(0, -3)),
  "./jsx/*": [],
  "./astro/*": [readdirSync(`${root}src/astro`)[0]],
  "./brand/*": [readdirSync(`${root}src/brand`)[0]],
  "./fonts/*": [readdirSync(`${root}src/fonts`).find((f) => !f.startsWith("."))],
};

const specs = [];
for (const key of Object.keys(pkg.exports)) {
  if (key.includes("*")) for (const s of samples[key] ?? []) specs.push(key.replace("*", s));
  else specs.push(key);
}

let failed = 0;
let imported = 0;
for (const sub of specs) {
  const spec = sub === "." ? name : `${name}/${sub.slice(2)}`;
  try {
    const url = import.meta.resolve(spec);
    if (!existsSync(fileURLToPath(url))) throw new Error(`resolves to a missing file ${url}`);
    if (url.endsWith(".js")) {
      await import(spec);
      imported++;
    }
  } catch (e) {
    failed++;
    console.error(`FAIL ${spec}: ${e.message}`);
  }
}
console.log(`pack: ${specs.length - failed}/${specs.length} exports resolve, ${imported} JS entries import in Node`);
if (failed) process.exit(1);
