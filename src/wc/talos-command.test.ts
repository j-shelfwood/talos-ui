import { afterEach, describe, expect, test } from "bun:test";
import { installDialogOpener } from "../dialog";
import { isApplePlatform, matchesHotkey, parseHotkey } from "./hotkey";
import { define } from "./register";
import { matchesQuery, TalosCommand, type CommandSelectDetail } from "./talos-command";

/**
 * happy-dom 21 has showModal()/close() and focus inside a shadow root, but no
 * Esc-to-cancel, focus trap or top layer: those run in the real-browser suite
 * (test/visual/chamfer.ts).
 */

define("talos-command", TalosCommand);
const tick = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  document.body.innerHTML = "";
});

const ITEMS = `
  <optgroup label="Runs">
    <option value="rerun" data-hint="R">Rerun last</option>
    <option value="cancel" disabled>Cancel run</option>
    <option value="start">Start run</option>
  </optgroup>
  <div data-group="Pages">
    <a href="#settings" data-hint="G S">Settings</a>
    <a href="#cafe" data-value="cafe">Café</a>
  </div>`;

const mount = async (attrs = 'hotkey="mod+k" placeholder="Search…"', items = ITEMS) => {
  document.body.innerHTML = `<button id="opener">open</button>
    <dialog id="palette" class="talos-dialog" aria-label="Command palette"><talos-command id="cmd" ${attrs}>${items}</talos-command></dialog>`;
  await tick();
  const el = document.getElementById("cmd") as TalosCommand;
  const root = el.shadowRoot!;
  const input = root.querySelector("input")!;
  const dialog = document.getElementById("palette") as HTMLDialogElement;
  const opener = document.getElementById("opener") as HTMLButtonElement;
  return { el, root, input, dialog, opener };
};

const visible = (root: ShadowRoot) => [...root.querySelectorAll<HTMLElement>(".option:not([hidden])")].map((o) => o.textContent);
const activeText = (root: ShadowRoot, input: HTMLInputElement) => {
  const o = root.getElementById(input.getAttribute("aria-activedescendant") ?? "");
  return o ? (o.querySelector(".label") ?? o).textContent : null;
};
const key = (target: EventTarget, k: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};
const type = (input: HTMLInputElement, text: string) => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
};
const modKey = () => (isApplePlatform() ? { metaKey: true } : { ctrlKey: true });

describe("hotkey parsing", () => {
  test("mod is Meta on Apple platforms and Ctrl elsewhere", () => {
    expect(parseHotkey("mod+k", true)).toEqual({ key: "k", meta: true, ctrl: false, alt: false, shift: false });
    expect(parseHotkey("mod+k", false)).toEqual({ key: "k", meta: false, ctrl: true, alt: false, shift: false });
    expect(parseHotkey("Ctrl+Shift+P", true)).toEqual({ key: "p", meta: false, ctrl: true, alt: false, shift: true });
    expect(parseHotkey("mod++", false)?.key).toBe("+");
  });

  test("an empty, keyless or unknown-modifier shortcut parses to null", () => {
    expect(parseHotkey(null)).toBeNull();
    expect(parseHotkey("")).toBeNull();
    expect(parseHotkey("mod+")).toBeNull();
    expect(parseHotkey("hyper+k")).toBeNull();
  });

  test("the listed modifiers must be down and no others; a letter also matches by code", () => {
    const hk = parseHotkey("mod+k", false)!;
    expect(matchesHotkey(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }), hk)).toBe(true);
    expect(matchesHotkey(new KeyboardEvent("keydown", { key: "K", ctrlKey: true }), hk)).toBe(true);
    expect(matchesHotkey(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, shiftKey: true }), hk)).toBe(false);
    expect(matchesHotkey(new KeyboardEvent("keydown", { key: "k" }), hk)).toBe(false);
    expect(matchesHotkey(new KeyboardEvent("keydown", { key: "k", metaKey: true }), hk)).toBe(false);
    expect(matchesHotkey(new KeyboardEvent("keydown", { key: "л", code: "KeyK", ctrlKey: true }), hk)).toBe(true);
  });
});

