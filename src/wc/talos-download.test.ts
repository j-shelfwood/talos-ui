import { afterEach, describe, expect, test } from "bun:test";
import "./index";
import type { TalosDownload } from "./talos-download";

const tick = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const realFetch = globalThis.fetch;
const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;

afterEach(() => {
  document.body.innerHTML = "";
  globalThis.fetch = realFetch;
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
});

/** A response whose body arrives in chunks the test releases one by one. */
function chunked(parts: string[], length: number | null) {
  const enc = new TextEncoder();
  let push!: (i: number) => void;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      push = (i) => (i < parts.length ? c.enqueue(enc.encode(parts[i])) : c.close());
    },
  });
  const headers: Record<string, string> = { "content-type": "text/csv" };
  if (length !== null) headers["content-length"] = String(length);
  return { res: new Response(body, { headers }), push };
}

describe("<talos-download>", () => {
  test("fills and labels progress per chunk, then saves the blob under filename", async () => {
    const { res, push } = chunked(["ab", "cd"], 4);
    const urls: string[] = [];
    globalThis.fetch = (async (u: string) => (urls.push(u), res)) as typeof fetch;
    const saved: { href?: string; name?: string } = {};
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => {};
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      saved.href = this.getAttribute("href")!;
      saved.name = this.download;
    };
    try {
      document.body.innerHTML = `<talos-download href="/exports/runs.csv" locale="en" reset="0"><button>Export</button></talos-download>`;
      const el = document.querySelector("talos-download") as TalosDownload;
      let blob: Blob | null = null;
      el.addEventListener("talos:done", (e) => (blob = (e as CustomEvent).detail.value));
      el.querySelector("button")!.click();
      expect(el.state).toBe("busy");
      await tick();
      expect(el.querySelector("button")!.textContent).toBe("Downloading 0%");
      push(0);
      await tick();
      expect(el.style.getPropertyValue("--talos-progress")).toBe("0.5");
      expect(el.querySelector("button")!.textContent).toBe("Downloading 50%");
      push(1);
      push(2);
      await tick(5);
      expect(el.state).toBe("done");
      expect(el.querySelector("button")!.textContent).toBe("Downloaded");
      expect(urls).toEqual(["/exports/runs.csv"]);
      expect(saved).toEqual({ href: "blob:x", name: "runs.csv" });
      expect(await (blob as unknown as Blob).text()).toBe("abcd");
    } finally {
      HTMLAnchorElement.prototype.click = click;
    }
  });

  test("an HTTP error ends in Download failed and saves nothing", async () => {
    globalThis.fetch = (async () => new Response("no", { status: 404 })) as unknown as typeof fetch;
    let saves = 0;
    URL.createObjectURL = () => (saves++, "blob:x");
    document.body.innerHTML = `<talos-download href="/missing.zip" reset="0"><button>Get</button></talos-download>`;
    const el = document.querySelector("talos-download") as TalosDownload;
    let error: Error | null = null;
    el.addEventListener("talos:failed", (e) => (error = (e as CustomEvent).detail.error));
    el.querySelector("button")!.click();
    await tick(5);
    expect(el.state).toBe("failed");
    expect(el.querySelector("button")!.textContent).toBe("Download failed");
    expect(error!.message).toContain("404");
    expect(saves).toBe(0);
  });

  test("a cancelled talos:action leaves the download to the listener", async () => {
    let fetched = 0;
    globalThis.fetch = (async () => (fetched++, new Response("x"))) as unknown as typeof fetch;
    document.body.innerHTML = `<talos-download href="/f"><button>Get</button></talos-download>`;
    const el = document.querySelector("talos-download") as TalosDownload;
    el.addEventListener("talos:action", (e) => e.preventDefault());
    el.querySelector("button")!.click();
    await tick();
    expect(fetched).toBe(0);
    expect(el.state).toBe("idle");
  });
});
