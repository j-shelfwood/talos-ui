/** Real-browser checks for <talos-calendar> and <talos-date-picker>: keyboard focus, the top-layer popover, typed input and FormData. Called from chamfer.ts. */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { check, kit } from "./harness";

/** <talos-calendar> and <talos-date-picker> on a page of their own (no pixel fixture moves). */
export async function datePickerChecks(page: Page) {
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/register/talos-date-picker.ts")], target: "browser" });
  await page.goto(kit);
  await page.evaluate(() => {
    document.body.innerHTML = `
      <form id="df" style="position:fixed;left:40px;top:40px;display:grid;gap:24px;width:320px">
        <talos-calendar id="cal" name="start" value="2026-12-14" locale="en-GB" min="2026-11-20" label="Start"></talos-calendar>
        <talos-date-picker id="dp" name="due" value="2026-12-14" locale="nl-NL" required weekdays-only label="Due date">
          <input class="talos-input" id="dp-input">
        </talos-date-picker>
        <button id="df-after" type="button">after</button>
      </form>
      <talos-date-picker id="dp-pre" open value="2026-12-14" style="position:fixed;left:420px;top:40px"></talos-date-picker>`;
  });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-date-picker") !== undefined && customElements.get("talos-calendar") !== undefined);
  const pre = await page.evaluate(() => {
    const dp = document.getElementById("dp-pre") as HTMLElement & { open: boolean };
    const state = { open: dp.open, native: dp.shadowRoot!.querySelector('[part="popover"]')!.matches(":popover-open") };
    dp.remove();
    return state;
  });
  check("date picker: open in the markup before define() upgrades into the top layer", () => assert.ok(pre.open && pre.native, JSON.stringify(pre)));
  await page.evaluate(() => {
    (window as unknown as { seen: string[] }).seen = [];
    for (const t of ["input", "change", "talos:change"])
      document.getElementById("df")!.addEventListener(t, (e) => (window as unknown as { seen: string[] }).seen.push(`${t}:${(e.target as Element).id}`));
  });
  /** The focused element through shadow roots: its id, or a day's data-date. */
  const deep = () =>
    page.evaluate(() => {
      let a: Element | null = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      const h = a as HTMLElement | null;
      return h?.dataset?.date ?? h?.getAttribute("part") ?? h?.id ?? null;
    });

  await page.evaluate(() => (document.getElementById("cal") as HTMLElement).focus());
  // en-GB (Monday first), min 2026-11-20 (a Friday): Shift+PageUp and Home clamp to min.
  const seq: [string, string][] = [
    ["ArrowRight", "2026-12-15"], ["ArrowDown", "2026-12-22"], ["PageDown", "2027-01-22"], ["Shift+PageUp", "2026-11-20"],
    ["Home", "2026-11-20"], ["End", "2026-11-22"], ["PageDown", "2026-12-22"], ["ArrowUp", "2026-12-15"],
  ];
  const path: string[] = [];
  for (const [k] of seq) {
    await page.keyboard.press(k);
    path.push((await deep()) ?? "");
  }
  check("calendar: arrows, PageUp/PageDown, Shift+PageUp, Home/End move focus in real Chromium, clamped to min", () =>
    assert.deepEqual(path, seq.map(([, d]) => d)));
  const ring = await page.evaluate(() => {
    const cal = document.getElementById("cal")!;
    const cell = cal.shadowRoot!.activeElement as HTMLElement;
    const cs = getComputedStyle(cell);
    return { matches: cell.matches(":focus-visible"), style: cs.outlineStyle, width: cs.outlineWidth, tab: cell.tabIndex };
  });
  check("calendar: the focused day shows the focus ring and holds the one tab stop", () =>
    assert.ok(ring.matches && ring.style === "solid" && ring.width !== "0px" && ring.tab === 0, JSON.stringify(ring)));
  await page.keyboard.press("Enter");
  const picked = await page.evaluate(() => ({
    value: (document.getElementById("cal") as HTMLInputElement).value,
    form: new FormData(document.getElementById("df") as HTMLFormElement).get("start"),
    seen: (window as unknown as { seen: string[] }).seen.splice(0),
  }));
  check("calendar: Enter selects; FormData carries start=Y-m-d; native input and change bubble to the form", () =>
    assert.deepEqual(picked, { value: "2026-12-15", form: "2026-12-15", seen: ["input:cal", "change:cal", "talos:change:cal"] }));

  await page.click("#dp >> [part=button]");
  const open = await page.evaluate(() => {
    const dp = document.getElementById("dp")!;
    const field = dp.shadowRoot!.querySelector('[part="field"]')!.getBoundingClientRect();
    const pop = dp.shadowRoot!.querySelector<HTMLElement>('[part="popover"]')!;
    const r = pop.getBoundingClientRect();
    return { native: pop.matches(":popover-open"), side: pop.getAttribute("data-side"), gap: r.top - field.bottom, dx: r.left - field.left, h: r.height };
  });
  check("date-picker: the button opens the calendar in the top layer, 4px under the field, start edges aligned", () =>
    assert.ok(open.native && open.side === "bottom" && Math.abs(open.gap - 4) <= 1 && Math.abs(open.dx) <= 1 && open.h > 200, JSON.stringify(open)));
  const onDay = await deep();
  check("date-picker: opening focuses the selected day", () => assert.equal(onDay, "2026-12-14"));
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  const esc = await page.evaluate(() => {
    const dp = document.getElementById("dp") as HTMLElement & { value: string; open: boolean };
    return { open: dp.open, native: dp.shadowRoot!.querySelector('[part="popover"]')!.matches(":popover-open"), value: dp.value };
  });
  const escFocus = await deep();
  check("date-picker: Esc closes without a change and returns focus to the button", () =>
    assert.deepEqual({ ...esc, escFocus }, { open: false, native: false, value: "2026-12-14", escFocus: "button" }));

  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  const chosen = await page.evaluate(() => ({
    value: (document.getElementById("dp") as HTMLInputElement).value,
    text: (document.getElementById("dp-input") as HTMLInputElement).value,
    form: [...new FormData(document.getElementById("df") as HTMLFormElement).entries()].map(([k, v]) => `${k}=${v}`),
    seen: (window as unknown as { seen: string[] }).seen.splice(0),
  }));
  const chosenFocus = await deep();
  check("date-picker: Enter on the button opens, arrows move, Enter picks, closes and focuses the button", () =>
    assert.deepEqual({ ...chosen, chosenFocus }, {
      value: "2026-12-16", text: "2026-12-16", form: ["start=2026-12-15", "due=2026-12-16"],
      seen: ["input:dp", "change:dp", "talos:change:dp"], chosenFocus: "button",
    }, JSON.stringify({ ...chosen, chosenFocus })));

  await page.fill("#dp-input", "18-12-2026");
  await page.click("#df-after");
  const typed = await page.evaluate(() => ({
    value: (document.getElementById("dp") as HTMLInputElement).value,
    text: (document.getElementById("dp-input") as HTMLInputElement).value,
    form: new FormData(document.getElementById("df") as HTMLFormElement).get("due"),
  }));
  check("date-picker: typed nl short form commits on blur, rewritten as Y-m-d", () =>
    assert.deepEqual(typed, { value: "2026-12-18", text: "2026-12-18", form: "2026-12-18" }));
  await page.fill("#dp-input", "19-12-2026");
  await page.click("#df-after");
  const weekend = await page.evaluate(() => {
    const dp = document.getElementById("dp") as unknown as { validity: ValidityState; checkValidity(): boolean };
    return { pattern: dp.validity.patternMismatch, ok: (document.getElementById("df") as HTMLFormElement).checkValidity() };
  });
  check("date-picker: a typed weekend under weekdays-only makes the form invalid", () => assert.deepEqual(weekend, { pattern: true, ok: false }));
  await page.fill("#dp-input", "not a date");
  await page.click("#df-after");
  const bad = await page.evaluate(() => {
    const dp = document.getElementById("dp") as unknown as { validity: ValidityState; value: string };
    return { badInput: dp.validity.badInput, value: dp.value, form: new FormData(document.getElementById("df") as HTMLFormElement).has("due") };
  });
  check("date-picker: unparseable text is badInput and submits nothing", () => assert.deepEqual(bad, { badInput: true, value: "", form: false }));
  await page.evaluate(() => (document.getElementById("df") as HTMLFormElement).reset());
  const reset = await page.evaluate(() => ({
    cal: (document.getElementById("cal") as HTMLInputElement).value,
    dp: (document.getElementById("dp") as HTMLInputElement).value,
    text: (document.getElementById("dp-input") as HTMLInputElement).value,
    valid: (document.getElementById("df") as HTMLFormElement).checkValidity(),
  }));
  check("form.reset() restores both initial values and clears the bad text", () =>
    assert.deepEqual(reset, { cal: "2026-12-14", dp: "2026-12-14", text: "2026-12-14", valid: true }));
}
