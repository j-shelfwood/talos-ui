/**
 * The SSR-safe base class every talos element extends. A class declaration
 * evaluates its `extends` clause at module load, so `extends HTMLElement`
 * throws `HTMLElement is not defined` in Node (Astro frontmatter, Next/Nuxt
 * SSR, a plain `import` in a script). Without a DOM this returns an empty
 * class: the module loads, exports its constructor, and `define()` is a no-op.
 *
 * It is a function, read at each class declaration, so a test that installs a
 * fake DOM and re-imports a component gets that DOM's HTMLElement.
 */
export function elementBase(): typeof HTMLElement {
  return (globalThis.HTMLElement ?? class {}) as typeof HTMLElement;
}
