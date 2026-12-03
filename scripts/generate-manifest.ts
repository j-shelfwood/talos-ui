#!/usr/bin/env bun
/**
 * Writes custom-elements.json, talos-classes.json, llms.txt and the README
 * component reference from src/. Runs as the last step of `bun run build`;
 * `bun run generate` runs it alone.
 */
import { generate, write } from "./manifest";

const root = new URL("..", import.meta.url).pathname;
const g = generate(root);
const changed = write(root, g);
const tags = g.cem.modules.flatMap((m) => m.declarations);
const attrs = tags.reduce((n, el) => n + el.attributes.length, 0);
console.log(`manifest: ${tags.length} elements, ${attrs} attributes; ${g.catalogue.modules.reduce((n, m) => n + m.blocks.length, 0)} class blocks, ${g.catalogue.tokens.length} tokens`);
console.log(changed.length ? `updated: ${changed.join(", ")}` : "up to date");