describe("<talos-command> opening", () => {
  test("the hotkey opens the dialog modally and focuses the search field", async () => {
    const { el, root, input, dialog, opener } = await mount();
    let modal = false;
    const show = dialog.showModal.bind(dialog);
    dialog.showModal = () => {
      modal = true;
      show();
    };
    opener.focus();
    const e = key(window, "k", modKey());
    await tick();
    expect(e.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(true);
    expect(modal).toBe(true);
    expect(document.activeElement).toBe(el);
    expect(root.activeElement).toBe(input);
  });

  test("no hotkey attribute, no shortcut; the other modifier does not open it", async () => {
    const { dialog } = await mount('placeholder="Search…"');
    key(window, "k", modKey());
    expect(dialog.open).toBe(false);
    document.getElementById("cmd")!.setAttribute("hotkey", "mod+k");
    key(window, "k", isApplePlatform() ? { ctrlKey: true } : { metaKey: true });
    expect(dialog.open).toBe(false);
    key(window, "k", modKey());
    expect(dialog.open).toBe(true);
  });

  test("a hotkey another handler already took (a twin palette) is left alone", async () => {
    const { dialog } = await mount();
    window.addEventListener("keydown", (e) => e.preventDefault(), { capture: true, once: true });
    key(window, "k", modKey());
    expect(dialog.open).toBe(false);
  });

  test("a single-key hotkey is left to the field the user is typing in; a modifier hotkey is not", async () => {
    const { dialog } = await mount('hotkey="/" placeholder="Search…"');
    const host = document.body.appendChild(document.createElement("div"));
    host.innerHTML = `<input id="f"><textarea id="t"></textarea><select id="s"><option>a</option></select>
      <div id="ce" contenteditable="true"><span id="ce-child">x</span></div><button id="b">b</button>`;
    const shadowHost = host.appendChild(document.createElement("div"));
    const shadowInput = shadowHost.attachShadow({ mode: "open" }).appendChild(document.createElement("input"));
    for (const target of [...["f", "t", "s", "ce", "ce-child"].map((id) => document.getElementById(id)!), shadowInput]) {
      const e = key(target, "/");
      expect(e.defaultPrevented).toBe(false);
      expect(dialog.open).toBe(false);
    }
    key(window, "/", { isComposing: true });
    expect(dialog.open).toBe(false);
    key(document.getElementById("b")!, "/");
    expect(dialog.open).toBe(true);
    dialog.close();

    document.getElementById("cmd")!.setAttribute("hotkey", "mod+k");
    key(shadowInput, "k", modKey());
    expect(dialog.open).toBe(true);
  });

  test("open() and close() drive the dialog; focus returns to the element that had it", async () => {
    const { el, dialog, opener } = await mount();
    opener.focus();
    el.open();
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(el);
    el.close();
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  test("a removed hotkey stops opening it; a disconnected palette stops listening", async () => {
    const { el, dialog } = await mount();
    el.removeAttribute("hotkey");
    key(window, "k", modKey());
    expect(dialog.open).toBe(false);
    el.setAttribute("hotkey", "mod+k");
    dialog.remove();
    key(window, "k", modKey());
    expect(dialog.open).toBe(false);
  });

  test("the dialog opener (data-talos-dialog-open) opens it and the search field takes focus", async () => {
    const { el, root, input, dialog } = await mount();
    document.body.insertAdjacentHTML("afterbegin", `<button id="trigger" data-talos-dialog-open="palette">⌘K</button>`);
    const dispose = installDialogOpener();
    try {
      document.getElementById("trigger")!.click();
      await tick();
      expect(dialog.open).toBe(true);
      expect(document.activeElement).toBe(el);
      expect(root.activeElement).toBe(input);
    } finally {
      dispose();
    }
  });
});

describe("<talos-command> listbox and filter", () => {
  test("items render under their groups with hints; the first enabled item is active", async () => {
    const { el, root, input } = await mount();
    el.open();
    expect([...root.querySelectorAll(".group-label")].map((g) => g.textContent)).toEqual(["Runs", "Pages"]);
    expect(visible(root)).toEqual(["Rerun lastR", "Cancel run", "Start run", "SettingsG S", "Café"]);
    expect(root.querySelector('[role="listbox"]')!.getAttribute("aria-label")).toBe("Search…");
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(activeText(root, input)).toBe("Rerun last");
    expect(el.itemList.map((i) => i.value)).toEqual(["rerun", "cancel", "start", "#settings", "cafe"]);
  });

  test("typing filters by substring, by words in any order, by letters in order, ignoring accents", async () => {
    const { el, root, input } = await mount();
    el.open();
    type(input, "run");
    expect(visible(root)).toEqual(["Rerun lastR", "Cancel run", "Start run"]);
    type(input, "run start");
    expect(visible(root)).toEqual(["Start run"]);
    type(input, "strt");
    expect(visible(root)).toEqual(["Start run"]);
    type(input, "cafe");
    expect(visible(root)).toEqual(["Café"]);
    expect(activeText(root, input)).toBe("Café");
    expect(root.querySelector<HTMLElement>(".group:first-child")!.hidden).toBe(true);
  });

  test("matchesQuery: words, subsequence, and no false hit", () => {
    expect(matchesQuery("start run", "")).toBe(true);
    expect(matchesQuery("start run", "run st")).toBe(true);
    expect(matchesQuery("start run", "srn")).toBe(true);
    expect(matchesQuery("start run", "nrs")).toBe(false);
  });

  test("a query that matches nothing shows empty-label; an empty query never does", async () => {
    const { el, root, input } = await mount('empty-label="Nothing found"', "");
    el.open();
    const empty = root.querySelector<HTMLElement>(".empty")!;
    expect(empty.hidden).toBe(true);
    type(input, "zzz");
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe("Nothing found");
    expect(input.hasAttribute("aria-activedescendant")).toBe(false);
  });

  test("the key table: Down/Up skip disabled and clamp, Home/End, PageDown/PageUp", async () => {
    const { el, root, input } = await mount();
    el.open();
    const seen: (string | null)[] = [];
    const press = (k: string) => {
      const e = key(input, k);
      expect(e.defaultPrevented).toBe(true);
      seen.push(activeText(root, input));
    };
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowUp");
    press("Home");
    press("End");
    press("PageUp");
    press("PageDown");
    expect(seen).toEqual(["Start run", "Settings", "Café", "Café", "Café", "Settings", "Rerun last", "Café", "Rerun last", "Café"]);
  });

  test("a morph that replaces the items keeps the active one when its value is still there", async () => {
    const { el, root, input } = await mount();
    el.open();
    key(input, "End");
    expect(activeText(root, input)).toBe("Café");
    el.innerHTML = `<option value="new">New thing</option><a href="#cafe" data-value="cafe">Café (updated)</a>`;
    await tick();
    expect(activeText(root, input)).toBe("Café (updated)");
    el.innerHTML = `<option value="other">Other</option>`;
    await tick();
    expect(activeText(root, input)).toBe("Other");
  });
});

describe("<talos-command> activation", () => {
  test("Enter fires talos:select {value, item} and closes; focus returns to the opener", async () => {
    const { el, input, dialog, opener } = await mount();
    opener.focus();
    key(window, "k", modKey());
    await tick();
    const got: CommandSelectDetail[] = [];
    document.addEventListener("talos:select", (e) => got.push((e as CustomEvent<CommandSelectDetail>).detail), { once: true });
    key(input, "ArrowDown");
    key(input, "Enter");
    expect(got.length).toBe(1);
    expect(got[0].value).toBe("start");
    expect(got[0].item).toBe(el.querySelector('option[value="start"]') as HTMLOptionElement);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  test("a link item navigates: Enter clicks the light-DOM <a>", async () => {
    const { el, input } = await mount();
    el.open();
    const link = el.querySelector<HTMLAnchorElement>('a[href="#settings"]')!;
    let clicked = 0;
    link.addEventListener("click", (e) => {
      clicked++;
      e.preventDefault();
    });
    type(input, "settings");
    key(input, "Enter");
    expect(clicked).toBe(1);
  });

  test("a cancelled talos:select keeps the palette open and does not navigate", async () => {
    const { el, input, dialog } = await mount();
    el.open();
    let clicked = 0;
    el.querySelector("a")!.addEventListener("click", (e) => {
      clicked++;
      e.preventDefault();
    });
    el.addEventListener("talos:select", (e) => e.preventDefault(), { once: true });
    type(input, "settings");
    key(input, "Enter");
    expect(dialog.open).toBe(true);
    expect(clicked).toBe(0);
  });

  test("a click on an item activates it", async () => {
    const { el, root } = await mount();
    el.open();
    let value = "";
    el.addEventListener("talos:select", (e) => (value = (e as CustomEvent<CommandSelectDetail>).detail.value), { once: true });
    root.querySelectorAll<HTMLElement>(".option")[2].click();
    expect(value).toBe("start");
  });

  test("Esc closes the dialog and returns focus to the opener", async () => {
    const { el, input, dialog, opener } = await mount();
    opener.focus();
    el.open();
    const e = key(input, "Escape");
    expect(e.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });
});

describe("<talos-command> server mode", () => {
  test("typing fires a native bubbling input whose target.value is the query; nothing is filtered client-side", async () => {
    const { el, root, input } = await mount('server hotkey="mod+k"');
    el.open();
    const seen: { value: unknown; query: unknown; target: EventTarget | null }[] = [];
    document.addEventListener("input", (e) => seen.push({ value: (e.target as TalosCommand).value, query: (e.target as TalosCommand).query, target: e.target }));
    type(input, "zzz");
    expect(seen).toEqual([{ value: "zzz", query: "zzz", target: el }]);
    expect(visible(root).length).toBe(5);
  });

  test("setting value (as wire:model does) updates the field and fires no event", async () => {
    const { el, input } = await mount("server");
    let fired = 0;
    el.addEventListener("input", () => fired++);
    el.value = "abc";
    expect(input.value).toBe("abc");
    expect(el.query).toBe("abc");
    expect(fired).toBe(0);
  });

  test("closing clears the query: a reopen lists every item and Enter acts; server mode hears the clear", async () => {
    const { el, root, input, dialog } = await mount();
    el.open();
    type(input, "zzz");
    expect(visible(root)).toEqual([]);
    el.close();
    el.open();
    await tick();
    expect(input.value).toBe("");
    expect(visible(root).length).toBe(5);
    let picked: unknown = null;
    el.addEventListener("talos:select", (e) => { picked = (e as CustomEvent).detail.value; e.preventDefault(); });
    key(input, "Enter");
    expect(picked).not.toBeNull();
    el.close();
    expect(dialog.open).toBe(false);

    document.body.innerHTML = "";
    const server = await mount("server");
    server.el.open();
    type(server.input, "abc");
    const seen: unknown[] = [];
    document.addEventListener("input", (e) => seen.push((e.target as TalosCommand).value));
    server.el.close();
    await tick();
    expect(seen).toEqual([""]);
  });

  test("in client mode the field's input event is the host's own, retargeted once", async () => {
    const { el, input } = await mount();
    const targets: EventTarget[] = [];
    document.addEventListener("input", (e) => targets.push(e.target!));
    type(input, "run");
    expect(targets).toEqual([el]);
  });
});
