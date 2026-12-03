import { expect, test } from "bun:test";
import { timeScale } from "./time-scale";

const H = 3_600_000, o = { origin: 10, pxPerMs: 40 / H, before: H / 2, after: 2 * H, minGap: 3 * H, breakPx: 24 };

test("quiet stretches collapse to breaks; busy spans stay linear; pos and time are inverses", () => {
  const s = timeScale([10 * H, 11 * H, 40 * H], 0, 48 * H, o);
  expect(s.breaks.map((b) => [b.from / H, b.to / H, b.size])).toEqual([[0, 9.5, 24], [13, 39.5, 24], [42, 48, 24]]);
  expect(s.pos(11 * H) - s.pos(10 * H)).toBeCloseTo(40); // an hour inside a held span: 40 px
  expect(s.pos(10 * H)).toBeCloseTo(10 + 24 + 0.5 * 40);
  expect(s.end).toBeCloseTo(10 + 24 + 3.5 * 40 + 24 + 2.5 * 40 + 24);
  for (const t of [0, 5 * H, 10 * H, 12.5 * H, 20 * H, 40 * H, 47 * H]) expect(s.time(s.pos(t))).toBeCloseTo(t, -1);
  const ps = [0, 3, 9.6, 12, 30, 41, 47].map((h) => s.pos(h * H));
  expect(ps).toEqual([...ps].sort((a, b) => a - b)); // monotonic
});

test("held spans closer than minGap merge; no items is one linear span", () => {
  expect(timeScale([10 * H, 13 * H], 0, 20 * H, o).breaks.map((b) => [b.from / H, b.to / H])).toEqual([[0, 9.5], [15, 20]]);
  const s = timeScale([], 0, 2 * H, o);
  expect(s.breaks).toEqual([]);
  expect(s.pos(H)).toBeCloseTo(50);
});
