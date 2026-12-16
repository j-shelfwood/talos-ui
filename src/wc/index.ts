/**
 * @j_shelfwood/talos-ui — web components entry.
 * Importing this module registers the panel-chrome elements (<talos-panel>,
 * <talos-corner>, <talos-notch>) and the data-binding instruments
 * (<talos-gauge>, …). Idempotent: safe to import more than once.
 */
import { TalosPanel } from "./talos-panel";
import { TalosCorner } from "./talos-corner";
import { TalosNotch } from "./talos-notch";
import { TalosGauge } from "./talos-gauge";
import { TalosTrend } from "./talos-trend";
import { TalosMeter } from "./talos-meter";
import { TalosFlow } from "./talos-flow";
import { TalosOrbital } from "./talos-orbital";
import { TalosSheen } from "./talos-sheen";
import { TalosReadout } from "./talos-readout";
import { TalosSpark } from "./talos-spark";
import { TalosDots } from "./talos-dots";
import { TalosDelta } from "./talos-delta";
import { TalosStat } from "./talos-stat";
import { TalosLed } from "./talos-led";
import { TalosToggle } from "./talos-toggle";
import { TalosStatus } from "./talos-status";
import { TalosMatrix } from "./talos-matrix";
import { TalosGroundtrack } from "./talos-groundtrack";
import { TalosHistogram } from "./talos-histogram";
import { TalosPlane } from "./talos-plane";
import { TalosSpacecraft } from "./talos-spacecraft";
import { TalosRange } from "./talos-range";
import { TalosCompass } from "./talos-compass";
import { TalosPercentile } from "./talos-percentile";
import { TalosTicker } from "./talos-ticker";
import { TalosOdometer } from "./talos-odometer";
import { TalosPopover } from "./talos-popover";
import { TalosCombobox } from "./talos-combobox";
import { TalosMenuButton } from "./talos-menu-button";
import { TalosCalendar } from "./talos-calendar";
import { TalosDatePicker } from "./talos-date-picker";
import { TalosCommand } from "./talos-command";
import { TalosChart } from "./talos-chart";
import { TalosStatChart } from "./talos-stat-chart";
import { TalosMultiples } from "./talos-multiples";
import { TalosAction } from "./talos-action";
import { TalosCursorCaption } from "./talos-cursor-caption";
import { TalosContextMenu } from "./talos-context-menu";
import { TalosHighlight } from "./talos-highlight";
import { TalosPrivate } from "./talos-private";
import { TalosCount } from "./talos-count";
import { TalosHold } from "./talos-hold";
import { TalosDelete } from "./talos-delete";
import { TalosDownload } from "./talos-download";
import { TalosCopy } from "./talos-copy";


export { TalosPanel, TalosCorner, TalosNotch, TalosGauge, TalosTrend, TalosMeter, TalosFlow, TalosOrbital, TalosSheen, TalosReadout, TalosSpark, TalosDots, TalosDelta, TalosStat, TalosLed, TalosToggle, TalosStatus, TalosMatrix, TalosGroundtrack, TalosHistogram, TalosPlane, TalosSpacecraft, TalosRange, TalosCompass, TalosPercentile, TalosTicker, TalosOdometer, TalosPopover, TalosCombobox, TalosMenuButton, TalosCalendar, TalosDatePicker, TalosCommand, TalosChart, TalosStatChart, TalosMultiples, TalosAction, TalosCursorCaption, TalosContextMenu, TalosHighlight, TalosPrivate, TalosCount, TalosHold, TalosDelete, TalosDownload, TalosCopy, TalosRating, TalosRangeSlider, TalosArcPicker, TalosWheelPicker, TalosTimePicker, TalosColorPicker, TalosFileUpload, TalosSignaturePad, TalosExpandingPicker };
import { TalosRating } from "./talos-rating";

import { TalosRangeSlider } from "./talos-range-slider";

import { TalosArcPicker } from "./talos-arc-picker";

import { TalosWheelPicker } from "./talos-wheel-picker";

import { TalosTimePicker } from "./talos-time-picker";

import { TalosColorPicker } from "./talos-color-picker";

import { TalosFileUpload } from "./talos-file-upload";

import { TalosSignaturePad } from "./talos-signature-pad";

import { TalosExpandingPicker } from "./talos-expanding-picker";

