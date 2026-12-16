import { describe, expect, test } from "bun:test";
import { fakeInternals } from "../../test/dom/internals";
import { COUNTRIES, flagOf, fromE164, toE164 } from "./phone";
import { define } from "./register";
import { TalosPhoneNumber } from "./talos-phone-number";

const internals = fakeInternals();
define("talos-phone-number", TalosPhoneNumber);

describe("phone.ts", () => {
  test("every country has a two-letter code and a 1-3 digit calling code, once each", () => {
    expect(COUNTRIES.length).toBeGreaterThan(200);
    expect(COUNTRIES.every((c) => /^[A-Z]{2}$/.test(c.iso) && /^\d{1,3}$/.test(c.dial))).toBe(true);
    expect(new Set(COUNTRIES.map((c) => c.iso)).size).toBe(COUNTRIES.length);
  });
  test("toE164 drops one trunk 0, except where the 0 belongs to the number", () => {
    const nl = COUNTRIES.find((c) => c.iso === "NL")!;
    const it = COUNTRIES.find((c) => c.iso === "IT")!;
    expect(toE164(nl, "06 1234 5678")).toBe("+31612345678");
    expect(toE164(it, "06 1234 5678")).toBe("+390612345678");
    expect(toE164(nl, " - ")).toBe("");
  });
  test("fromE164 takes the longest code, the preferred country among those sharing it, else the primary", () => {
    expect(fromE164("+31 6 12345678")).toEqual({ country: { iso: "NL", dial: "31" }, national: "612345678" });
    expect(fromE164("0044 20 7946 0000")!.country.iso).toBe("GB");
    expect(fromE164("+1 416 555 0100")!.country.iso).toBe("US");
    expect(fromE164("+1 416 555 0100", "CA")!.country.iso).toBe("CA");
    expect(fromE164("+353 1 234")!.country.iso).toBe("IE");
    expect(fromE164("0612345678")).toBe(null);
  });
  test("flagOf builds the regional-indicator pair", () => {
    expect(flagOf("nl")).toBe("🇳🇱");
  });
});

function mount(attrs = `country="NL"`) {
  document.body.innerHTML = `<form><talos-phone-number name="phone" label="Phone" ${attrs}></talos-phone-number></form>`;
  const el = document.querySelector("talos-phone-number") as TalosPhoneNumber & { formResetCallback(): void };
  const root = el.shadowRoot!;
  const select = root.querySelector("select")!;
  const input = root.querySelector("input")!;
  const type = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };
  const commit = () => input.dispatchEvent(new Event("change"));
  const details: unknown[] = [];
  el.addEventListener("talos:change", (e) => details.push((e as CustomEvent).detail));
  return { el, root, select, input, type, commit, details, fake: () => internals(el) };
}

describe("<talos-phone-number>", () => {
  test("a national number commits as E.164 in the selected country", () => {
    const { el, type, commit, details, fake, input } = mount();
    type("06 1234 5678");
    expect(details).toEqual([]);
    commit();
    expect(el.value).toBe("+31612345678");
    expect(el.national).toBe("612345678");
    expect(input.value).toBe("612345678");
    expect(fake().formValue).toBe("+31612345678");
    expect(details).toEqual([{ value: "+31612345678", country: "NL" }]);
  });

  test("the country select lists names in the locale with the calling code and labels itself", () => {
    const { select, root } = mount(`country="NL" locale="en"`);
    const nl = [...select.options].find((o) => o.value === "NL")!;
    expect(nl.textContent).toBe("Netherlands (+31)");
    expect(select.value).toBe("NL");
    expect(select.getAttribute("aria-label")).toBe("Country");
    expect(root.querySelector(".cc-text")!.textContent).toBe("🇳🇱 +31");
  });

  test("changing the country re-codes the number", () => {
    const { el, select, type, commit, details } = mount();
    type("612345678");
    commit();
    select.value = "BE";
    select.dispatchEvent(new Event("change"));
    expect(el.value).toBe("+32612345678");
    expect(el.country).toBe("BE");
    expect(details.at(-1)).toEqual({ value: "+32612345678", country: "BE" });
  });

  test("typing an international number switches the country", () => {
    const { el, select, type, commit } = mount();
    type("+44 20 7946 0000");
    expect(select.value).toBe("GB");
    commit();
    expect(el.value).toBe("+442079460000");
    expect(el.country).toBe("GB");
  });

  test("setting value picks the country; the country attribute disambiguates a shared code", () => {
    const { el, input, select } = mount(`country="CA" value="+14165550100"`);
    expect(select.value).toBe("CA");
    expect(input.value).toBe("4165550100");
    el.value = "+31201234567";
    expect(el.country).toBe("NL");
  });

  test("countries limits and orders the list; the locale's region is the default country", () => {
    const { select } = mount(`countries="DE,NL,BE"`);
    expect([...select.options].map((o) => o.value)).toEqual(["DE", "NL", "BE"]);
    const b = mount(`locale="nl-BE"`);
    expect(b.select.value).toBe("BE");
  });

  test("validity: valueMissing when required and empty, typeMismatch for too few or too many digits", () => {
    const { el, type, commit, fake } = mount(`country="NL" required`);
    expect(fake().validity!.flags).toEqual({ valueMissing: true });
    type("12");
    commit();
    expect(fake().validity!.flags).toEqual({ typeMismatch: true });
    expect(el.hasAttribute("data-user-invalid")).toBe(true);
    type("1234567890123456");
    commit();
    expect(fake().validity!.flags).toEqual({ typeMismatch: true });
    type("612345678");
    commit();
    expect(fake().validity!.flags).toEqual({});
  });

  test("disabled disables both parts and submits nothing; reset restores", () => {
    const { el, select, input, type, commit, fake } = mount(`value="+31201234567"`);
    type("612345678");
    commit();
    el.formResetCallback();
    expect(el.value).toBe("+31201234567");
    el.disabled = true;
    expect([select.disabled, input.disabled]).toEqual([true, true]);
    expect(fake().formValue).toBe(null);
  });

  test("an international number from a country not offered is refused, never re-coded", () => {
    const { el, input, type, commit, fake, details } = mount(`countries="NL,BE" value="+31612345678"`);
    type("+44 20 7946 0000");
    commit();
    expect(el.value).toBe("");
    expect(el.country).toBe("NL");
    expect(input.value).toBe("+44 20 7946 0000");
    expect(fake().formValue).toBe(null);
    expect(fake().validity!.flags).toEqual({ typeMismatch: true });
    expect(details.at(-1)).toEqual({ value: "", country: "NL" });
    type("0612345678");
    commit();
    expect(el.value).toBe("+31612345678");
    expect(fake().validity!.flags).toEqual({});
  });

  test("a form reset restores the initial country as well as the number", () => {
    const { el, select } = mount(`country="NL"`);
    select.value = "DE";
    select.dispatchEvent(new Event("change"));
    expect(el.country).toBe("DE");
    el.formResetCallback();
    expect(el.country).toBe("NL");
    expect(select.value).toBe("NL");
  });
});
