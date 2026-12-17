import { afterEach, describe, expect, test } from "bun:test";
import { coord, currencyParts, formatNumber, formatValue, localeOf, NO_DATA, parseNumber } from "./format";

function el(attrs: Record<string, string> = {}): HTMLElement {
  const e = document.createElement("span");
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("formatNumber", () => {
  test.each([
    // [attrs, n, defaults, en, nl]
    [{}, 1234.5, { precision: 1 }, "1234.5", "1234,5"],
    [{}, 12345.5, { precision: 1 }, "12,345.5", "12.345,5"],
    [{}, 12345, { precision: 0 }, "12,345", "12.345"],
    [{}, 2026, { precision: 0 }, "2026", "2026"],
    [{ precision: "2" }, 3.14159, {}, "3.14", "3,14"],
    [{ format: "compact" }, 12345, {}, "12.3K", "12,3K"],
    [{ format: "percent" }, 0.42, {}, "42%", "42%"],
    [{ format: "percent", precision: "1" }, 0.4237, {}, "42.4%", "42,4%"],
    [{ format: "bytes" }, 512, {}, "512 B", "512 B"],
    [{ format: "bytes" }, 1536, {}, "1.5 KiB", "1,5 KiB"],
    [{ format: "bytes" }, 5 * 1024 ** 3, {}, "5.0 GiB", "5,0 GiB"],
    [{ format: "duration" }, 12, {}, "12s", "12s"],
    [{ format: "duration" }, 59.7, {}, "1m", "1m"],
    [{ format: "bytes" }, 1048575, {}, "1.0 MiB", "1,0 MiB"],
    [{ format: "duration" }, 3840, {}, "1h 4m", "1h 4m"],
    [{ format: "duration" }, 7200, {}, "2h", "2h"],
    [{ format: "duration" }, 90061, {}, "1d 1h", "1d 1h"],
    [{ format: "currency" }, 12.5, {}, "€12.50", "€ 12,50"],
    [{ format: "currency", currency: "usd" }, 12.5, {}, "$12.50", "US$ 12,50"],
  ] as const)("%o %p", (attrs, n, defaults, en, nl) => {
    expect(formatNumber(el({ ...attrs, locale: "en" }), n, defaults)).toBe(en);
    expect(formatNumber(el({ ...attrs, locale: "nl" }), n, defaults).replace(/ /g, " ")).toBe(nl);
  });

  test("compact shortens number and currency, keeps an element precision, leaves the other formats", () => {
    expect(formatNumber(el({ locale: "en", format: "currency" }), 11180, { compact: true })).toBe("€11.2K");
    expect(formatNumber(el({ locale: "en", format: "currency", precision: "0" }), 11180, { compact: true })).toBe("€11K");
    expect(formatNumber(el({ locale: "en" }), 1240, { precision: 0, compact: true })).toBe("1.2K");
    expect(formatNumber(el({ locale: "en", format: "percent" }), 0.42, { compact: true })).toBe("42%");
  });

  test("non-finite input is no data, never 0", () => {
    expect(formatNumber(el(), NaN)).toBe(NO_DATA);
    expect(formatNumber(el(), Infinity)).toBe(NO_DATA);
  });

  test("an element precision beats the component default", () => {
    expect(formatNumber(el({ locale: "en", precision: "3" }), 1, { precision: 0 })).toBe("1.000");
  });

  test("minDigits zero-pads and grouping can be switched off", () => {
    expect(formatNumber(el({ locale: "en" }), 47, { precision: 0, minDigits: 3 })).toBe("047");
    expect(formatNumber(el({ locale: "en" }), 123456, { precision: 0, grouping: false })).toBe("123456");
    expect(formatNumber(el({ locale: "en" }), 1234, { precision: 0, grouping: true })).toBe("1,234");
  });

  test("an unknown format reads number, an invalid locale does not throw", () => {
    expect(formatNumber(el({ locale: "en", format: "nope" }), 5, { precision: 0 })).toBe("5");
    expect(() => formatNumber(el({ locale: "!!" }), 5)).not.toThrow();
  });
});

describe("formatValue", () => {
  test("appends the unit with a space, but not to no data", () => {
    expect(formatValue(el({ locale: "en", unit: "ms" }), 42, { precision: 0 })).toBe("42 ms");
    expect(formatValue(el({ unit: "ms" }), NaN)).toBe(NO_DATA);
  });
});

describe("localeOf", () => {
  test("own locale, then the nearest lang across a shadow root, then navigator", () => {
    document.body.innerHTML = `<div lang="nl"><section id="host"></section></div>`;
    const host = document.getElementById("host")!;
    const root = host.attachShadow({ mode: "open" });
    const inner = document.createElement("span");
    root.appendChild(inner);
    expect(localeOf(inner)).toBe("nl");
    inner.setAttribute("locale", "de");
    expect(localeOf(inner)).toBe("de");
    expect(localeOf(el())).toBe(navigator.language);
  });
});

describe("coord", () => {
  test("fixed decimals for geometry", () => {
    expect(coord(1.23456)).toBe("1.23");
    expect(coord(1.25, 1)).toBe("1.3");
  });
});

describe("instruments format through the shared helper", () => {
  const shadowText = (e: Element, sel: string) => e.shadowRoot!.querySelector(sel)!.textContent;
  const mount = (html: string) => {
    document.body.innerHTML = html;
    return document.body.firstElementChild as HTMLElement;
  };
  test("stat reads locale and precision", async () => {
    await import("./index");
    expect(shadowText(mount(`<talos-stat value="12345.5" precision="1" locale="nl"></talos-stat>`), ".num")).toBe("12.345,5");
    expect(shadowText(mount(`<talos-stat value="12345.5" precision="1" locale="en"></talos-stat>`), ".num")).toBe("12,345.5");
  });
  test("stat inherits the nearest lang", () => {
    document.body.innerHTML = `<div lang="nl"><talos-stat value="1.5" precision="1"></talos-stat></div>`;
    expect(shadowText(document.querySelector("talos-stat")!, ".num")).toBe("1,5");
  });
  test("gauge and meter take format", () => {
    expect(shadowText(mount(`<talos-gauge value="0.42" max="1" format="percent" locale="en"></talos-gauge>`), ".readout")).toBe("42%");
    expect(shadowText(mount(`<talos-meter value="2048" max="4096" format="bytes" locale="en"></talos-meter>`), ".readout")).toBe("2.0 KiB");
  });
  test("odometer groups in the element's locale", () => {
    const el = mount(`<talos-odometer value="12345" group locale="nl"></talos-odometer>`);
    expect(el.getAttribute("aria-label")).toBe("12.345");
  });
  test("readout formats a numeric value only when asked", () => {
    expect(mount(`<talos-readout value="3.14159"></talos-readout>`).getAttribute("aria-label")).toBe("3.14159");
    expect(mount(`<talos-readout value="3.14159" precision="2" locale="nl"></talos-readout>`).getAttribute("aria-label")).toBe("3,14");
    expect(mount(`<talos-readout value="OK" precision="2"></talos-readout>`).getAttribute("aria-label")).toBe("OK");
  });
  test("delta magnitude and compass heading", () => {
    expect(shadowText(mount(`<talos-delta value="10.25" from="9" precision="2" locale="nl"></talos-delta>`), ".mag")).toBe("1,25");
    expect(shadowText(mount(`<talos-compass heading="7"></talos-compass>`), ".readout")).toBe("007°");
  });
  test("a format attribute set after connect re-renders", async () => {
    const el = mount(`<talos-gauge value="0.5" max="1" locale="en"></talos-gauge>`);
    expect(shadowText(el, ".readout")).toBe("1");
    el.setAttribute("format", "percent");
    await new Promise((r) => setTimeout(r, 0));
    expect(shadowText(el, ".readout")).toBe("50%");
  });
});

describe("parseNumber", () => {
  test.each([
    ["en", "1,234.5", 1234.5],
    ["en", "-12", -12],
    ["en", "\u221212.5", -12.5],
    ["en", ".5", 0.5],
    ["nl", "1.234,5", 1234.5],
    ["nl", "12,5", 12.5],
    ["nl", "12.5", 12.5],
    ["nl", "1.234", 1234],
    ["de-CH", "1\u2019234.5", 1234.5],
    ["fr", "1\u202f234,5", 1234.5],
  ])("%s reads %p as %p", (locale, text, n) => {
    expect(parseNumber(el({ locale }), text)).toBe(n);
  });
  test("blank and unreadable text is NaN", () => {
    for (const t of ["", "  ", "abc", "1.2.3,4,5", "12abc", "--1"]) expect(parseNumber(el({ locale: "en" }), t)).toBeNaN();
  });
});

describe("currencyParts", () => {
  test("symbol side and minor digits follow the locale and currency", () => {
    expect(currencyParts(el({ locale: "en", currency: "usd" }))).toEqual({ symbol: "$", leading: true, digits: 2 });
    expect(currencyParts(el({ locale: "de", currency: "EUR" }))).toEqual({ symbol: "€", leading: false, digits: 2 });
    expect(currencyParts(el({ locale: "en", currency: "JPY" })).digits).toBe(0);
    expect(currencyParts(el({ locale: "en" })).symbol).toBe("€");
  });
});
