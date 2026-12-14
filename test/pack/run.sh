#!/usr/bin/env bash
# Packed-consumer check: packs the package as npm would publish it, installs the
# tarball into a throwaway project next to the framework type packages, then
# (1) imports every export in plain Node and (2) type-checks the fixtures in
# test/pack/fixture with the repo's TypeScript, plus the shipped .d.ts files
# themselves. Needs a fresh `bun run build`.
set -euo pipefail

repo="$(cd "$(dirname "$0")/../.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

test -f "$repo/dist/wc/index.js" || { echo "dist/ missing: run bun run build first" >&2; exit 1; }
tarball="$(cd "$repo" && npm pack --silent --pack-destination "$work" | tail -1)"
ts="$(node -p "require('$repo/node_modules/typescript/package.json').version")"
xy="$(node -p "require('$repo/package.json').devDependencies['@xyflow/system']")"

cp -R "$repo/test/pack/fixture/." "$work/"
cd "$work"
bun add --silent --ignore-scripts "./$tarball" "typescript@$ts" "@xyflow/system@$xy" \
  @types/react@19 react@19 preact vue svelte astro >/dev/null

node imports.mjs
node_modules/.bin/tsc -p tsconfig.json
# The framework packages' own .d.ts files do not check clean, so the shipped
# talos declarations are checked by filtering a no-skipLibCheck run to them.
talos_errors="$(node_modules/.bin/tsc -p tsconfig.json --skipLibCheck false 2>&1 | grep '@j_shelfwood/talos-ui/' || true)"
if [ -n "$talos_errors" ]; then echo "$talos_errors" >&2; exit 1; fi
echo "pack: tsc clean on $(ls *.ts *.tsx | tr '\n' ' ')"
