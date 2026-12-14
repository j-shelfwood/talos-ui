import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { installDialogOpener } from "./dialog";

/**
 * happy-dom 21 has showModal()/close()/returnValue and closes a dialog from a
 * `<form method="dialog">` submit, but no Esc, focus trap or Invoker Commands:
 * those run in the real-browser suite (test/visual/chamfer.ts). Here a close
 * from "any cause" is the browser calling close(), which is what Esc and a
 * backdrop click do.
 */

let dispose: () => void = () => {};

beforeEach(() => {
  document.body.innerHTML = `
    <button id="open" type="button" data-talos-dialog-open="dlg"><span id="inner">Open</span></button>
    <button id="invoke" type="button" commandfor="dlg" command="show-modal">Invoke</button>
    <dialog id="dlg" class="talos-dialog">
      <form method="dialog">
        <button id="x" type="button" data-talos-dialog-close>×</button>
        <button id="cancel" type="button" data-talos-dialog-close value="cancel">Cancel</button>
        <button id="ok" value="confirm">OK</button>
        <button id="inv-close" type="button" commandfor="dlg" command="close" value="closed">Close</button>
      </form>
    </dialog>`;
  dispose = installDialogOpener();
});

afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const dlg = () => $<HTMLDialogElement>("dlg");
const record = () => {
  const events: { type: string; detail: unknown }[] = [];
  for (const type of ["talos:open", "talos:close"]) document.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent).detail }));
  return events;
};

describe("dialog opener", () => {
  test("data-talos-dialog-open opens the dialog with showModal() and emits talos:open {opener}", () => {
    let modal = false;
    const original = dlg().showModal.bind(dlg());
    dlg().showModal = () => {
      modal = true;
      original();
    };
    const events = record();
    $("inner").click();
    expect(dlg().open).toBe(true);
    expect(modal).toBe(true);
    expect(events).toEqual([{ type: "talos:open", detail: { opener: $("open") } }]);
  });

  test("talos:open and talos:close bubble and are composed", () => {
    const seen: Event[] = [];
    dlg().addEventListener("talos:open", (e) => seen.push(e));
    dlg().addEventListener("talos:close", (e) => seen.push(e));
    $("open").click();
    $("x").click();
    expect(seen.map((e) => [e.type, e.bubbles, e.composed])).toEqual([
      ["talos:open", true, true],
      ["talos:close", true, true],
    ]);
  });

  test("data-talos-dialog-close closes the nearest dialog, its value becomes returnValue", () => {
    const events = record();
    $("open").click();
    $("cancel").click();
    expect(dlg().open).toBe(false);
    expect(dlg().returnValue).toBe("cancel");
    expect(events.at(-1)).toEqual({ type: "talos:close", detail: { returnValue: "cancel" } });
  });

  test("a close button without value leaves returnValue empty", () => {
    $("open").click();
    $("x").click();
    expect(dlg().open).toBe(false);
    expect(dlg().returnValue).toBe("");
  });

  test("a <form method=dialog> submitter closes it with its value, talos:close fires once", () => {
    const events = record();
    $("open").click();
    $("ok").click();
    expect(dlg().open).toBe(false);
    expect(events.filter((e) => e.type === "talos:close")).toEqual([{ type: "talos:close", detail: { returnValue: "confirm" } }]);
  });

  test("a close from any other cause (Esc, backdrop, code) emits talos:close and returns focus to the opener", () => {
    const events = record();
    $("open").focus();
    $("open").click();
    $("cancel").focus();
    dlg().close("esc");
    expect(events.at(-1)).toEqual({ type: "talos:close", detail: { returnValue: "esc" } });
    expect(document.activeElement).toBe($("open"));
  });

  test("focus is not returned to an opener that left the document", () => {
    $("open").click();
    $("cancel").focus();
    $("open").remove();
    dlg().close();
    expect(document.activeElement).not.toBe($("open"));
  });

  test("talos:close fires only for a dialog the module opened", () => {
    const events = record();
    dlg().showModal();
    dlg().close();
    expect(events).toEqual([]);
  });

  test("a second open click on an open dialog emits nothing", () => {
    const events = record();
    $("open").click();
    $("open").click();
    expect(events.filter((e) => e.type === "talos:open").length).toBe(1);
  });

  test("a prevented click opens nothing", () => {
    $("open").addEventListener("click", (e) => e.preventDefault());
    $("open").click();
    expect(dlg().open).toBe(false);
  });

  test("installing twice keeps one listener set and returns the same dispose", () => {
    expect(installDialogOpener()).toBe(dispose);
    const events = record();
    $("open").click();
    $("x").click();
    expect(events.map((e) => e.type)).toEqual(["talos:open", "talos:close"]);
  });

  test("dispose removes the listeners; a later install works again", () => {
    dispose();
    $("open").click();
    expect(dlg().open).toBe(false);
    dispose = installDialogOpener();
    $("open").click();
    expect(dlg().open).toBe(true);
  });
});

