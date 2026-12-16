import { build } from "esbuild";
import { join } from "node:path";

/**
 * The no-bundler distribution: one self-registering ESM file with every web
 * component, the dialog opener installed, the toast queue and the sound kit exported (no shared chunk imports) and one
 * stylesheet with all.css's
 * @imports inlined, its font url()s rewritten to a sibling fonts/ directory.
 * Laravel/Blade and plain-HTML consumers load these two files from a CDN or a
 * copied public/vendor directory.
 */
export async function buildBundle(outDir: string): Promise<void> {
  const root = join(import.meta.dir, "../..");
  await Promise.all([
    build({
      stdin: {
        contents: 'export * from "./src/wc/index.ts";\nexport { toast, dismissAllToasts, toastRegion } from "./src/toast.ts";\nexport { sound, bindSounds } from "./src/sound/index.ts";\nexport { installDialogOpener } from "./src/dialog.ts";\nimport { installDialogOpener } from "./src/dialog.ts";\ninstallDialogOpener();\n',
        resolveDir: root,
        sourcefile: "talos-ui.ts",
        loader: "ts",
      },
      outfile: join(outDir, "talos-ui.js"),
      bundle: true,
      splitting: false,
      format: "esm",
      target: "es2022",
      minify: true,
      logLevel: "warning",
    }),
    build({
      entryPoints: { "talos-ui": join(root, "src/all.css") },
      outdir: outDir,
      bundle: true,
      minify: true,
      loader: { ".woff2": "file" },
      assetNames: "fonts/[name]",
      logLevel: "warning",
    }),
  ]);
}

if (import.meta.main) await buildBundle(join(import.meta.dir, "../../dist"));
