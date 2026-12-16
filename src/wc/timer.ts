/**
 * A one-shot countdown that can be held: the undo window of <talos-delete> and
 * the auto-dismiss of a toast both stop while the pointer or focus is on them
 * (WCAG 2.2.1), then run on for the time that was left.
 */
export class PausableTimer {
  private handle: ReturnType<typeof setTimeout> | null = null;
  private left = 0;
  private startedAt = 0;
  private paused = false;
  private armed = false;

  constructor(private readonly done: () => void) {}

  /** Start (or restart) the countdown for `ms`; a pause in force holds it until resume(). */
  start(ms: number): void {
    this.clear();
    this.left = Math.max(0, ms);
    this.armed = true;
    if (!this.paused) this.run();
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    if (this.handle === null) return;
    this.left = this.remaining;
    this.clear();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.armed) this.run();
  }

  /** Stop without firing. */
  cancel(): void {
    this.clear();
    this.left = 0;
    this.armed = false;
  }

  /** Milliseconds left, as of now. */
  get remaining(): number {
    if (this.handle === null) return this.left;
    return Math.max(0, this.left - (Date.now() - this.startedAt));
  }

  /** Counting down or held, and not yet fired or cancelled. */
  get running(): boolean {
    return this.armed;
  }

  get held(): boolean {
    return this.paused;
  }

  private run(): void {
    this.startedAt = Date.now();
    this.handle = setTimeout(() => {
      this.handle = null;
      this.left = 0;
      this.armed = false;
      this.done();
    }, this.left);
  }

  private clear(): void {
    if (this.handle !== null) clearTimeout(this.handle);
    this.handle = null;
  }
}
