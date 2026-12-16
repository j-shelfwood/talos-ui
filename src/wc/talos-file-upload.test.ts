import { afterEach, describe, expect, test } from "bun:test";
import { stubInternals } from "../../test/dom/internals";
import { accepts } from "./talos-file-upload";

const internals = stubInternals();

describe("accept matching", () => {
  test("extensions, wildcard and exact types; empty accepts all", () => {
    const png = { name: "Shot.PNG", type: "image/png" };
    expect(accepts(png, "image/*")).toBe(true);
    expect(accepts(png, ".png")).toBe(true);
    expect(accepts(png, "application/pdf, .jpg")).toBe(false);
    expect(accepts(png, "image/png")).toBe(true);
    expect(accepts(png, null)).toBe(true);
  });
});

describe("<talos-file-upload>", async () => {
  const { define } = await import("./register");
  const { TalosFileUpload } = await import("./talos-file-upload");
  define("talos-file-upload", TalosFileUpload);
  type U = InstanceType<typeof TalosFileUpload>;

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const file = (name: string, size: number, type: string) => new File([new Uint8Array(size)], name, { type });
  const mount = (attrs = `multiple`) => {
    document.body.innerHTML = `<talos-file-upload name="docs" label="Documents" locale="en" ${attrs}></talos-file-upload>`;
    const el = document.querySelector("talos-file-upload") as U;
    const root = el.shadowRoot!;
    const zone = root.querySelector<HTMLElement>('[part="zone"]')!;
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    const drop = (files: File[]) => {
      const e = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(e, "dataTransfer", { value: { files } });
      zone.dispatchEvent(e);
    };
    const choose = (files: File[]) => {
      Object.defineProperty(input, "files", { value: files, configurable: true });
      input.dispatchEvent(new Event("change"));
    };
    const rows = () => [...root.querySelectorAll('[part="file"]')].map((r) => r.textContent);
    const status = () => root.querySelector('[part="status"]')!.textContent;
    const changes: unknown[] = [];
    el.addEventListener("talos:change", (e) => changes.push((e as CustomEvent).detail));
    return { el, root, zone, input, drop, choose, rows, status, changes };
  };

  test("dropped files are listed with their size and submitted under the name", () => {
    const { el, drop, rows, status, changes } = mount();
    drop([file("a.pdf", 2048, "application/pdf"), file("b.png", 10, "image/png")]);
    expect(rows()).toEqual(["a.pdf2.0 KiB✕", "b.png10 B✕"]);
    expect(status()).toBe("2 files chosen");
    expect(el.value).toEqual(["a.pdf", "b.png"]);
    const data = internals(el).formValue as FormData;
    expect((data.getAll("docs") as File[]).map((f) => f.name)).toEqual(["a.pdf", "b.png"]);
    expect(changes).toHaveLength(1);
  });

  test("accept and max-size leave files out and say why", () => {
    const { el, drop, status } = mount(`multiple accept=".pdf" max-size="1000"`);
    drop([file("ok.pdf", 10, "application/pdf"), file("x.png", 10, "image/png"), file("big.pdf", 5000, "application/pdf")]);
    expect(el.value).toEqual(["ok.pdf"]);
    expect(status()).toBe("1 file chosen. x.png: type not accepted; big.pdf: larger than 1000 B");
  });

  test("without multiple a new file replaces the old one", () => {
    const { el, choose } = mount(``);
    choose([file("one.txt", 1, "text/plain")]);
    choose([file("two.txt", 1, "text/plain")]);
    expect(el.value).toEqual(["two.txt"]);
  });

  test("the browse button opens the native chooser; remove drops one file and moves focus", () => {
    const { el, root, input, drop, rows } = mount();
    let opened = 0;
    input.click = () => void opened++;
    root.querySelector<HTMLButtonElement>('[part="button"]')!.click();
    expect(opened).toBe(1);
    drop([file("a.txt", 1, "text/plain"), file("b.txt", 1, "text/plain")]);
    const rm = root.querySelector<HTMLButtonElement>('button[data-index="0"]')!;
    expect(rm.getAttribute("aria-label")).toBe("Remove a.txt");
    rm.click();
    expect(rows()).toEqual(["b.txt1 B✕"]);
    expect(root.activeElement).toBe(root.querySelector('button[data-index="0"]'));
    expect(el.files).toHaveLength(1);
  });

  test("required, reset, disabled", () => {
    const { el, drop } = mount(`multiple required`);
    expect(internals(el).flags.valueMissing).toBe(true);
    drop([file("a.txt", 1, "text/plain")]);
    expect(internals(el).flags).toEqual({});
    el.formResetCallback();
    expect(el.files).toEqual([]);
    expect(internals(el).formValue).toBeNull();
    el.disabled = true;
    drop([file("a.txt", 1, "text/plain")]);
    expect(el.files).toEqual([]);
  });
});
