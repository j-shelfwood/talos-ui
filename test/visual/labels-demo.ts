/**
 * Bundled into the page by labels.ts: registers the instruments whose labels it measures. Defined by hand because
 * package.json `sideEffects` lets the bundler drop a bare `import "…/index"`.
 */
import { TalosPercentile, TalosWaterfall } from "../../src/wc/index";
import { define } from "../../src/wc/register";

define("talos-waterfall", TalosWaterfall);
define("talos-percentile", TalosPercentile);
