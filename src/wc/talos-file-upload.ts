/**
 * <talos-file-upload> — upload files or pictures: a drop zone with a browse
 * button, and the chosen files listed with their size and a remove button;
 * form-associated, so the files submit with the form.
 *
 *   <form method="post" enctype="multipart/form-data">
 *     <talos-file-upload name="photos" accept="image/*,.pdf" multiple max-size="5242880" label="Photos"></talos-file-upload>
 *   </form>
 *
 * Drop files on the zone or press the button (a native file chooser). A file
 * that `accept` or `max-size` rules out is left out and named in the status
 * line, which also counts what is chosen (a polite live region). Without
 * `multiple` a new file replaces the old one. The default slot replaces the
 * zone's prompt text.
 *
 * Attributes:
 *   name          form field name; one entry per file
 *   accept        as on <input type=file>: `.ext`, `type/*`, `type/subtype`, comma-separated
 *   multiple      keep several files                      (flag)
 *   max-size      largest file in bytes
 *   label         accessible name of the zone and the button text's context
 *   button-label  the button text                          (default "Browse")
 *   disabled      no drop, no browse, no remove
 *   required      no file is invalid (valueMissing)
 *
 * Properties: el.files (File[]) — get; el.value (string[]) — the file names;
 *             setting `value` to "" or [] clears the files. el.clear().
 * Events:   input, change (native, bubbling) then talos:change — detail = { files, rejected }
 *           — fired when files are added or removed by the user.
 * Parts:    zone, prompt, button, list, file (each row), file-name, file-size, remove, status.
 * Slots:    (default) the prompt text.
 *
 * Form-associated: submits each file as `name=<File>`, a form reset clears
 * the list, and a disabled fieldset disables it.
 */
import { num, upgradeProps } from "./bands";
import { FormControl, fireValueChange } from "./form";
import { formatByteSize } from "./format";

