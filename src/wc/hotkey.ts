/**
 * Keyboard shortcuts written as `mod+k`, `ctrl+shift+p`, `alt+/`: modifiers and
 * one key joined by `+`, case-insensitive. `mod` is Meta (⌘) on Apple platforms
 * and Ctrl elsewhere, so one attribute reads right on both. The listed
 * modifiers must be down and no others, so `mod+k` does not fire on ⌘⇧K.
 * A shortcut without Meta, Ctrl or Alt (`/`, `v`, `shift+?`) is a character
 * the user may be typing, so it never fires from an editable field.
 */

export interface Hotkey {
  key: string;
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
}

/** Whether this runs on macOS or iOS, where `mod` means Meta. */
export function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform || nav.platform || "");
}

/** Parse a shortcut; null when it names no key. */
export function parseHotkey(spec: string | null, apple = isApplePlatform()): Hotkey | null {
  if (!spec) return null;
  const parts = spec.toLowerCase().split("+").map((p) => p.trim());
  // "mod++" names the plus key: the split leaves two empty parts at the end.
  const key = parts.at(-1) === "" && parts.at(-2) === "" ? "+" : (parts.pop() ?? "");
  if (key === "+") parts.splice(-2);
  if (!key) return null;
  const hk: Hotkey = { key, meta: false, ctrl: false, alt: false, shift: false };
  for (const m of parts) {
    if (m === "mod") hk[apple ? "meta" : "ctrl"] = true;
    else if (m === "meta" || m === "cmd") hk.meta = true;
    else if (m === "ctrl" || m === "control") hk.ctrl = true;
    else if (m === "alt" || m === "option") hk.alt = true;
    else if (m === "shift") hk.shift = true;
    else return null;
  }
  return hk;
}

/**
 * Whether a keydown is the shortcut. The key compares by `key`, and for a letter
 * or digit also by `code`, so Alt or a non-Latin layout that changes `key`
 * still matches the physical key.
 */
export function matchesHotkey(e: KeyboardEvent, hk: Hotkey): boolean {
  if (e.isComposing) return false;
  if (!hk.meta && !hk.ctrl && !hk.alt && isTypingTarget(e)) return false;
  if (e.metaKey !== hk.meta || e.ctrlKey !== hk.ctrl || e.altKey !== hk.alt || e.shiftKey !== hk.shift) return false;
  if (e.key?.toLowerCase() === hk.key) return true;
  if (/^[a-z]$/.test(hk.key)) return e.code === `Key${hk.key.toUpperCase()}`;
  if (/^[0-9]$/.test(hk.key)) return e.code === `Digit${hk.key}`;
  return false;
}

/**
 * Whether the keydown started in a place that takes text: an input, textarea,
 * select or contenteditable, read from the composed path so a field inside a
 * shadow root (another talos control) counts too.
 */
function isTypingTarget(e: KeyboardEvent): boolean {
  const origin = e.composedPath()[0] ?? e.target;
  if (!(origin instanceof HTMLElement)) return false;
  return origin.isContentEditable || origin instanceof HTMLInputElement || origin instanceof HTMLTextAreaElement || origin instanceof HTMLSelectElement;
}
