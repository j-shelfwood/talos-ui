/**
 * <talos-download> — a download button that shows its progress: a press fetches
 * `href`, fills the button as the bytes arrive (the percent in the label when
 * the server sends Content-Length), then saves the file under `filename`.
 *
 *   <talos-download href="/exports/runs.csv" filename="runs.csv" busy-label="Downloading {progress}">
 *     <button class="talos-button">Export CSV</button>
 *   </talos-download>
 *
 * The fetch is same-origin by default (`credentials: "same-origin"`); a
 * cross-origin file needs CORS. Everything else is <talos-action>: labels,
 * `reset`, the live region, `state`, talos:action (cancel it to handle the
 * download yourself) / talos:done (detail.value is the Blob) / talos:failed.
 *
 * Attributes:
 *   href          the file URL
 *   filename      the saved name (default: the last path segment of href)
 *   busy-label    label while downloading; {progress} is the percent (default "Downloading {progress}")
 *   done-label    label after the save (default "Downloaded")
 *   failed-label  label on a network or HTTP error (default "Download failed")
 */
import { ACTION_ATTRS, TalosAction, type ActionDetail, type ActionState } from "./talos-action";

const LABELS: Partial<Record<ActionState, string>> = { busy: "Downloading {progress}", done: "Downloaded", failed: "Download failed" };

export class TalosDownload extends TalosAction {
  static get observedAttributes() {
    return [...ACTION_ATTRS, "href", "filename"];
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (name === "href" || name === "filename") return;
    super.attributeChangedCallback(name, old, value);
  }

  protected defaultLabel(state: ActionState): string {
    return LABELS[state] ?? super.defaultLabel(state);
  }

  protected async perform(detail: ActionDetail): Promise<Blob> {
    const href = this.getAttribute("href");
    if (!href) throw new Error("talos-download: no href");
    const res = await fetch(href, { credentials: "same-origin" });
    if (!res.ok) throw new Error(`talos-download: HTTP ${res.status}`);
    const total = Number(res.headers.get("content-length"));
    detail.progress(total > 0 ? 0 : null);
    const blob = await this.read(res, total, detail);
    this.save(blob, this.getAttribute("filename") || this.nameFrom(href));
    return blob;
  }

  /** The body as a Blob, reporting progress per chunk when the size is known. */
  private async read(res: Response, total: number, detail: ActionDetail): Promise<Blob> {
    const type = res.headers.get("content-type") ?? "";
    if (!res.body || !(total > 0)) return new Blob([await res.arrayBuffer()], { type });
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.byteLength;
      detail.progress(got / total);
    }
    return new Blob(chunks as BlobPart[], { type });
  }

  private nameFrom(href: string): string {
    const last = href.split(/[?#]/)[0].split("/").pop() || "download";
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  }

  private save(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.hidden = true;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-download": TalosDownload;
  }
}
