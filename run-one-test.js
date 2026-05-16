// Runs a single test file with fs.readFileSync patched to load engine.js
// instead of the main HTML. Used as a child process by engine-tests.js so
// each suite gets an isolated global scope (the test files use top-level
// `eval()` to populate globals like document/window).
const fs = require('fs');
const path = require('path');

const ENGINE_SRC = fs.readFileSync(path.join(__dirname, 'engine.js'), 'utf8');
const realReadFileSync = fs.readFileSync;
fs.readFileSync = function (p, enc) {
  const norm = String(p).replace(/\\/g, '/');
  if (norm.endsWith('/uh-reference-formatter.html')) {
    return `<html><script>${ENGINE_SRC}</script></html>`;
  }
  return realReadFileSync.call(fs, p, enc);
};

const testPath = process.argv[2];
require(testPath);
