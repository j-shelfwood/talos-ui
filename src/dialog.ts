/**
 * @j_shelfwood/talos-ui/dialog — declarative open and close for `.talos-dialog`
 * on a native light-DOM `<dialog>`. The browser keeps the behaviour (top layer,
 * inert page, focus trap, Esc, `closedby`, `<form method="dialog">`); this module
 * adds the triggers, the events and the focus return. No shadow DOM, so a slotted
 * form keeps submitting to its dialog.
 *
 *   import { installDialogOpener } from "@j_shelfwood/talos-ui/dialog";
 *   installDialogOpener();
 *
 *   <button type="button" data-talos-dialog-open="confirm">Delete</button>
 *   <dialog id="confirm" class="talos-dialog" closedby="any">…
 *     <button type="button" data-talos-dialog-close value="cancel">Cancel</button>
 *
 * Invoker Commands (`commandfor="confirm" command="show-modal"`, `command="close"`,
 * `command="request-close"`) run natively where the browser has them and are
 * polyfilled for dialogs where it does not.
 *
 * Events, composed and bubbling, on the dialog: `talos:open` {opener} after the
 * module opens it, `talos:close` {returnValue} once when that dialog closes for
 * any reason (Esc, backdrop, form, button, `close()` from code). Focus then goes
 * back to the opener if it is still in the document. Opening resets returnValue
 * to "", so a dismissal (Esc, backdrop) reads "" rather than the last answer.
 *
 * One delegated listener set on the document, installed idempotently (a second
 * call returns the first call's dispose). Nothing touches the DOM at import, so
 * the module loads during SSR. The opener is held in memory, never in an
 * attribute, so a Livewire morph cannot strip state the module depends on.
 */

type OpenerWindow = { __talosDialogOpener?: () => void };

const OPEN = "data-talos-dialog-open";
const CLOSE = "data-talos-dialog-close";

/** Dialogs this module opened, mapped to the element that opened them. */
const openers = new WeakMap<HTMLDialogElement, Element | null>();

export function installDialogOpener(): () => void {
  if (typeof document === "undefined") return () => {};
  const w = window as unknown as OpenerWindow;
  if (w.__talosDialogOpener) return w.__talosDialogOpener;

  const nativeInvokers = "commandForElement" in HTMLButtonElement.prototype;

  const onClick = (e: Event) => {
    if (e.defaultPrevented || !(e.target instanceof Element)) return;
    const opener = e.target.closest(`[${OPEN}]`);
    if (opener) {
      const dialog = document.getElementById(opener.getAttribute(OPEN) ?? "");
      if (dialog instanceof HTMLDialogElement) openDialog(dialog, opener);
      return;
    }
    const closer = e.target.closest(`[${CLOSE}]`);
    if (closer) {
      closer.closest("dialog")?.close(closer.getAttribute("value") ?? undefined);
      return;
    }
    if (!nativeInvokers) polyfillInvoker(e.target.closest("button[commandfor]"));
  };

  const onCommand = (e: Event) => {
    const dialog = e.target;
    if (!(dialog instanceof HTMLDialogElement) || (e as CommandLike).command !== "show-modal") return;
    dialog.addEventListener("command", takeOverShowModal, { once: true });
  };

  const onClose = (e: Event) => {
    const dialog = e.target;
    if (!(dialog instanceof HTMLDialogElement) || dialog.open || !openers.has(dialog)) return;
    const opener = openers.get(dialog);
    openers.delete(dialog);
    dialog.dispatchEvent(new CustomEvent("talos:close", { bubbles: true, composed: true, detail: { returnValue: dialog.returnValue } }));
    if (opener instanceof HTMLElement && opener.isConnected && document.activeElement !== opener) opener.focus();
  };

  document.addEventListener("click", onClick);
  document.addEventListener("command", onCommand, true);
  document.addEventListener("close", onClose, true);

  const dispose = () => {
    document.removeEventListener("click", onClick);
    document.removeEventListener("command", onCommand, true);
    document.removeEventListener("close", onClose, true);
    delete w.__talosDialogOpener;
  };
  w.__talosDialogOpener = dispose;
  return dispose;
}

type CommandLike = Event & { command?: string; source?: Element | null };

/**
 * A native `command` does not bubble and its action runs right after dispatch, so
 * the document's capture listener queues this one on the dialog itself: it runs
 * last at the target, after the page's own listeners had their chance to cancel,
 * and opens the dialog through openDialog() so the native and polyfilled paths
 * announce and track the opener the same way.
 */
function takeOverShowModal(e: Event): void {
  const dialog = e.currentTarget as HTMLDialogElement;
  if (e.defaultPrevented || dialog.open) return;
  e.preventDefault();
  openDialog(dialog, (e as CommandLike).source ?? null);
}

function openDialog(dialog: HTMLDialogElement, opener: Element | null): void {
  if (dialog.open) return;
  dialog.showModal();
  announceOpen(dialog, opener);
}

function announceOpen(dialog: HTMLDialogElement, opener: Element | null): void {
  dialog.returnValue = "";
  openers.set(dialog, opener);
  dialog.dispatchEvent(new CustomEvent("talos:open", { bubbles: true, composed: true, detail: { opener } }));
}

/**
 * The dialog commands of Invoker Commands, for a browser without them. A submit
 * button with a form owner submits instead, as it does natively.
 */
function polyfillInvoker(button: Element | null): void {
  if (!(button instanceof HTMLButtonElement) || button.disabled || (button.type === "submit" && button.form)) return;
  const dialog = document.getElementById(button.getAttribute("commandfor") ?? "");
  if (!(dialog instanceof HTMLDialogElement)) return;
  const command = button.getAttribute("command")?.toLowerCase();
  const value = button.getAttribute("value") ?? undefined;
  if (command === "show-modal") openDialog(dialog, button);
  else if (command === "close" && dialog.open) dialog.close(value);
  else if (command === "request-close" && dialog.open) {
    if (typeof dialog.requestClose === "function") dialog.requestClose(value);
    else dialog.close(value);
  }
}
