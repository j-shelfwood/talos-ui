/**
 * Renamed attributes. The 0.13 vocabulary renamed a few per-component
 * attributes to the shared names (spark `points` → `data`, orbital
 * `core-label` and plane `plane-label` → `label`, panel `animation-duration`
 * → `duration`, trend `points` → `cap`). The old name keeps working for the
 * whole 0.13 line and logs one console warning per element class.
 */

const warned = new Map<object, Set<string>>();

/** Forget which warnings were logged (tests only). */
export function resetRenamedWarnings(): void {
  warned.clear();
}

/** Log once per element class that `old` is deprecated in favour of `name`. */
export function warnRenamed(el: Element, old: string, name: string): void {
  const key = el.constructor;
  let seen = warned.get(key);
  if (!seen) warned.set(key, (seen = new Set()));
  if (seen.has(old)) return;
  seen.add(old);
  console.warn(`<${el.localName ?? el.tagName.toLowerCase()}> \`${old}\` is deprecated; use \`${name}\`.`);
}

/** The value of `name`, else of the deprecated `old` (warning once). */
export function renamedAttr(el: Element, name: string, old: string): string | null {
  const v = el.getAttribute(name);
  if (v !== null) return v;
  const legacy = el.getAttribute(old);
  if (legacy !== null) warnRenamed(el, old, name);
  return legacy;
}

/** Whether `name` or the deprecated `old` is present (warning once for `old`). */
export function hasRenamedAttr(el: Element, name: string, old: string): boolean {
  return renamedAttr(el, name, old) !== null;
}
