import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The web components speak one severity vocabulary (bands.ts: nominal /
 * warning / critical). Every CSS status modifier accepts those names too, as
 * the same rule as its legacy modifier, so markup can be written with one
 * word set. The legacy names stay (aliases, nothing removed).
 */

const SRC = import.meta.dir;
const css = ["talos-feedback.css", "talos-data.css"].map((f) => readFileSync(join(SRC, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1].split(",").map((s) => s.trim()), body: m[2].trim() }));

// [base, legacy modifier, band modifier]; the suffix (e.g. ::before) is kept.
const PAIRS: [string, string, string][] = [
  [".talos-meter", "ok", "nominal"], [".talos-meter", "warn", "warning"], [".talos-meter", "crit", "critical"],
  [".talos-progress", "ok", "nominal"], [".talos-progress", "warn", "warning"], [".talos-progress", "crit", "critical"],
  [".talos-badge", "success", "nominal"], [".talos-badge", "danger", "critical"],
  [".talos-alert", "success", "nominal"], [".talos-alert", "danger", "critical"],
  [".talos-toast", "success", "nominal"], [".talos-toast", "danger", "critical"],
  [".talos-log__row", "success", "nominal"], [".talos-log__row", "warn", "warning"], [".talos-log__row", "error", "critical"],
  [".talos-status__item", "online", "nominal"], [".talos-status__item", "degraded", "warning"], [".talos-status__item", "offline", "critical"],
  [".talos-avatar__status", "online", "nominal"], [".talos-avatar__status", "offline", "critical"],
];

describe("severity names", () => {
  test.each(PAIRS)("%s--%s is also %s--%s", (base, legacy, band) => {
    const rule = rules.find((r) => r.selectors.some((s) => s.startsWith(`${base}--${legacy}`) && !/[\w-]/.test(s[`${base}--${legacy}`.length] ?? "")));
    expect(rule).toBeDefined();
    const legacySel = rule!.selectors.find((s) => s.startsWith(`${base}--${legacy}`))!;
    expect(rule!.selectors).toContain(legacySel.replace(`--${legacy}`, `--${band}`));
  });
});
