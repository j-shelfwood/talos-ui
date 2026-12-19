/**
 * The chamfer engine for shadow roots. talos.css draws every cut corner of the
 * light DOM, but its rules do not reach a shadow root, so a component with a
 * cut surface composes its declarations from here and never writes a
 * `clip-path` polygon or a diagonal of its own.
 *
 * The box sets `--_cut` (the cut size), `--_edge` (the hairline colour) and
 * `border: 1px solid var(--_edge)`; a state change rebinds `--_edge`, so the
 * straight edges and the diagonal change together.
 *
 * As in talos.css the diagonal has two paths: where `corner-shape: bevel` is
 * supported the border itself runs round the cut; elsewhere a 1px gradient per
 * cut draws it. Forced colors squares the gradient path, whose cut would
 * otherwise slice the system-colour border.
 */

export type Corner = "tl" | "tr" | "br" | "bl";

/** Clockwise from the top left: the order of `border-radius` and of the polygon. */
const CORNERS: readonly Corner[] = ["tl", "tr", "br", "bl"];

const GEOMETRY: Record<Corner, { toward: string; position: string; square: string; cut: string }> = {
  tl: { toward: "top left", position: "0 0", square: "0 0", cut: "0 var(--_cut), var(--_cut) 0" },
  tr: { toward: "top right", position: "100% 0", square: "100% 0", cut: "calc(100% - var(--_cut)) 0, 100% var(--_cut)" },
  br: { toward: "bottom right", position: "100% 100%", square: "100% 100%", cut: "100% calc(100% - var(--_cut)), calc(100% - var(--_cut)) 100%" },
  bl: { toward: "bottom left", position: "0 100%", square: "0 100%", cut: "var(--_cut) 100%, 0 calc(100% - var(--_cut))" },
};

/**
 * The 1px diagonal of one cut, for a `--_cut` square in that corner. The
 * gradient points at the corner it serves: its band ends at the clip edge, on
 * the side the clip keeps.
 */
const diagonal = (corner: Corner): string =>
  `linear-gradient(to ${GEOMETRY[corner].toward}, transparent calc(50% - 1px), var(--_edge) calc(50% - 1px), var(--_edge) 50%, transparent 50%)`;

/**
 * The cut silhouette without the gradient diagonal, for a box whose children
 * cover its background (a media frame); pair it with `cutOverlayCss`.
 */
export function cutShapeCss(...cuts: Corner[]): string {
  const points = CORNERS.map((c) => (cuts.includes(c) ? GEOMETRY[c].cut : GEOMETRY[c].square));
  const radii = CORNERS.map((c) => (cuts.includes(c) ? "var(--_cut)" : "0"));
  return /* css */ `
    clip-path: polygon(${points.join(", ")});
    @supports (corner-shape: bevel) { border-radius: ${radii.join(" ")}; corner-shape: bevel; }
    @media (forced-colors: active) { clip-path: none; }`;
}

/**
 * A box with the given corners cut and the hairline carried round each cut.
 * The box sets its fill with `background-color`. A box with background layers
 * of its own lists them after `var(--_cut-lines)`, which holds one layer per
 * cut on every path.
 */
export function cutCss(...cuts: Corner[]): string {
  const none = cuts.map(() => "none").join(", ");
  return /* css */ `
    --_cut-lines: ${cuts.map(diagonal).join(", ")};
    background-image: var(--_cut-lines);
    background-size: ${cuts.map(() => "var(--_cut) var(--_cut)").join(", ")};
    background-position: ${cuts.map((c) => GEOMETRY[c].position).join(", ")};
    background-origin: border-box;
    background-repeat: no-repeat;
    ${cutShapeCss(...cuts)}
    @supports (corner-shape: bevel) { --_cut-lines: ${none}; }
    @media (forced-colors: active) { --_cut-lines: ${none}; }`;
}

/**
 * The bottom-right diagonal as the `::after` of a positioned box with a 1px
 * border, above children that fill the box. Absent where the border itself
 * runs round the cut.
 */
export const cutOverlayCss = /* css */ `
    content: "";
    position: absolute;
    right: -1px;
    bottom: -1px;
    width: var(--_cut);
    height: var(--_cut);
    background: ${diagonal("br")};
    pointer-events: none;
    @supports (corner-shape: bevel) { display: none; }
    @media (forced-colors: active) { display: none; }`;
