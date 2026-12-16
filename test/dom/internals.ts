/**
 * happy-dom ships no ElementInternals. `fakeInternals()` installs a recording
 * `attachInternals` for the duration of a test file (beforeAll / afterAll) and
 * returns a lookup from element to the values it reported, so a test can read
 * what a browser's form would submit and validate.
 */
import { afterAll, beforeAll } from "bun:test";

export interface FakeInternals {
  formValue: unknown;
  state: unknown;
  validity: { flags: ValidityStateFlags; message?: string } | null;
  setFormValue(v: unknown, state?: unknown): void;
  setValidity(flags: ValidityStateFlags, message?: string): void;
}

/** The submitted value of a FormData-valued control, as name/value pairs. */
export function entries(v: unknown): [string, string][] {
  return v instanceof FormData ? ([...v.entries()] as [string, string][]) : [];
}

export function fakeInternals(): (el: Element) => FakeInternals {
  const map = new WeakMap<Element, FakeInternals>();
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const saved = proto.attachInternals;
  beforeAll(() => {
    proto.attachInternals = function (this: HTMLElement) {
      const fake: FakeInternals = {
        formValue: undefined,
        state: undefined,
        validity: null,
        setFormValue(v, state) { this.formValue = v; this.state = state; },
        setValidity(flags, message) { this.validity = { flags, message }; },
      };
      map.set(this, fake);
      return fake;
    };
  });
  afterAll(() => {
    if (saved === undefined) delete proto.attachInternals;
    else proto.attachInternals = saved;
  });
  return (el) => map.get(el)!;
}
