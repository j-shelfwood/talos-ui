/**
 * <talos-context-menu> — actions for what was pressed: a right-click (or long
 * press, where the platform maps it to contextmenu) on the target opens a
 * `.talos-menu` at the pointer; Shift+F10 or the ContextMenu key on the focused
 * target opens it at the target's corner. The menu is <talos-menu-button>'s:
 * the same items, roles, keys, type-ahead, checkbox and radio items, events and
 * light dismiss.
 *
 *   <talos-context-menu>
 *     <article class="glass-panel" tabindex="0" aria-label="Run 42">…</article>
 *     <div class="talos-menu">
 *       <button class="talos-menu__item" data-value="rerun">Rerun</button>
 *       <button class="talos-menu__item" data-value="copy-id">Copy ID</button>
 *     </div>
 *   </talos-context-menu>
 *
 * Target: the child with slot="target", else the first child that is not the
 * menu. Make it focusable (tabindex="0") so the keyboard can reach the menu;
 * the element gives it aria-haspopup="menu" and labels the menu with it.
 * Closing by Esc or an activation returns focus to what had it before. A
 * modified right-click (Shift held) keeps the browser's own menu.
 *
 * Attributes:
 *   open     present while shown (reflects); setting it opens at the target's corner (flag)
 *   static   no open/close transition                                                   (flag)
 *
 * Method: el.openAt(x?, y?) opens at a viewport point (default: the target's corner).
 * Events: talos:select {value, item, checked?}, talos:open, talos:close {trigger}
 * (trigger is the target). All composed, bubbling.
 */
import { TalosMenuButton } from "./talos-menu-button";
import { placeAtPoint } from "./anchor";

const GAP = 2;
const MARGIN = 8;

export class TalosContextMenu extends TalosMenuButton {
  static get observedAttributes() {
    return ["open"];
  }

  private point: { x: number; y: number } | null = null;
  private returnTo: HTMLElement | null = null;

  protected resolveTrigger(): HTMLElement | null {
    const kids = [...this.children] as HTMLElement[];
    const isMenu = (k: HTMLElement) => k.classList.contains("talos-menu") || k.getAttribute("role") === "menu";
    return kids.find((k) => k.getAttribute("slot") === "target") ?? kids.find((k) => !isMenu(k)) ?? null;
  }

  protected bindTrigger(t: HTMLElement, m: HTMLElement): void {
    if (!t.id) t.id = `${this.id}-target`;
    t.setAttribute("aria-haspopup", "menu");
    m.setAttribute("aria-labelledby", t.id);
    t.addEventListener("contextmenu", this.onContextMenu);
    t.addEventListener("keydown", this.onTargetKeydown);
  }

  protected unbindTrigger(t: HTMLElement): void {
    t.removeEventListener("contextmenu", this.onContextMenu);
    t.removeEventListener("keydown", this.onTargetKeydown);
  }

  /** The target is not a button, so it carries no aria-expanded; the menu's own visibility tells AT. */
  protected markExpanded(): void {}

  protected restoreFocus(): void {
    const to = this.returnTo?.isConnected ? this.returnTo : this.triggerEl;
    this.returnTo = null;
    to?.focus();
  }

  /** Only the menu owns a press: a press back on the target closes the menu. */
  protected ownsPress(path: readonly (EventTarget | undefined)[]): boolean {
    return Boolean(this.menuEl && path.includes(this.menuEl));
  }

  /** Open at a viewport point, or at the target's start corner without one. */
  openAt(x?: number, y?: number): void {
    const t = this.triggerEl;
    if (!t || !this.menuEl) return;
    if (x === undefined || y === undefined) {
      const r = t.getBoundingClientRect();
      x = r.left;
      y = r.bottom;
    }
    const active = this.shown ? this.returnTo : document.activeElement;
    this.returnTo = active instanceof HTMLElement && active !== document.body ? active : t;
    if (this.shown) this.hide(false);
    this.point = { x, y };
    this.openAndFocus("first");
  }

  protected position(): void {
    const m = this.menuEl;
    if (!m) return;
    if (!this.point) {
      const r = this.triggerEl?.getBoundingClientRect();
      this.point = r ? { x: r.left, y: r.bottom } : { x: 0, y: 0 };
    }
    m.setAttribute("data-side", placeAtPoint(m, this.point.x, this.point.y, { gap: GAP, margin: MARGIN }));
  }

  protected hide(refocus: boolean): void {
    super.hide(refocus);
    this.point = null;
  }

  private onContextMenu = (e: MouseEvent): void => {
    if (e.shiftKey) return;
    e.preventDefault();
    this.openAt(e.clientX, e.clientY);
  };

  private onTargetKeydown = (e: KeyboardEvent): void => {
    if (e.target !== this.triggerEl && !(e.target instanceof Element && this.triggerEl?.contains(e.target))) return;
    if (!((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu")) return;
    e.preventDefault();
    const focused = e.target instanceof HTMLElement ? e.target : this.triggerEl!;
    const r = focused.getBoundingClientRect();
    this.openAt(r.left, r.bottom);
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "talos-context-menu": TalosContextMenu;
  }
}
