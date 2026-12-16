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
import { TalosNumberField } from "./talos-number-field";
import { TalosMoneyInput } from "./talos-money-input";
import { TalosPasswordField } from "./talos-password-field";
import { TalosOneTimeCode } from "./talos-one-time-code";
import { TalosTagInput } from "./talos-tag-input";
import { TalosEditInPlace } from "./talos-edit-in-place";
import { TalosNumberPad } from "./talos-number-pad";
import { TalosPhoneNumber } from "./talos-phone-number";

export { TalosPanel, TalosCorner, TalosNotch, TalosGauge, TalosTrend, TalosMeter, TalosFlow, TalosOrbital, TalosSheen, TalosReadout, TalosSpark, TalosDots, TalosDelta, TalosStat, TalosLed, TalosToggle, TalosStatus, TalosMatrix, TalosGroundtrack, TalosHistogram, TalosPlane, TalosSpacecraft, TalosRange, TalosCompass, TalosPercentile, TalosTicker, TalosOdometer, TalosPopover, TalosMenuButton, TalosCombobox, TalosCommand, TalosCalendar, TalosDatePicker, TalosNumberField, TalosMoneyInput, TalosPasswordField, TalosOneTimeCode, TalosTagInput, TalosEditInPlace, TalosNumberPad, TalosPhoneNumber };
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
export type { Placement } from "./place";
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
  define("talos-number-field", TalosNumberField);
  define("talos-money-input", TalosMoneyInput);
  define("talos-password-field", TalosPasswordField);
  define("talos-one-time-code", TalosOneTimeCode);
  define("talos-tag-input", TalosTagInput);
  define("talos-edit-in-place", TalosEditInPlace);
  define("talos-number-pad", TalosNumberPad);
  define("talos-phone-number", TalosPhoneNumber);
}