/** Whether `file` matches an `accept` list (empty accepts everything). */
export function accepts(file: { name: string; type: string }, accept: string | null): boolean {
  const tokens = (accept ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (!tokens.length) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return tokens.some((t) =>
    t.startsWith(".") ? name.endsWith(t) : t.endsWith("/*") ? type.startsWith(t.slice(0, -1)) : type === t,
  );
}

export interface FileUploadChangeDetail {
  files: File[];
  rejected: File[];
}

export class TalosFileUpload extends FormControl {
  static get observedAttributes() {
    return ["accept", "multiple", "max-size", "label", "button-label", "disabled", "required"];
  }

  private root: ShadowRoot;
  private zone: HTMLElement;
  private button: HTMLButtonElement;
  private input: HTMLInputElement;
  private list: HTMLElement;
  private status: HTMLElement;
  private chosen: File[] = [];
  /** The status line: what was left out on the last add. */
  private note = "";

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = /* html */ `
      <style>
        :host {
          --_edge: var(--talos-edge-default, hsl(0 0% 100% / 0.18));
          --_edge-strong: var(--talos-edge-strong, hsl(0 0% 100% / 0.4));
          --_fg: var(--talos-text-primary, hsl(0 0% 100% / 0.92));
          --_muted: var(--talos-text-secondary, hsl(0 0% 100% / 0.66));
          --_fill: var(--talos-hud-fill, hsl(0 0% 5%));
          --_hover: hsl(var(--talos-foreground-hsl, 0 0% 100%) / 0.06);
          --_ring: var(--talos-focus-ring, hsl(0 0% 100% / 0.9));
          --_cut: var(--talos-chamfer, 14px);
          display: block;
          font-family: var(--talos-font-body, system-ui, sans-serif);
          font-size: var(--talos-text-sm, 0.8rem);
          color: var(--_fg);
        }
        :host([hidden]) { display: none; }
        .zone {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.6rem;
          padding: 1.25rem 1rem;
          border: 1px dashed var(--_edge-strong);
          background-color: var(--_fill);
          background-image:
            linear-gradient(to bottom left, transparent calc(50% - 1px), var(--_edge-strong) calc(50% - 1px), var(--_edge-strong) 50%, transparent 50%),
            linear-gradient(to top right, transparent calc(50% - 1px), var(--_edge-strong) calc(50% - 1px), var(--_edge-strong) 50%, transparent 50%);
          background-size: var(--_cut) var(--_cut), var(--_cut) var(--_cut);
          background-position: 100% 0, 0 100%;
          background-origin: border-box;
          background-repeat: no-repeat;
          clip-path: polygon(0 0, calc(100% - var(--_cut)) 0, 100% var(--_cut), 100% 100%, var(--_cut) 100%, 0 calc(100% - var(--_cut)));
          text-align: center;
          transition: var(--talos-still, background-color var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease), border-color var(--talos-dur-fast, 180ms) var(--talos-ease-out, ease));
        }
        .zone[data-over] { border-style: solid; border-color: var(--_fg); background-color: var(--_hover); }
        .prompt { color: var(--_muted); }
        button {
          appearance: none;
          padding: 0.35rem 0.9rem;
          border: 1px solid var(--_edge-strong);
          border-radius: var(--talos-radius-sm, 2px);
          background: transparent;
          color: var(--_fg);
          font-family: var(--talos-font-display, system-ui);
          font-size: calc(0.7rem * var(--talos-type-scale, 1));
          text-transform: uppercase;
          letter-spacing: var(--talos-tracking-hud-tight, 0.08em);
          cursor: pointer;
        }
        button:hover:not(:disabled) { background: var(--_hover); }
        button:focus-visible { outline: var(--talos-focus-ring-width, 1px) solid var(--_ring); outline-offset: 2px; }
        button:disabled { opacity: 0.45; cursor: not-allowed; }
        input[type="file"] { display: none; }
        ul { list-style: none; margin: 0.5rem 0 0; padding: 0; display: grid; gap: 2px; }
        ul:empty { display: none; }
        li {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.35rem 0.5rem;
          border-inline-start: 2px solid var(--_edge-strong);
          background: var(--_hover);
        }
        .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .size { color: var(--_muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
        .remove { padding: 0.15rem 0.45rem; border-color: var(--_edge); }
        .status { margin-top: 0.4rem; color: var(--_muted); font-size: calc(0.7rem * var(--talos-type-scale, 1)); }
        .status:empty { display: none; }
        .zone[aria-disabled="true"] { opacity: 0.45; }
        @media (prefers-reduced-motion: reduce) { .zone { transition: none; } }
        @media (forced-colors: active) {
          .zone { border-color: CanvasText; background-image: none; clip-path: none; }
          .zone[data-over] { border-color: Highlight; }
          button { border-color: ButtonText; color: ButtonText; }
          li { border-color: CanvasText; }
        }
      </style>
      <div class="zone" part="zone" role="group">
        <span class="prompt" part="prompt"><slot>Drop files here or</slot></span>
        <button type="button" part="button"></button>
        <input type="file" tabindex="-1" aria-hidden="true" />
      </div>
      <ul part="list"></ul>
      <div class="status" part="status" role="status" aria-live="polite"></div>`;
    this.zone = this.root.querySelector(".zone")!;
    this.button = this.root.querySelector('[part="button"]')!;
    this.input = this.root.querySelector('input[type="file"]')!;
    this.list = this.root.querySelector("ul")!;
    this.status = this.root.querySelector(".status")!;
    this.button.addEventListener("click", () => {
      if (!this.isDisabled()) this.input.click();
    });
    this.input.addEventListener("change", () => {
      const files = [...(this.input.files ?? [])];
      this.input.value = "";
      this.add(files);
    });
    this.zone.addEventListener("dragenter", this.onDragOver);
    this.zone.addEventListener("dragover", this.onDragOver);
    this.zone.addEventListener("dragleave", (e) => {
      if (!this.zone.contains(e.relatedTarget as Node | null)) this.zone.removeAttribute("data-over");
    });
    this.zone.addEventListener("drop", (e: DragEvent) => {
      e.preventDefault();
      this.zone.removeAttribute("data-over");
      if (!this.isDisabled()) this.add([...(e.dataTransfer?.files ?? [])]);
    });
    this.list.addEventListener("click", (e) => {
      const btn = (e.target as Element).closest<HTMLElement>("button[data-index]");
      if (btn && !this.isDisabled()) this.removeAt(Number(btn.dataset.index));
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    upgradeProps(this, ["name", "disabled", "value"]);
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.render();
  }

  /** The chosen files, in the order they were added. */
  get files(): File[] {
    return [...this.chosen];
  }

  get value(): string[] {
    return this.chosen.map((f) => f.name);
  }
  /** Only clearing is possible: a script cannot choose files for the user. */
  set value(v: string | string[] | number | null) {
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) this.clear();
  }

  /** Remove every file (no change event: not a user action). */
  clear(): void {
    this.chosen = [];
    this.note = "";
    this.render();
  }

  formResetCallback(): void {
    this.clear();
  }

  formStateRestoreCallback(): void {}

  private onDragOver = (e: DragEvent): void => {
    if (this.isDisabled()) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    this.zone.setAttribute("data-over", "");
  };

  /** Add the files the rules allow; name the rest. */
  private add(files: File[]): void {
    if (!files.length) return;
    const accept = this.getAttribute("accept");
    const max = num(this, "max-size", NaN);
    const ok: File[] = [];
    const rejected: File[] = [];
    const reasons: string[] = [];
    for (const f of files) {
      if (!accepts(f, accept)) {
        rejected.push(f);
        reasons.push(`${f.name}: type not accepted`);
      } else if (Number.isFinite(max) && f.size > max) {
        rejected.push(f);
        reasons.push(`${f.name}: larger than ${formatByteSize(this, max)}`);
      } else ok.push(f);
    }
    const multiple = this.hasAttribute("multiple");
    if (!multiple && ok.length > 1) {
      for (const f of ok.splice(1)) {
        rejected.push(f);
        reasons.push(`${f.name}: one file only`);
      }
    }
    this.note = reasons.join("; ");
    if (ok.length) this.chosen = multiple ? [...this.chosen, ...ok] : ok;
    this.render();
    if (ok.length || rejected.length) fireValueChange<FileUploadChangeDetail>(this, { files: this.files, rejected });
  }

  private removeAt(i: number): void {
    const gone = this.chosen[i];
    if (!gone) return;
    this.chosen = this.chosen.filter((_, k) => k !== i);
    this.note = `${gone.name} removed`;
    this.render();
    const next = this.list.querySelector<HTMLButtonElement>(`button[data-index="${Math.min(i, this.chosen.length - 1)}"]`);
    (next ?? this.button).focus();
    fireValueChange<FileUploadChangeDetail>(this, { files: this.files, rejected: [] });
  }

  protected render(): void {
    const disabled = this.isDisabled();
    const label = this.getAttribute("label");
    this.button.textContent = this.getAttribute("button-label") || "Browse";
    this.button.disabled = disabled;
    if (label) {
      this.zone.setAttribute("aria-label", label);
      this.button.setAttribute("aria-label", `${this.button.textContent}: ${label}`);
    } else {
      this.zone.removeAttribute("aria-label");
      this.button.removeAttribute("aria-label");
    }
    if (disabled) this.zone.setAttribute("aria-disabled", "true");
    else this.zone.removeAttribute("aria-disabled");
    this.input.accept = this.getAttribute("accept") ?? "";
    this.input.multiple = this.hasAttribute("multiple");

    this.list.replaceChildren(
      ...this.chosen.map((f, i) => {
        const li = document.createElement("li");
        li.setAttribute("part", "file");
        const name = document.createElement("span");
        name.className = "name";
        name.setAttribute("part", "file-name");
        name.textContent = f.name;
        name.title = f.name;
        const size = document.createElement("span");
        size.className = "size";
        size.setAttribute("part", "file-size");
        size.textContent = formatByteSize(this, f.size);
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "remove";
        rm.setAttribute("part", "remove");
        rm.dataset.index = String(i);
        rm.textContent = "✕";
        rm.setAttribute("aria-label", `Remove ${f.name}`);
        rm.disabled = disabled;
        li.append(name, size, rm);
        return li;
      }),
    );
    const count = this.chosen.length;
    const summary = count === 0 ? "" : count === 1 ? "1 file chosen" : `${count} files chosen`;
    this.status.textContent = [summary, this.note].filter(Boolean).join(". ");

    if (count && typeof FormData === "function") {
      const data = new FormData();
      for (const f of this.chosen) data.append(this.name, f);
      this.setFormValue(data);
    } else this.setFormValue(null);
    const missing = this.hasAttribute("required") && !count;
    this.setValidity(missing ? { valueMissing: true } : {}, missing ? "Please choose a file." : "", this.button);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-file-upload": TalosFileUpload;
  }
}
