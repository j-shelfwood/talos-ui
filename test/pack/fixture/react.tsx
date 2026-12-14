import type {} from "@j_shelfwood/talos-ui/jsx/react";

export const gauge = <talos-gauge value={3} warn="60" label="Load" className="x" />;
export const orbital = <talos-orbital nodes={[]} onClick={() => {}} />;
// @ts-expect-error unknown attribute on a typed tag
export const bad = <talos-gauge nope={1} />;
// @ts-expect-error value is a number, not an object
export const badValue = <talos-gauge value={{}} />;
