/**
 * Real-browser checks for the text-like form inputs (number field, money,
 * phone, password, one-time code, tags, edit in place, number pad): real
 * keyboard and pointer input, and FormData read from a real <form>, which is
 * what ElementInternals submits and happy-dom cannot show. Called from
 * chamfer.ts with its `check` reporter.
 */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "playwright-core";

type Check = (name: string, fn: () => void) => void;

const FORM = /* html */ `
  <form id="fi" style="display:grid;gap:16px;width:360px;margin:32px">
    <talos-number-field id="nf" name="qty" label="Quantity" min="0" max="50" value="5"></talos-number-field>
    <talos-money-input id="mi" name="price" label="Price" currency="EUR" locale="nl" min="0"></talos-money-input>
    <talos-password-field id="pw" strength><input class="talos-input" type="password" name="pw" autocomplete="new-password"></talos-password-field>
    <talos-one-time-code id="otp" name="code" length="4"></talos-one-time-code>
    <talos-tag-input id="tags" name="tags" label="Tags" value="ops"></talos-tag-input>
    <talos-edit-in-place id="eip" name="title" label="Run name" value="Nightly"></talos-edit-in-place>
    <talos-number-pad id="pad" name="pad" max="500"></talos-number-pad>
    <talos-phone-number id="tel" name="phone" label="Phone" country="NL" locale="en"></talos-phone-number>
  </form>`;

/** The active element through shadow roots. */
const deepActive = (page: Page) =>
  page.evaluate(() => {
    let a: Element | null = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a ? `${(a.getRootNode() as ShadowRoot).host?.id ?? ""}:${a.getAttribute("part") ?? a.localName}` : null;
  });

const formData = (page: Page) =>
  page.evaluate(() => [...new FormData(document.getElementById("fi") as HTMLFormElement).entries()].map(([k, v]) => `${k}=${v}`));

