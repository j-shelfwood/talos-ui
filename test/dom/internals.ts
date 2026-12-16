/**
 * happy-dom ships no ElementInternals. `stubInternals()` installs a recording
 * `attachInternals` for the calling test file (beforeAll/afterAll at file
 * scope) and returns a reader for the stub of an element: its submitted form
 * value, the restore state and the validity flags it last set.
 */
import { afterAll, beforeAll } from "bun:test";

export interface FakeInternals {
  formValue: unknown;
  state: unknown;
  flags: ValidityStateFlags;
  message: string;
}

export function stubInternals(): (el: Element) => FakeInternals {
  const map = new WeakMap<Element, FakeInternals>();
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  const saved = proto.attachInternals;
  beforeAll(() => {
    proto.attachInternals = function (this: HTMLElement) {
      const fake = {
        formValue: undefined as unknown,
        state: undefined as unknown,
        flags: {} as ValidityStateFlags,
        message: "",
        form: null,
        setFormValue(v: unknown, s?: unknown) { fake.formValue = v; fake.state = s; },
        setValidity(flags: ValidityStateFlags, message = "") { fake.flags = flags; fake.message = message; },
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

/** The submitted value of a FormData-valued control, as name/value pairs. */
export function entries(v: unknown): [string, string][] {
  return v instanceof FormData ? ([...v.entries()] as [string, string][]) : [];
}