export type { Band, BandEventDetail } from "./bands";
export type { DataState } from "./state";
export type { NumberFormat } from "./format";
export type { OrbitalNode, OrbitalEventDetail } from "./talos-orbital";
export type { PercentileStats } from "./talos-percentile";
export type { TickerEvent } from "./talos-ticker";
export type { GroundSat, Gateway } from "./talos-groundtrack";
export type { TrackSat } from "./talos-plane";
export type { Parts, PartState } from "./talos-spacecraft";
export type { ToggleOption } from "./talos-toggle";
export type { ComboboxOption } from "./talos-combobox";
export type { MenuSelectDetail } from "./talos-menu-button";
export type { CommandItem, CommandSelectDetail } from "./talos-command";
export type { ListboxItem } from "./listbox";
export type { CalendarChangeDetail } from "./talos-calendar";
export type { ChartHoverDetail } from "./talos-chart";
export type { ChartSeriesInput, ChartPoint, ChartSeries, MarkShape, ChartPattern, SeriesKind, ReadingValue } from "./chart-frame";
export type { ExpandingPickerDetail } from "./talos-expanding-picker";
export type { SignatureChangeDetail } from "./talos-signature-pad";
export type { FileUploadChangeDetail } from "./talos-file-upload";
export type { ColorChangeDetail, Hsv } from "./talos-color-picker";
export type { TimeChangeDetail } from "./talos-time-picker";
export type { WheelOption } from "./talos-wheel-picker";
export type { ArcPickerChangeDetail } from "./talos-arc-picker";
export type { RangeSliderChangeDetail } from "./talos-range-slider";
export type { RatingChangeDetail } from "./talos-rating";
export type { Placement } from "./place";
export type { HoldState } from "./talos-hold";
export type { DeleteState } from "./talos-delete";
export type { ActionDetail, ActionState } from "./talos-action";
export { PanelShapeBuilder } from "./PanelShapeBuilder";
export type { Segment, Edge, CornerEdge, PanelShapeOptions } from "./PanelShapeBuilder";

import { define } from "./register";

if (typeof customElements !== "undefined") {
  define("talos-corner", TalosCorner);
  define("talos-notch", TalosNotch);
  define("talos-panel", TalosPanel);
  define("talos-gauge", TalosGauge);
  define("talos-trend", TalosTrend);
  define("talos-meter", TalosMeter);
  define("talos-flow", TalosFlow);
  define("talos-orbital", TalosOrbital);
  define("talos-sheen", TalosSheen);
  define("talos-readout", TalosReadout);
  define("talos-spark", TalosSpark);
  define("talos-dots", TalosDots);
  define("talos-delta", TalosDelta);
  define("talos-stat", TalosStat);
  define("talos-led", TalosLed);
  define("talos-toggle", TalosToggle);
  define("talos-status", TalosStatus);
  define("talos-matrix", TalosMatrix);
  define("talos-groundtrack", TalosGroundtrack);
  define("talos-histogram", TalosHistogram);
  define("talos-plane", TalosPlane);
  define("talos-spacecraft", TalosSpacecraft);
  define("talos-range", TalosRange);
  define("talos-compass", TalosCompass);
  define("talos-percentile", TalosPercentile);
  define("talos-ticker", TalosTicker);
  define("talos-odometer", TalosOdometer);
  define("talos-popover", TalosPopover);
  define("talos-combobox", TalosCombobox);
  define("talos-menu-button", TalosMenuButton);
  define("talos-command", TalosCommand);
  define("talos-calendar", TalosCalendar);
  define("talos-date-picker", TalosDatePicker);
  define("talos-chart", TalosChart);
  define("talos-stat-chart", TalosStatChart);
  define("talos-multiples", TalosMultiples);
  define("talos-cursor-caption", TalosCursorCaption);
  define("talos-context-menu", TalosContextMenu);
  define("talos-highlight", TalosHighlight);
  define("talos-private", TalosPrivate);
  define("talos-count", TalosCount);
  define("talos-hold", TalosHold);
  define("talos-delete", TalosDelete);
  define("talos-download", TalosDownload);
  define("talos-copy", TalosCopy);
  define("talos-action", TalosAction);
  define("talos-expanding-picker", TalosExpandingPicker);
  define("talos-signature-pad", TalosSignaturePad);
  define("talos-file-upload", TalosFileUpload);
  define("talos-color-picker", TalosColorPicker);
  define("talos-time-picker", TalosTimePicker);
  define("talos-wheel-picker", TalosWheelPicker);
  define("talos-arc-picker", TalosArcPicker);
  define("talos-range-slider", TalosRangeSlider);
  define("talos-rating", TalosRating);
}
