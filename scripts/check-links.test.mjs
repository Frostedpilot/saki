// check-links.test.mjs — the link checker that gates CI had no test of its own.
//
// It is the tool that decides whether `npm run links` is green, so a bug here
// (a regex that stops matching, a skip that swallows a real link) would let
// dead links through silently. These tests drive `checkLinks(root)` against
// throwaway fixture trees, then run it against this repository for real.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { checkLinks } from './check-links.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT_PATH = fileURLToPath(new URL('./check-links.mjs', import.meta.url));

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'saki-links-'));
  for (const [rel, body] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, body);
  }
  return dir;
}

function runCli(dir) {
  return spawnSync(process.execPath, [SCRIPT_PATH, dir], { encoding: 'utf8' });
}

test('a dead relative link is reported, a live one is not', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n[ok](./docs/a.md)\n[dead](./docs/missing.md)\n',
    'docs/a.md': '# A\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { dead, deadAnchors, checked, anchorsChecked } = checkLinks(dir);
  assert.equal(checked, 2);
  assert.equal(anchorsChecked, 0);
  assert.equal(dead.length, 1);
  assert.equal(dead[0].target, './docs/missing.md');
  assert.deepEqual(deadAnchors, []);
});

test('absolute URLs, mailto and external reference definitions are ignored', (t) => {
  const dir = fixture({
    'README.md':
      '# Root\n\n' +
      '[web](https://example.com/x)\n' +
      '[web-auto](<https://example.com/y>)\n' +
      '[mail](mailto:a@b.c)\n' +
      '[ref]: https://example.com/ref\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { dead, deadAnchors, checked, anchorsChecked } = checkLinks(dir);
  assert.equal(checked, 0, 'nothing here points at a local file');
  assert.equal(anchorsChecked, 0, 'nothing here points at a local anchor');
  assert.deepEqual(dead, []);
  assert.deepEqual(deadAnchors, []);
});

test('parent-relative links resolve from the linking file, not the root', (t) => {
  const dir = fixture({
    'README.md': '# Root\n',
    'docs/a.md': '# A\n\n[up](../README.md)\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  assert.deepEqual(checkLinks(dir).dead, []);
});

test('a valid heading anchor on a local file resolves', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n[x](./docs/a.md#heading)\n',
    'docs/a.md': '# A\n\n## Heading\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { dead, deadAnchors, checked, anchorsChecked } = checkLinks(dir);
  assert.equal(checked, 1);
  assert.equal(anchorsChecked, 1);
  assert.deepEqual(dead, []);
  assert.deepEqual(deadAnchors, []);
});

test('heading anchors follow GitHub-style slugs and duplicate-heading suffixes', (t) => {
  const dir = fixture({
    'README.md':
      '# Root\n\n' +
      '[plain](./docs/a.md#hello-world)\n' +
      '[punct](./docs/a.md#using-code--symbols)\n' +
      '[suffix-1](./docs/a.md#hello-world-1)\n' +
      '[suffix-2](./docs/a.md#hello-world-2)\n',
    'docs/a.md':
      '# A\n\n' +
      '## Hello, World!\n\n' +
      '## Hello, World!\n\n' +
      '## Hello, World!\n\n' +
      '## Using `code` & Symbols!\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { dead, deadAnchors, anchorsChecked } = checkLinks(dir);
  assert.equal(anchorsChecked, 4);
  assert.deepEqual(dead, []);
  assert.deepEqual(deadAnchors, []);
});

test('explicit id anchors resolve, including non-<a> opening tags', (t) => {
  const dir = fixture({
    'README.md':
      '# Root\n\n' +
      '[a](./docs/a.md#ki-01)\n' +
      '[heading](./docs/a.md#custom-id)\n' +
      '[span](./docs/a.md#tile-sprite)\n',
    'docs/a.md':
      '# A\n\n' +
      '<a id="ki-01"></a>\n\n' +
      '<h3 id="custom-id">Custom</h3>\n\n' +
      "<span id='tile-sprite'>sprite</span>\n",
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { dead, deadAnchors, anchorsChecked } = checkLinks(dir);
  assert.equal(anchorsChecked, 3);
  assert.deepEqual(dead, []);
  assert.deepEqual(deadAnchors, []);
});

test('a broken fragment on an existing file is reported without marking the file dead', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n[x](./docs/a.md#missing)\n',
    'docs/a.md': '# A\n\n## Present\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { checked, anchorsChecked, dead, deadAnchors } = checkLinks(dir);
  assert.equal(checked, 1);
  assert.equal(anchorsChecked, 1);
  assert.deepEqual(dead, []);
  assert.equal(deadAnchors.length, 1);
  assert.deepEqual(deadAnchors[0], {
    file: 'README.md',
    target: './docs/a.md#missing',
    anchor: 'missing',
  });
});

test('a broken intra-file fragment is reported', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n## Present\n\n[ok](#present)\n[bad](#missing)\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { checked, anchorsChecked, dead, deadAnchors } = checkLinks(dir);
  assert.equal(checked, 0);
  assert.equal(anchorsChecked, 2);
  assert.deepEqual(dead, []);
  assert.equal(deadAnchors.length, 1);
  assert.deepEqual(deadAnchors[0], {
    file: 'README.md',
    target: '#missing',
    anchor: 'missing',
  });
});

test('URL-encoded fragments are decoded before lookup', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n## Café\n\n[self](#caf%C3%A9)\n[other](./docs/a.md#caf%C3%A9)\n',
    'docs/a.md': '# A\n\n## Café\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { deadAnchors, anchorsChecked } = checkLinks(dir);
  assert.equal(anchorsChecked, 2);
  assert.deepEqual(deadAnchors, []);
});

test('inline code and fenced code examples are not treated as anchors', (t) => {
  const dir = fixture({
    'README.md':
      '# Root\n\n' +
      'Use `<a id="fake-inline"></a>` when documenting anchors.\n\n' +
      '```html\n' +
      '<a id="fake-fence"></a>\n' +
      '```\n\n' +
      '[inline](#fake-inline)\n' +
      '[fence](#fake-fence)\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { deadAnchors, duplicateAnchors, anchorsChecked } = checkLinks(dir);
  assert.equal(anchorsChecked, 2);
  assert.deepEqual(
    deadAnchors.map((d) => d.anchor),
    ['fake-inline', 'fake-fence']
  );
  assert.deepEqual(duplicateAnchors, []);
});

test('duplicate explicit anchors in one file are reported with line numbers, not across files', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n[x](./a.md#ki-25)\n',
    'a.md':
      '# A\n\n' +
      '<a id="ki-25"></a>\n\n' +
      'Text.\n\n' +
      '<a id="ki-25"></a>\n\n' +
      '<span id="ki-25"></span>\n\n' +
      '<a id="unique"></a>\n',
    'b.md': '# B\n\n<a id="ki-25"></a>\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { deadAnchors, duplicateAnchors } = checkLinks(dir);
  assert.deepEqual(deadAnchors, []);
  assert.equal(duplicateAnchors.length, 1);
  assert.deepEqual(duplicateAnchors[0], {
    file: 'a.md',
    anchor: 'ki-25',
    count: 3,
    lines: [3, 7, 9],
  });
});

test('duplicate top-level titles are reported', (t) => {
  const dir = fixture({
    'a.md': '# Same\n',
    'sub/b.md': '# Same\n',
    'sub/c.md': '# Different\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { dupes } = checkLinks(dir);
  assert.equal(dupes.length, 1);
  assert.equal(dupes[0].title, 'Same');
  assert.equal(dupes[0].a, 'a.md');
  assert.equal(dupes[0].b, 'sub/b.md');
});

test('checkLinks returns the documented result shape', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n## Section\n\n[ok](#section)\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const result = checkLinks(dir);
  assert.deepEqual(Object.keys(result).sort(), [
    'anchorsChecked',
    'checked',
    'dead',
    'deadAnchors',
    'dupes',
    'duplicateAnchors',
    'files',
    'titles',
  ]);
  assert.equal(result.checked, 0);
  assert.equal(result.anchorsChecked, 1);
  assert.ok(Array.isArray(result.dead));
  assert.ok(Array.isArray(result.deadAnchors));
  assert.ok(Array.isArray(result.duplicateAnchors));
  assert.ok(Array.isArray(result.dupes));
  assert.ok(result.titles instanceof Map);
  assert.equal(result.titles.size, 1);
});

test('the CLI exits nonzero and names dead anchors and duplicate explicit anchors', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n[broken](#nope)\n\n<a id="dup"></a>\n\n<a id="dup"></a>\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const run = runCli(dir);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /dead markdown anchor/);
  assert.match(run.stderr, /README\.md -> #nope \(missing #nope\)/);
  assert.match(run.stderr, /duplicate explicit markdown anchor/);
  assert.match(run.stderr, /README\.md -> #dup \(2 definitions at lines 5, 7\)/);
});

test('the CLI exits zero and reports checked links and anchors on success', (t) => {
  const dir = fixture({
    'README.md': '# Root\n\n## Section\n\n[ok](#section)\n',
  });
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const run = runCli(dir);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /OK: 0 relative markdown links across 1 files resolve\./);
  assert.match(run.stdout, /1 local anchor link\(s\) resolve; no dead anchors/);
});

test('this repository has no dead links, dead anchors, duplicate anchors or duplicate titles', () => {
  const { dead, deadAnchors, duplicateAnchors, dupes, checked, anchorsChecked, titles } = checkLinks(REPO_ROOT);
  assert.deepEqual(dead, [], 'dead relative links in the repo docs');
  assert.deepEqual(deadAnchors, [], 'dead #fragments in the repo docs');
  assert.deepEqual(duplicateAnchors, [], 'duplicate explicit anchors within a repo doc');
  assert.deepEqual(dupes, [], 'duplicate top-level titles in the repo docs');
  // Canaries: if the glob or anchor extraction silently stopped matching, these collapse.
  assert.ok(checked > 50, `expected the real docs to be scanned (saw ${checked})`);
  assert.ok(anchorsChecked > 20, `expected real anchors to be checked (saw ${anchorsChecked})`);
  assert.ok(titles.size > 20, `expected real titles to be collected (saw ${titles.size})`);
});
