/**
 * Nakama's goja JS runtime evaluates main.js directly in the global scope —
 * it does NOT provide a CommonJS `exports` global.  When main.ts has `export`
 * statements (needed so Jest tests can import individual functions), TypeScript
 * emits `Object.defineProperty(exports, "__esModule", ...)` as the very first
 * line, which throws ReferenceError in goja and prevents InitModule from loading.
 *
 * This script prepends a one-liner polyfill that defines `exports` only when it
 * is not already present.  In Node.js (test env) `exports` is always defined, so
 * the condition is false and nothing changes.  In goja it creates an empty object
 * so the TypeScript header — and all subsequent `exports.X = X` assignments —
 * succeed without error.
 */

const fs   = require('fs');
const path = require('path');

const OUTPUT  = path.join(__dirname, '../../nakama-data/modules/main.js');
const HEADER  = 'var exports = (typeof exports !== "undefined") ? exports : {};\n';

let content = fs.readFileSync(OUTPUT, 'utf8');

if (!content.startsWith(HEADER)) {
  fs.writeFileSync(OUTPUT, HEADER + content);
  console.log('patch-nakama-output: prepended exports polyfill to main.js');
} else {
  console.log('patch-nakama-output: polyfill already present, skipped');
}
