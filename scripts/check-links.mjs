#!/usr/bin/env node
// check-links.mjs — verify every relative markdown link and local #fragment resolves.
//
// Catches the class of rot where a doc references a file that was renamed or removed,
// or links to a heading/anchor that no longer exists. Absolute URLs and paths under
// reference/ (gitignored, only present if you cloned the upstream engine yourself) are
// skipped. Fenced code blocks and inline code are ignored when collecting anchors so
// documentation examples such as `<a id="...">` do not masquerade as real anchors.
//
// Usage: node scripts/check-links.mjs [root]
// Exits non-zero and prints each dead link, dead anchor, duplicate explicit anchor, or
// duplicate title. `checkLinks(root)` is exported so the scan itself can be tested
// against fixtures (scripts/check-links.test.mjs).

import { readFileSync, existsSync, statSync, globSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'reference']);

// Match the target of an inline markdown link: [text](target) with optional
// 'title' or "title", plus <target> autolinks. [ref] definitions are resolved
// separately below.
const LINK_RE = /\]\(\s*(<[^>\s]+>|[^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
const AUTOLINK_RE = /<((?:\.?\.?\/[^>\s]*|#[^>\s]*))>/g;
const REF_DEF_RE = /^\s*\[[^\]]+\]:\s*(\S+)/gm;

// Opening fenced code blocks (``` or ~~~, optionally indented up to three spaces).
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
// ATX headings only: optional closing hashes are stripped from the text.
const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
// One inline code span on a single line; the backtick run must be matched in pairs.
const INLINE_CODE_RE = /(`+)[\s\S]*?\1/g;
const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;
// An opening HTML tag (not a closing tag or an autolink such as <https://...>).
const OPEN_TAG_RE = /<([A-Za-z][A-Za-z0-9:-]*)(?=[\s/>])([^<>]*)>/g;
// id="..." / id='...' / id=unquoted, but not data-id or another attribute's suffix.
const ID_ATTR_RE = /(?:^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;

function blank(value) {
  return value.replace(/[^\n]/g, ' ');
}

// Drop fenced code blocks while preserving the line count for accurate line reporting.
function stripFencedBlocks(text) {
  let fenceChar = '';
  let fenceLen = 0;
  return text
    .split('\n')
    .map((line) => {
      if (!fenceChar) {
        const open = line.match(FENCE_RE);
        if (open) {
          fenceChar = open[1][0];
          fenceLen = open[1].length;
          return '';
        }
        return line;
      }
      const close = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fenceChar && close[1].length >= fenceLen) {
        fenceChar = '';
        fenceLen = 0;
      }
      return '';
    })
    .join('\n');
}

// Blank out inline code and HTML comments so example markup is not read as an anchor.
function maskInlineExamples(text) {
  return text
    .split('\n')
    .map((line) => line.replace(INLINE_CODE_RE, blank))
    .join('\n')
    .replace(HTML_COMMENT_RE, blank);
}

// Turn a heading's inline markdown into the text GitHub would slug.
function headingPlainText(raw) {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    .replace(/<\/?[A-Za-z][^<>]*>/g, '')
    .replace(/`+/g, '');
}

// GitHub-style slug: lowercase, keep letters/numbers/marks/underscore/hyphen, drop
// punctuation and symbols, then turn each space into a hyphen.
function slugify(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

// Collect the anchor ids a markdown file defines: heading slugs (deduplicated with
// -1/-2… suffixes) plus explicit HTML id attributes, along with duplicate explicit ids.
function collectAnchors(text) {
  // Normalise CRLF/CR so heading and fence regexes do not trip over a trailing \r.
  const normalized = text.replace(/\r\n?/g, '\n');
  const anchors = new Set();
  const usedHeadings = new Set();
  const lineText = stripFencedBlocks(normalized);
  for (const line of lineText.split('\n')) {
    const m = line.match(HEADING_RE);
    if (!m) continue;
    const base = slugify(headingPlainText(m[2]));
    let slug = base;
    let n = 1;
    while (usedHeadings.has(slug)) slug = `${base}-${n++}`;
    usedHeadings.add(slug);
    anchors.add(slug);
  }

  const explicit = new Map();
  const source = maskInlineExamples(lineText);
  for (const m of source.matchAll(OPEN_TAG_RE)) {
    const idm = m[2].match(ID_ATTR_RE);
    if (!idm) continue;
    const id = idm[1] ?? idm[2] ?? idm[3] ?? '';
    if (!id) continue;
    anchors.add(id);
    const line = source.slice(0, m.index).split('\n').length;
    const lines = explicit.get(id) ?? [];
    lines.push(line);
    explicit.set(id, lines);
  }
  const duplicates = [];
  for (const [anchor, lines] of explicit) {
    if (lines.length > 1) duplicates.push({ anchor, count: lines.length, lines });
  }
  return { anchors, duplicates };
}

// Scan every markdown file under `root`. Returns dead file links, dead #fragments,
// duplicate explicit anchors per file, duplicate top-level titles, and the scanned
// files/counts; printing and the exit code are the CLI's job (`main`).
export function checkLinks(root = ROOT) {
  const files = globSync('**/*.md', { cwd: root, posix: false }).filter(
    (p) => !p.split(/[\\/]/).some((seg) => SKIP_DIRS.has(seg))
  );

  const dead = [];
  const deadAnchors = [];
  const duplicateAnchors = [];
  let checked = 0;
  let anchorsChecked = 0;

  const relPath = (p) => p.split(/[\\/]/).join('/');
  const anchorCache = new Map();
  const anchorsOf = (abs) => {
    const key = resolve(abs);
    let info = anchorCache.get(key);
    if (!info) {
      info = collectAnchors(readFileSync(key, 'utf8'));
      anchorCache.set(key, info);
    }
    return info;
  };

  for (const rel of files) {
    const abs = join(root, rel);
    const text = readFileSync(abs, 'utf8');
    const dir = dirname(abs);
    const file = relPath(rel);
    const ownAnchors = anchorsOf(abs);
    for (const dup of ownAnchors.duplicates) duplicateAnchors.push({ file, ...dup });

    const targets = [
      ...[...text.matchAll(LINK_RE)].map((m) => m[1]),
      ...[...text.matchAll(AUTOLINK_RE)].map((m) => m[1]),
      ...[...text.matchAll(REF_DEF_RE)].map((m) => m[1]),
    ];
    for (let target of targets) {
      if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
      if (/^(https?:|file:|mailto:|data:)/i.test(target)) continue;
      // Skip HTML closing tags caught by the autolink pattern (e.g. </a> from
      // <a id="..."> anchors): a bare /tagname is not a link target.
      if (/^\/[A-Za-z][A-Za-z0-9]*$/.test(target)) continue;

      const hashIndex = target.indexOf('#');
      const rawFragment = hashIndex === -1 ? '' : target.slice(hashIndex + 1);
      const beforeHash = hashIndex === -1 ? target : target.slice(0, hashIndex);

      // Intra-file link (#fragment): validate against this file's own anchors.
      if (hashIndex !== -1 && beforeHash === '') {
        if (rawFragment === '') continue;
        anchorsChecked++;
        let anchor = rawFragment;
        try {
          anchor = decodeURIComponent(rawFragment);
        } catch {
          /* keep raw */
        }
        if (!ownAnchors.anchors.has(anchor)) deadAnchors.push({ file, target, anchor });
        continue;
      }

      if (target.startsWith('reference/')) continue;
      // Strip an anchor/query before resolving the file; decode %20 etc.
      let clean = beforeHash.split('?')[0];
      try {
        clean = decodeURIComponent(clean);
      } catch {
        /* keep raw */
      }
      if (clean === '') continue;
      checked++;
      const targetAbs = resolve(dir, clean);
      if (!existsSync(targetAbs)) {
        dead.push({ file, target });
        continue;
      }
      // Fragments only make sense for markdown files that actually exist as files.
      if (rawFragment === '' || !/\.md$/i.test(clean)) continue;
      let isFile = false;
      try {
        isFile = statSync(targetAbs).isFile();
      } catch {
        /* treat as non-file */
      }
      if (!isFile) continue;
      anchorsChecked++;
      let anchor = rawFragment;
      try {
        anchor = decodeURIComponent(rawFragment);
      } catch {
        /* keep raw */
      }
      if (!anchorsOf(targetAbs).anchors.has(anchor)) deadAnchors.push({ file, target, anchor });
    }
  }

  // Duplicate top-level titles. Two docs claiming the same H1 is almost always one file
  // having been overwritten with another's content, and it is invisible to a link check:
  // the links all still resolve, they just resolve to the wrong document. This caught a
  // real case — docs/development.md had been clobbered with the whole of
  // docs/known-issues.md, title and all, and every link into development.md still "worked".
  const titles = new Map();
  const dupes = [];
  for (const rel of files) {
    const text = readFileSync(join(root, rel), 'utf8');
    const m = text.match(/^#\s+(.+)$/m);
    if (!m) continue;
    const title = m[1].trim();
    const relPath = rel.split(/[\\/]/).join('/');
    if (titles.has(title)) {
      dupes.push({ title, a: titles.get(title), b: relPath });
    } else {
      titles.set(title, relPath);
    }
  }

  return { checked, anchorsChecked, files, dead, deadAnchors, dupes, duplicateAnchors, titles };
}

function main() {
  const root = process.argv[2] ? resolve(process.argv[2]) : ROOT;
  const { checked, anchorsChecked, files, dead, deadAnchors, dupes, duplicateAnchors, titles } = checkLinks(root);

  if (dead.length || deadAnchors.length || dupes.length || duplicateAnchors.length) {
    if (dead.length) {
      console.error(`\n${dead.length} dead relative markdown link(s):\n`);
      for (const { file, target } of dead) console.error(`  ${file} -> ${target}`);
      console.error('');
    }
    if (deadAnchors.length) {
      console.error(`${deadAnchors.length} dead markdown anchor(s):\n`);
      for (const { file, target, anchor } of deadAnchors) {
        console.error(`  ${file} -> ${target} (missing #${anchor})`);
      }
      console.error('');
    }
    if (duplicateAnchors.length) {
      console.error(`${duplicateAnchors.length} duplicate explicit markdown anchor(s):\n`);
      for (const { file, anchor, count, lines } of duplicateAnchors) {
        console.error(`  ${file} -> #${anchor} (${count} definitions at lines ${lines.join(', ')})`);
      }
      console.error('');
    }
    if (dupes.length) {
      console.error(`${dupes.length} duplicate markdown title(s):\n`);
      for (const { title, a, b } of dupes) {
        console.error(`  "${title}" is claimed by both ${a} and ${b}`);
      }
      console.error(
        '\nOne document has probably been overwritten with another. ' + 'Check `git log --follow` on the newer one.'
      );
      console.error('');
    }
    process.exit(1);
  }

  console.log(`OK: ${checked} relative markdown links across ${files.length} files resolve.`);
  console.log(`    ${anchorsChecked} local anchor link(s) resolve; no dead anchors or duplicate explicit anchors.`);
  console.log(`    ${titles.size} distinct document titles, no duplicates.`);
}

// Run only when invoked directly (not when imported by the test).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
