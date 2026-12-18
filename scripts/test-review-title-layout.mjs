#!/usr/bin/env node
/**
 * Harness for the scanned-ticket review header layout contract
 * (`src/app/ticket/review/[id].tsx`).
 *
 * Regression guard for the review-title overflow: the long
 * `tickets:reviewTitle` string (several locales, e.g. pt-BR
 * "Revisando comprovante escaneado") used to push the fixed 40x40
 * thumbnail off-screen because the title Text had no flex/bounds and the
 * only shrinkable child was a trailing spacer placed AFTER the image.
 *
 * This harness pins the layout contract in source (no runtime/native
 * render): the title must be the flex-bounded element, the thumbnail must
 * never compress, and the trailing spacer must be gone. It also pins the
 * resolved `tickets:reviewTitle` copy for all 8 shipped locales so the
 * strings that drove the overflow stay non-empty and recognized.
 *
 * Usage: pnpm test:review-title-layout
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LOCALES, readCatalog, resolveNamespace } from './lib/i18n-chain.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

const readSrc = (rel) => readFileSync(join(root, rel), 'utf8');

/** Collapse whitespace so style-object formatting doesn't matter. */
const squash = (s) => s.replace(/\s+/g, ' ');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok    ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(String((err && err.stack) || err));
  }
}

const reviewSrc = readSrc('src/app/ticket/review/[id].tsx');

// Narrow to the header/top-bar region so assertions don't match unrelated code.
const topBarStart = reviewSrc.indexOf('{/* Top bar */}');
const scrollStart = reviewSrc.indexOf('<ScrollView', topBarStart);
const topBarBlock = reviewSrc.slice(topBarStart, scrollStart);

// Narrow to the title <Text ...>{t('tickets:reviewTitle')}</Text> block.
const titleKey = "t('tickets:reviewTitle')";
const titleKeyIdx = topBarBlock.indexOf(titleKey);
const titleTextStart = topBarBlock.lastIndexOf('<Text', titleKeyIdx);
const titleTextEnd = topBarBlock.indexOf('</Text>', titleKeyIdx) + '</Text>'.length;
const titleBlock = topBarBlock.slice(titleTextStart, titleTextEnd);

// Narrow to the thumb style definition.
const thumbStart = reviewSrc.indexOf('  thumb: {');
const thumbEnd = reviewSrc.indexOf('  },', thumbStart) + 4;
const thumbBlock = reviewSrc.slice(thumbStart, thumbEnd);

// Expected resolved values for the 7 locales covered by LOCALES (resolveNamespace
// honours sparse overrides like es-AR/es-ES). pt-PT is excluded from LOCALES and
// is pinned separately below by reading its catalog directly.
const EXPECTED_REVIEW_TITLE = {
  en: 'Reviewing scanned receipt',
  'es-419': 'Revisando ticket escaneado',
  'es-AR': 'Revisando ticket escaneado',
  'es-ES': 'Revisando ticket escaneado',
  'pt-BR': 'Revisando comprovante escaneado',
  'fr-FR': 'Vérification du ticket scanné',
  'it-IT': 'Controllo ricevuta scansionata',
};

await test('top bar block is present in the review screen', () => {
  assert.ok(topBarStart >= 0, 'missing "Top bar" marker in [id].tsx');
  assert.ok(scrollStart > topBarStart, 'missing <ScrollView> after top bar');
  assert.ok(titleKeyIdx >= 0, 'missing tickets:reviewTitle render in top bar');
});

await test('title Text is flex-bounded so it can shrink/wrap instead of pushing the thumb', () => {
  assert.match(titleBlock, /flex\s*:\s*1\b/, 'title Text must set flex: 1');
  assert.match(titleBlock, /minWidth\s*:\s*0\b/, 'title Text must set minWidth: 0');
  assert.match(titleBlock, /flexShrink\s*:\s*1\b/, 'title Text must set flexShrink: 1');
  assert.match(titleBlock, /numberOfLines\s*=\s*\{2\}/, 'title Text must set numberOfLines={2}');
});

await test('title Text exposes an accessibilityLabel so screen readers get the full title', () => {
  assert.match(
    titleBlock,
    /accessibilityLabel\s*=\s*\{t\('tickets:reviewTitle'\)\}/,
    'title Text must set accessibilityLabel to the full reviewTitle',
  );
});

await test('title Text keeps the intended typography', () => {
  assert.match(titleBlock, /fontSize\s*:\s*20\b/, 'title Text must keep fontSize 20');
  assert.match(titleBlock, /fontWeight\s*:\s*['"]700['"]/, 'title Text must keep fontWeight 700');
  assert.match(titleBlock, /color\s*:\s*colors\.primary\b/, 'title Text must keep colors.primary');
});

await test('thumb style keeps a fixed 40x40 box and cannot be compressed', () => {
  assert.match(thumbBlock, /width\s*:\s*40\b/, 'styles.thumb must keep width 40');
  assert.match(thumbBlock, /height\s*:\s*40\b/, 'styles.thumb must keep height 40');
  assert.match(thumbBlock, /flexShrink\s*:\s*0\b/, 'styles.thumb must set flexShrink: 0');
});

await test('trailing flex spacer after the image is gone from the header', () => {
  // The old buggy layout ended with a shrinkable spacer AFTER the thumb:
  //   <View style={[styles.thumb, styles.thumbEmpty]}>...</View>
  //   <View style={{ flex: 1 }} />
  // </View>
  // The spacer must not appear anywhere in the top bar block now.
  assert.doesNotMatch(
    squash(topBarBlock),
    /thumbEmpty[\s\S]*?<View style=\{\{ flex: 1 \}\} \/>/,
    'trailing <View style={{ flex: 1 }} /> spacer must be removed (it stole shrink budget from the title)',
  );
  assert.equal(
    topBarBlock.includes("<View style={{ flex: 1 }} />"),
    false,
    'top bar must not contain a flex:1 spacer View',
  );
});

await test('all LOCALES resolve tickets.reviewTitle to the pinned non-empty value', () => {
  for (const locale of LOCALES) {
    const resolved = resolveNamespace(locale, 'tickets').reviewTitle;
    const expected = EXPECTED_REVIEW_TITLE[locale];
    assert.equal(typeof resolved, 'string', `${locale} reviewTitle must be a string`);
    assert.ok(resolved.trim().length > 0, `${locale} reviewTitle must be non-empty`);
    assert.equal(resolved, expected, `${locale} reviewTitle drifted from the pinned value`);
  }
});

await test('pt-PT (sparse, excluded from LOCALES) resolves reviewTitle to its pinned value', () => {
  // pt-PT is a sparse override over pt-BR and is intentionally excluded from LOCALES.
  // Read the catalog directly to pin the shipped leaf.
  const ptPT = readCatalog('pt-PT', 'tickets');
  assert.equal(
    ptPT.reviewTitle,
    'A rever recibo digitalizado',
    'pt-PT reviewTitle drifted from the pinned value',
  );
});

await test('all 8 shipped locales have a non-empty tickets.reviewTitle', () => {
  const shipped = [...LOCALES, 'pt-PT'];
  assert.equal(shipped.length, 8, 'expected exactly 8 shipped locales');
  for (const locale of shipped) {
    const value =
      locale === 'pt-PT'
        ? readCatalog('pt-PT', 'tickets').reviewTitle
        : resolveNamespace(locale, 'tickets').reviewTitle;
    assert.equal(typeof value, 'string', `${locale} reviewTitle must be a string`);
    assert.ok(value.trim().length > 0, `${locale} reviewTitle must not be empty`);
  }
});

console.log(`\nreview-title-layout: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