export async function formInputChecks(browser: Browser, check: Check): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 800, height: 900 } });
  const bundle = await Bun.build({ entrypoints: [join(dirname(fileURLToPath(import.meta.url)), "../../src/wc/index.ts")], target: "browser" });
  await page.setContent(`<!doctype html><html lang="en"><body style="background:#111;color:#eee">${FORM}</body></html>`);
  await page.addStyleTag({ path: join(dirname(fileURLToPath(import.meta.url)), "../../src/talos-forms.css") });
  await page.addScriptTag({ content: await bundle.outputs[0].text(), type: "module" });
  await page.waitForFunction(() => customElements.get("talos-number-field") !== undefined);
  await page.evaluate(() => {
    const w = window as unknown as { seen: string[] };
    w.seen = [];
    for (const t of ["input", "change", "talos:change"])
      document.getElementById("fi")!.addEventListener(t, (e) => w.seen.push(`${t}:${(e.target as Element).id}`));
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen.splice(0));

  // Number field: Tab lands on the input, keys step, typed text commits on Enter.
  await page.focus("#nf");
  assertEq(check, "number field: focus is the input", await deepActive(page), "nf:input");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("PageUp");
  assertEq(check, "number field: Up then Page Up steps 1 + 10", await page.$eval("#nf", (e) => (e as HTMLElement & { value: string }).value), "16");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("120");
  assertEq(check, "number field: each key step fires input, change, talos:change; typing fires none", await seen(), ["input:nf", "change:nf", "talos:change:nf", "input:nf", "change:nf", "talos:change:nf"]);
  await page.keyboard.press("Enter");
  assertEq(check, "number field: Enter commits the typed text clamped to max", (await formData(page)).filter((e) => e.startsWith("qty=")), ["qty=50"]);
  const box = (await page.locator("#nf").locator("[part=decrement]").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(400 + 60 * 5);
  await page.mouse.up();
  const held = Number(await page.$eval("#nf", (e) => (e as HTMLElement & { value: string }).value));
  check("number field: holding decrement repeats", () => assert.ok(held <= 46 && held >= 30, String(held)));
  await page.waitForTimeout(200);
  assertEq(check, "number field: release stops the repeat", Number(await page.$eval("#nf", (e) => (e as HTMLElement & { value: string }).value)), held);
  assertEq(check, "number field: the press kept focus in the input", await deepActive(page), "nf:input");

  // Money: nl locale, symbol leading, grouped display, raw form value.
  await page.focus("#mi");
  await page.keyboard.type("1234,5");
  await page.keyboard.press("Tab");
  const money = await page.evaluate(() => {
    const el = document.getElementById("mi")!;
    return { text: el.shadowRoot!.querySelector("input")!.value, symbol: el.shadowRoot!.querySelector(".affix:not([hidden])")?.textContent };
  });
  assertEq(check, "money: blur commits and shows the grouped amount with the symbol", money, { text: "1.234,50", symbol: "€" });
  assertEq(check, "money: the form submits the raw amount", (await formData(page)).find((e) => e.startsWith("price=")), "price=1234.5");

  // Password: the reveal button keeps focus and caret in the native input.
  await page.focus("#pw input");
  await page.keyboard.type("kitchen-Sink");
  await page.locator("#pw").locator("[part=reveal]").click();
  await page.waitForTimeout(50);
  const pw = await page.evaluate(() => {
    const host = document.getElementById("pw")!;
    const input = host.querySelector("input")!;
    return {
      type: input.type,
      focused: document.activeElement === input,
      caret: input.selectionStart,
      word: host.shadowRoot!.querySelector("[part=word]")!.textContent,
      padded: parseFloat(getComputedStyle(input).paddingRight) >= 40,
    };
  });
  assertEq(check, "password: reveal shows the text and keeps focus and caret in the input", pw, { type: "text", focused: true, caret: 12, word: "Good", padded: true });
  await page.evaluate(() => document.getElementById("fi")!.addEventListener("submit", (e) => e.preventDefault()));
  await page.evaluate(() => (document.getElementById("fi") as HTMLFormElement).requestSubmit());
  assertEq(check, "password: a submit hides it again", await page.$eval("#pw input", (e) => (e as HTMLInputElement).type), "password");
  assertEq(check, "password: the native input submits itself", (await formData(page)).find((e) => e.startsWith("pw=")), "pw=kitchen-Sink");

  // One-time code: real keys fill and advance; Backspace steps back; a real paste fills all.
  await page.focus("#otp");
  await page.keyboard.type("12");
  assertEq(check, "one-time code: typing fills and advances", [await page.$eval("#otp", (e) => (e as HTMLElement & { value: string }).value), await deepActive(page)], ["12", "otp:cell"]);
  await page.keyboard.press("Backspace");
  assertEq(check, "one-time code: Backspace on the empty cell clears the previous one", await page.$eval("#otp", (e) => (e as HTMLElement & { value: string }).value), "1");
  await page.evaluate(() => {
    const w = window as unknown as { done: string[] };
    w.done = [];
    document.getElementById("otp")!.addEventListener("talos:complete", (e) => w.done.push((e as CustomEvent).detail.value));
    const cell = document.getElementById("otp")!.shadowRoot!.querySelector("input")!;
    const dt = new DataTransfer();
    dt.setData("text", "98 76");
    cell.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const otp = await page.evaluate(() => ({
    cells: [...document.getElementById("otp")!.shadowRoot!.querySelectorAll("input")].map((c) => c.value).join(""),
    done: (window as unknown as { done: string[] }).done,
  }));
  assertEq(check, "one-time code: a paste fills every cell and completes", otp, { cells: "9876", done: ["9876"] });
  assertEq(check, "one-time code: the form submits the code", (await formData(page)).find((e) => e.startsWith("code=")), "code=9876");

  // Tags: real keys add with Enter and comma, Backspace removes, FormData has one entry per tag.
  await page.focus("#tags");
  await page.keyboard.type("nightly");
  await page.keyboard.press("Enter");
  await page.keyboard.type("release,");
  assertEq(check, "tags: Enter and comma add tags", (await formData(page)).filter((e) => e.startsWith("tags=")), ["tags=ops", "tags=nightly", "tags=release"]);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Delete");
  const tags = await page.evaluate(() => {
    const root = document.getElementById("tags")!.shadowRoot!;
    return { value: (document.getElementById("tags") as HTMLElement & { value: string[] }).value, focus: (root.activeElement as HTMLElement | null)?.className };
  });
  assertEq(check, "tags: Backspace removes the last, Left onto a chip and Delete removes it, focus moves to the field", tags, { value: ["ops"], focus: "control" });

  // Edit in place: Enter on the button opens, typing replaces the selection, Enter commits; Esc reverts.
  await page.focus("#eip");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Weekly");
  await page.keyboard.press("Enter");
  assertEq(check, "edit in place: Enter opens, Enter commits, focus back on the button", [await page.$eval("#eip", (e) => (e as HTMLElement & { value: string }).value), await deepActive(page)], ["Weekly", "eip:display"]);
  await page.keyboard.press("Space");
  await page.keyboard.type("Nope");
  await page.keyboard.press("Escape");
  assertEq(check, "edit in place: Esc reverts", await page.$eval("#eip", (e) => (e as HTMLElement & { value: string }).value), "Weekly");
  await page.locator("#eip").click();
  await page.keyboard.type("Blurred");
  await page.mouse.click(700, 850);
  assertEq(check, "edit in place: a click elsewhere commits", (await formData(page)).find((e) => e.startsWith("title=")), "title=Blurred");

  // Number pad: clicks and typed digits, arrows rove, Enter on the enter key submits.
  await page.locator("#pad").locator("[data-key='4']").click();
  await page.keyboard.type("29");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("End");
  await page.evaluate(() => {
    const w = window as unknown as { padSubmit: unknown[] };
    w.padSubmit = [];
    document.getElementById("pad")!.addEventListener("talos:submit", (e) => w.padSubmit.push((e as CustomEvent).detail));
  });
  await page.keyboard.press("Enter");
  const pad = await page.evaluate(() => ({
    submit: (window as unknown as { padSubmit: unknown[] }).padSubmit,
    form: new FormData(document.getElementById("fi") as HTMLFormElement).get("pad"),
  }));
  assertEq(check, "number pad: click, typed digits, Backspace; End then Enter submits", pad, { submit: [{ value: 42 }], form: "42" });
  await page.keyboard.type("99");
  assertEq(check, "number pad: a digit past max (500) is refused", await page.$eval("#pad", (e) => (e as HTMLElement & { value: string }).value), "429");

  // Phone: focus lands on the number; typing commits on Tab; the select re-codes it; +44 switches country.
  await page.focus("#tel");
  assertEq(check, "phone: focus lands on the number input", await deepActive(page), "tel:input");
  await page.keyboard.type("06 1234 5678");
  await page.keyboard.press("Tab");
  assertEq(check, "phone: the form submits E.164", (await formData(page)).find((e) => e.startsWith("phone=")), "phone=+31612345678");
  await page.locator("#tel").locator("select").selectOption("BE");
  assertEq(check, "phone: choosing a country re-codes the number", (await formData(page)).find((e) => e.startsWith("phone=")), "phone=+32612345678");
  await page.locator("#tel").locator("input").focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("+44 20 7946 0000");
  await page.keyboard.press("Enter");
  const tel = await page.evaluate(() => {
    const el = document.getElementById("tel")!;
    return { country: el.shadowRoot!.querySelector("select")!.value, text: el.shadowRoot!.querySelector(".cc-text")!.textContent };
  });
  assertEq(check, "phone: an international number switches the country", tel, { country: "GB", text: "🇬🇧 +44" });

  await page.evaluate(() => (document.getElementById("fi") as HTMLFormElement).reset());
  assertEq(check, "form.reset() restores the initial values", await formData(page), ["qty=5", "pw=", "tags=ops", "title=Nightly"]);
  await page.close();
}

function assertEq(check: Check, name: string, actual: unknown, expected: unknown): void {
  check(name, () => assert.deepEqual(actual, expected));
}
