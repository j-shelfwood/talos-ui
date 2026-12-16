import { afterEach, describe, expect, test } from "bun:test";
import { define } from "./register";
import { TalosJourney, type JourneyStage } from "./talos-journey";

define("talos-journey", TalosJourney);

const STAGES: JourneyStage[] = [
  { label: "Picked up", at: "2026-12-14T09:12:00Z", place: "Rotterdam" },
  { label: "Sorted", at: "2026-12-14T21:40:00Z", place: "Utrecht hub" },
  { label: "Out for delivery", at: "2026-12-16T07:05:00Z", severity: "warning", note: "Delayed 2 h" },
  { label: "Delivered", at: "2026-12-16T15:00:00Z" },
];

/** The stage time as this engine's ICU writes it (the joiner between date and time differs by ICU build). */
const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(Date.parse(iso));

describe("<talos-journey>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (attrs = `current="2" progress="0.6"`, stages: JourneyStage[] = STAGES) => {
    document.body.innerHTML = `<talos-journey label="Parcel 7731" locale="en-GB" time-zone="UTC" ${attrs}></talos-journey>`;
    const el = document.querySelector("talos-journey") as TalosJourney;
    el.stages = stages;
    const root = el.shadowRoot!;
    const items = () => [...root.querySelectorAll<HTMLElement>('[part="stage"]')];
    return { el, root, items };
  };

  test("stages before current are done, current is marked, later ones are planned; each names its time and place", () => {
    const { items } = mount();
    expect(items().map((li) => [li.hasAttribute("data-done"), li.getAttribute("aria-current"), li.hasAttribute("data-pending")])).toEqual([
      [true, null, false], [true, null, false], [false, "step", false], [false, null, true],
    ]);
    const li = items()[0];
    expect(li.querySelector('[part="time"]')!.textContent).toBe(when("2026-12-14T09:12:00Z"));
    expect(li.querySelector("time")!.dateTime).toBe("2026-12-14T09:12:00.000Z");
    expect(li.getAttribute("aria-label")).toBe(`Picked up, done, ${when("2026-12-14T09:12:00Z")}, Rotterdam`);
    expect(items()[3].getAttribute("aria-label")).toBe(`Delivered, planned, ${when("2026-12-16T15:00:00Z")}`);
  });

  test("the marker sits `progress` along the current leg; done legs are full", () => {
    const { items } = mount();
    expect(items()[2].querySelector<HTMLElement>('[part="leg"]')!.style.getPropertyValue("--_fill")).toBe("60.00%");
    expect(items()[2].querySelector('[part="marker"]')).not.toBeNull();
    expect(items()[0].querySelector('[part="marker"]')).toBeNull();
    expect(items()[3].querySelector('[part="leg"]')).toBeNull();
  });

  test("the current stage's severity is the element's band, with the ▲ cue in its label and talos:band on change", () => {
    const { el, items } = mount();
    expect(el.getAttribute("data-band")).toBe("warning");
    expect(items()[2].querySelector('[part="label"]')!.textContent).toBe("▲ Out for delivery");
    expect(el.getAttribute("aria-label")).toBe(
      `Parcel 7731: stage 3 of 4, Out for delivery, warning, 60% of the way to Delivered, Delivered ${when("2026-12-16T15:00:00Z")}`,
    );
    const bands: string[] = [];
    el.addEventListener("talos:band", (e) => bands.push((e as CustomEvent).detail.to));
    el.setAttribute("current", "3");
    expect(el.hasAttribute("data-band")).toBe(false);
    expect(bands).toEqual(["nominal"]);
  });

  test("without current, the stage reached is the last one whose time has passed", () => {
    const past = Date.now() - 3_600_000;
    const { el } = mount(``, [{ label: "a", at: past - 1000 }, { label: "b", at: past }, { label: "c", at: Date.now() + 3_600_000 }]);
    expect(el.current).toBe(1);
  });

  test("a missing time reads —; no stages is no data", () => {
    const { items } = mount(`current="0"`, [{ label: "Booked" }, { label: "Shipped", at: "not a date" }]);
    expect(items()[1].querySelector('[part="time"]')!.textContent).toBe("—");
    expect(items()[1].getAttribute("aria-label")).toBe("Shipped, planned, time unknown");
    const empty = mount(``, []).el;
    expect(empty.getAttribute("data-state")).toBe("unknown");
    expect(empty.shadowRoot!.querySelector("ol")!.textContent).toBe("—");
  });
});
