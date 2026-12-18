/** What the chamfer.ts check groups share: the pass/fail reporter, the device pixel ratio and the kit.html fixture URL. */
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DPR = 2;
export const kit = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), "kit.html")).href;

export const failures: string[] = [];
export const check = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split("\n")[0]}`);
  }
};
