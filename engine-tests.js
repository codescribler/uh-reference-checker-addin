// Run all six existing test suites against the extracted engine.js by
// re-pointing them at the new module. We patch global.require so the test
// files can keep their existing pattern (loading the engine via the same
// browser-shim eval as before), but with engine.js as the source of truth.
const fs = require('fs');
const path = require('path');

const ENGINE_SRC = fs.readFileSync(path.join(__dirname, 'engine.js'), 'utf8');
const TESTS_DIR = path.resolve(__dirname, '..', '..', 'Downloads', 'UH Refference List Checker');

// Replace the test files' "extract <script> from main HTML" step with our
// engine.js content. Each test file does:
//   const html = fs.readFileSync(path.join(__dirname, 'uh-reference-formatter.html'), 'utf8');
//   const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
//   ...
//   eval(scriptMatch[1]);
// We monkey-patch fs.readFileSync to return a synthetic HTML that wraps
// engine.js in a fake <script> block, so the existing test scaffolding works
// unchanged. (Each test then evals our engine, which is exactly what we want.)

const realReadFileSync = fs.readFileSync;
fs.readFileSync = function (p, enc) {
  const norm = String(p).replace(/\\/g, '/');
  if (norm.endsWith('/uh-reference-formatter.html')) {
    return `<html><script>${ENGINE_SRC}</script></html>`;
  }
  return realReadFileSync.call(fs, p, enc);
};

const testFiles = [
  'test-runner.js',
  'integration-test.js',
  'autofix-test.js',
  'e2e-test.js',
  'guidelines-coverage-test.js',
  'rich-input-test.js',
];

let allOK = true;
for (const t of testFiles) {
  const fp = path.join(TESTS_DIR, t);
  if (!realReadFileSync.existsSync && !fs.existsSync(fp)) continue;
  console.log('\n══════ ' + t + ' ══════');
  // Run each test file as a child to keep their global state isolated
  const { execSync } = require('child_process');
  try {
    execSync(`node "${path.join(__dirname, 'run-one-test.js')}" "${fp}"`, { stdio: 'inherit' });
  } catch (e) {
    allOK = false;
  }
}

console.log('\n' + (allOK ? '✓ All test suites passed against engine.js' : '✗ Some suites failed'));
process.exit(allOK ? 0 : 1);
