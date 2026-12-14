/** @jsxImportSource preact */
import type {} from "@j_shelfwood/talos-ui/jsx/preact";

export const gauge = <talos-gauge value={3} label="Load" class="x" />;
// @ts-expect-error value is a number, not an object
export const badValue = <talos-gauge value={{}} />;