describe("Invoker Commands", () => {
  test("polyfilled where the browser lacks them: show-modal opens, close closes with the value", () => {
    expect("commandForElement" in HTMLButtonElement.prototype).toBe(false);
    const events = record();
    $("invoke").click();
    expect(dlg().open).toBe(true);
    $("inv-close").click();
    expect(dlg().open).toBe(false);
    expect(dlg().returnValue).toBe("closed");
    expect(events).toEqual([
      { type: "talos:open", detail: { opener: $("invoke") } },
      { type: "talos:close", detail: { returnValue: "closed" } },
    ]);
    expect(document.activeElement).toBe($("invoke"));
  });

  test("native where the browser has them: the click is left to the browser, its show-modal command opens through the module", () => {
    dispose();
    Object.defineProperty(HTMLButtonElement.prototype, "commandForElement", { configurable: true, get: () => null });
    try {
      dispose = installDialogOpener();
      $("invoke").click();
      expect(dlg().open).toBe(false);
      const events = record();
      const command = Object.assign(new Event("command", { cancelable: true }), { command: "show-modal", source: $("invoke") });
      dlg().dispatchEvent(command);
      expect(command.defaultPrevented).toBe(true);
      expect(dlg().open).toBe(true);
      expect(events).toEqual([{ type: "talos:open", detail: { opener: $("invoke") } }]);
      dlg().close("done");
      expect(events.at(-1)).toEqual({ type: "talos:close", detail: { returnValue: "done" } });
    } finally {
      delete (HTMLButtonElement.prototype as { commandForElement?: unknown }).commandForElement;
    }
  });

  test("the polyfill leaves a form-owned submit button to submit, as the browser does", () => {
    document.body.insertAdjacentHTML("beforeend", `<form id="f" onsubmit="return false"><button id="sub" commandfor="dlg" command="show-modal">Go</button></form>`);
    $("sub").click();
    expect(dlg().open).toBe(false);
  });

  test("a stale close event that arrives after a reopen is ignored", () => {
    const events = record();
    $("open").click();
    dlg().close("x");
    events.length = 0;
    $("open").click();
    dlg().dispatchEvent(new Event("close"));
    expect(dlg().open).toBe(true);
    expect(events.map((e) => e.type)).toEqual(["talos:open"]);
    dlg().close("y");
    expect(events.at(-1)).toEqual({ type: "talos:close", detail: { returnValue: "y" } });
  });

  test("a native command the page cancels opens nothing", () => {
    const events = record();
    dlg().addEventListener("command", (e) => e.preventDefault());
    dlg().dispatchEvent(Object.assign(new Event("command", { cancelable: true }), { command: "show-modal", source: $("invoke") }));
    expect(dlg().open).toBe(false);
    expect(events).toEqual([]);
  });

  test("opening resets returnValue, so a later dismissal reads empty", () => {
    $("open").click();
    $("cancel").click();
    expect(dlg().returnValue).toBe("cancel");
    $("open").click();
    expect(dlg().returnValue).toBe("");
  });
});
