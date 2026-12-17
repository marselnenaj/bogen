#!/usr/bin/env node
// Splits packages/server/test into fast non-browser tests (required in CI without Chromium)
// and headless-Chromium browser tests (run in a dedicated CI job with Chrome).
// Any newly added server test file runs automatically in the fast `unit` bucket unless listed here.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const testDir = join(root, 'packages/server/test');

export const BROWSER_TESTS = new Set([
  "a11y.test.ts",
  "agent-collab.test.ts",
  "agent-features.test.ts",
  "agent-loop.test.ts",
  "agent-reports.test.ts",
  "agents.test.ts",
  "brand-from-url.test.ts",
  "brand-voice.test.ts",
  "brand.test.ts",
  "browser-extension.test.ts",
  "capture.test.ts",
  "code-components.test.ts",
  "compliance.test.ts",
  "components.test.ts",
  "critique-wait.test.ts",
  "custom-checks.test.ts",
  "design-branch-compare.test.ts",
  "design-critique.test.ts",
  "design-quality.test.ts",
  "diagram.test.ts",
  "drift.test.ts",
  "figma-edge.test.ts",
  "formats-tools.test.ts",
  "images.test.ts",
  "large-file-rendering.test.ts",
  "layer-rules.test.ts",
  "layout-map.test.ts",
  "lint.test.ts",
  "mcp-ergonomics.test.ts",
  "omarchy-collection.test.ts",
  "omarchy-themes.test.ts",
  "pdf-import.test.ts",
  "prototype-tools.test.ts",
  "publish-check.test.ts",
  "publish.test.ts",
  "pull-requests.test.ts",
  "replay.test.ts",
  "repo-round-trip.test.ts",
  "restyle.test.ts",
  "revision-entry.test.ts",
  "rule-contrast.test.ts",
  "server.test.ts",
  "svg-verify.test.ts",
  "tailwind-export.test.ts",
  "templates-more.test.ts",
  "tomacco.test.ts",
  "transfer-capture.test.ts",
  "transfer-export.test.ts",
  "transfer-figma.test.ts",
  "transfer-history.test.ts",
  "visual-compare.test.ts"
]);

const mode = process.argv[2];
if (mode !== 'unit' && mode !== 'browser') {
  console.error('Usage: node scripts/ci-server-tests.mjs <unit|browser> [extra vitest args...]');
  process.exit(2);
}

const allFiles = readdirSync(testDir).filter((f) => f.endsWith('.test.ts')).sort();
const allSet = new Set(allFiles);
for (const name of BROWSER_TESTS) {
  if (!allSet.has(name)) {
    console.error(`Stale entry in BROWSER_TESTS: ${name}`);
    process.exit(1);
  }
}

const selected = (mode === 'browser'
  ? allFiles.filter((f) => BROWSER_TESTS.has(f))
  : allFiles.filter((f) => !BROWSER_TESTS.has(f))
).map((f) => join('packages/server/test', f));

console.log(`Running ${selected.length} server ${mode} test file(s)...`);
const extra = process.argv.slice(3);
const vitestBin = join(root, 'node_modules/.bin/vitest');
const result = spawnSync(vitestBin, ['run', ...extra, ...selected], { cwd: root, stdio: 'inherit' });
process.exit(result.status ?? 1);
