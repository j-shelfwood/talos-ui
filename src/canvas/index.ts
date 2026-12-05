// @j_shelfwood/talos-ui/canvas: a pannable, zoomable graph of nodes, edges and lanes with a time axis, minimap and
// legend, drawn on the .talos-graph chrome (talos-graph.css). Needs the optional peer @xyflow/system; the CSS chrome
// alone does not. `ticks` and `timeScale` are pure and usable by any time ruler.
export { createCanvas, type CanvasHandle, type CreateCanvasOptions } from "./create";
export { Canvas, type CanvasEdge, type CanvasNode, type CanvasOptions, type CanvasScene, type PaintState, type Viewport } from "./canvas";
export { EDGE_STYLES, edgePath, edgeStyle, edgeSvg, type Box, type EdgeEnd, type EdgeStyle, type EdgeTone } from "./edge";
export { bandsHtml, laneHeadsHtml, type LaneBand, type Orientation } from "./lane";
export { edgeLegend, legendHtml, type LegendGroup } from "./legend";
export { clock, dayLabel, dayStamp, duration, localMidnight, TICK_STEPS, ticks, tzOffset, type Tick, type TickOptions, type TickScale, type TimeFormat } from "./ticks";
export { breakLabel, timeAxisHtml, type AxisTime } from "./time-axis";
export { timeScale, type TimeBreak, type TimeScale, type TimeScaleOptions } from "./time-scale";
