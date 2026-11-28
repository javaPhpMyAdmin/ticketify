#!/usr/bin/env node
/**
 * Node harness for the pure home-feed helpers
 * (`src/features/home/hooks/useHomeFeed.ts`).
 *
 * Compiles the home-feed module plus its dependency graph (auth store,
 * receipts store, react-query) into a temp directory with an
 * isolated tsconfig that remaps the native/backend imports to the
 * hand-written test doubles (react-native, supabase, storage-adapter,
 * components), then asserts the item-matching contract:
 *
 *   - normalizeItemName folds diacritics (menú==menu, día==dia,
 *     español==espanol) — only the NFD-decompose → strip → NFC-recompose
 *     order actually strips precomposed accents,
 *   - the yerba contract: 'Yerba 1kg' + 'Yerba 500g' collapse into one
 *     'yerba' row worth 2400,
 *   - compareReceiptsByScan is a total order: equal keys → 0 and
 *     cmp(a, b) === -cmp(b, a) for unequal pairs (anti-symmetric).
 *   - aggregateCategoryItemCounts counts one per item ROW per month
 *     (NOT per quantity), scoped to the month, empty-safe, deterministic.
 *   - aggregateItemsByCategory sums quantities across collapsed receipts
 *     (missing quantity counts as 1 per row) alongside the amount.
 *   - mapPurchaseRowsToHomeFeed surfaces the ticket origin on each
 *     ReceiptSummary (isManual from the row's is_manual, `?? false` for
 *     producers that omit the field — REQ-007).
 *
 * Deterministic: no clock, no Intl, fixed fixture inputs.
 *
 * Usage: pnpm test:home
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const tscBin = require.resolve('typescript/bin/tsc');
const harnessConfig = join(__dirname, 'tsconfig.home-test.json');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'home-test-'));
const outDir = join(workdir, 'out');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    passed += 1;
    console.log(`  ok    ${name} (${Date.now() - started}ms)`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(String((err && err.stack) || err));
  }
}

/**
 * Mirrors the harness tsconfig's `paths` at runtime: tsc type-checks against
 * the remapped files but emits the ORIGINAL specifier, so plain node cannot
 * resolve `@/…` (or the native-bound modules) in the compiled CommonJS
 * output. The hook rewrites exactly those specifiers to their compiled
 * locations and passes everything else (zustand, react-query, …) through
 * untouched.
 */
function installRequireHook() {
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function rewrittenResolve(request, ...rest) {
    if (request === '@/lib/supabase') {
      request = join(outDir, 'scripts', 'test-stubs', 'supabase.js');
    } else if (request === '@/lib/supabase/storage-adapter') {
      request = join(outDir, 'scripts', 'test-stubs', 'storage-adapter.js');
    } else if (request === 'expo-localization') {
      // The sign-in graph reaches the device-currency adapter, the sole
      // getLocales() reader on the currency path (precedent:
      // test-i18n-init.mjs). Without this branch node tries to load the
      // real native module.
      request = join(outDir, 'scripts', 'test-stubs', 'expo-localization.js');
    } else if (request === 'react-native') {
      // query-client.ts (imported by the auth store) touches AppState +
      // Platform.OS; the real package cannot load in plain node.
      request = join(outDir, 'scripts', 'test-stubs', 'react-native.js');
    } else if (request.startsWith('@/')) {
      request = join(outDir, 'src', request.slice(2));
    }
    return originalResolve.call(this, request, ...rest);
  };
}

async function compile() {
  execFileSync(
    process.execPath,
    [tscBin, '-p', harnessConfig, '--outDir', outDir],
    { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] },
  );
}

function load(mod) {
  return import(pathToFileURL(join(outDir, mod)).href);
}

let homeMod;
let catsMod;
let fmtMod;
let moneyMod;

async function run() {
  console.log('\n[tests] compiling home-feed modules…');
  await compile();
  // The app reads React Native's `__DEV__` global for dev-only behavior
  // (e.g. the home-feed dev error log); plain node has none. Declared for
  // tsc via test-stubs/globals.d.ts; defined here so the compiled modules
  // behave like a Release build.
  globalThis.__DEV__ = false;
  installRequireHook();
  console.log('[tests] loading compiled modules…');

  homeMod = await load('src/features/home/hooks/useHomeFeed.js');
  catsMod = await load('src/features/home/categories.js');
  // Real formatter (tsconfig.home-test.json includes src/lib/format.ts) for
  // the end-to-end composition pin below.
  fmtMod = await load('src/lib/format.js');
  // Dependency-free money helper (moved out of `features/charts/aggregate`):
  // the search-pipeline regression below composes it the way `useItemSearch` does.
  moneyMod = await load('src/lib/money.js');

  console.log('\n[tests] normalizeItemName diacritic folding\n');

  await test("normalizeItemName('Menú') folds to 'menu'", () => {
    assert.equal(homeMod.normalizeItemName('Menú'), 'menu');
    assert.equal(
      homeMod.normalizeItemName('Menú'),
      homeMod.normalizeItemName('menu'),
    );
  });

  await test("normalizeItemName('Día') folds to 'dia'", () => {
    assert.equal(homeMod.normalizeItemName('Día'), 'dia');
    assert.equal(
      homeMod.normalizeItemName('Día'),
      homeMod.normalizeItemName('dia'),
    );
  });

  await test("normalizeItemName('Español') folds to 'espanol'", () => {
    assert.equal(homeMod.normalizeItemName('Español'), 'espanol');
    assert.equal(
      homeMod.normalizeItemName('Español'),
      homeMod.normalizeItemName('espanol'),
    );
  });

  await test("'Comida del día' is matched by the query 'dia'", () => {
    const name = homeMod.normalizeItemName('Comida del día');
    assert.equal(name, 'comida del dia');
    assert.ok(name.includes(homeMod.normalizeItemName('dia')));
  });

  await test("normalizeItemName merges package sizes: 'Yerba 1kg' == 'Yerba 500g'", () => {
    assert.equal(homeMod.normalizeItemName('Yerba 1kg'), 'yerba');
    assert.equal(homeMod.normalizeItemName('Yerba 500g'), 'yerba');
  });

  await test('yerba contract: Yerba 1kg + Yerba 500g collapse into one 2400 row', () => {
    const rows = homeMod.aggregateItemsByMonth(
      [
        {
          id: 'r1',
          store_name: 'Coto Hipermercado',
          purchase_date: '2026-08-05',
          items: [{ name: 'Yerba 1kg', amount: 1100, category: 'alimentos' }],
        },
        {
          id: 'r2',
          store_name: 'Almacén Barrio Norte',
          purchase_date: '2026-08-06',
          items: [{ name: 'Yerba 500g', amount: 1300, category: 'alimentos' }],
        },
      ],
      '2026-08',
    );
    assert.deepEqual(rows, [{ name: 'yerba', amount: 2400 }]);
  });

  console.log('\n[tests] aggregateItemsByCategory\n');

  await test('aggregateItemsByCategory sums quantities across receipts', () => {
    const out = homeMod.aggregateItemsByCategory(
      [
        {
          id: 'r1',
          store_name: 'Coto Hipermercado',
          purchase_date: '2026-08-05',
          items: [
            {
              name: 'Bolsa camiseta compo',
              amount: 1950,
              category: 'ferreteria',
              quantity: 3,
            },
          ],
        },
        {
          id: 'r2',
          store_name: 'Almacén Barrio Norte',
          purchase_date: '2026-08-06',
          items: [
            {
              name: 'bolsa Camiseta COMPO',
              amount: 2100,
              category: 'ferreteria',
              quantity: 2,
            },
          ],
        },
      ],
      'ferreteria',
      '2026-08',
    );
    // Same normalized name collapses both rows; quantities sum 3 + 2 → 5.
    assert.deepEqual(out, [
      { name: 'bolsa camiseta compo', amount: 4050, quantity: 5, currency: null },
    ]);
  });

  await test('aggregateItemsByCategory treats missing quantity as 1 per row', () => {
    const out = homeMod.aggregateItemsByCategory(
      [
        {
          id: 'r1',
          purchase_date: '2026-08-05',
          items: [{ name: 'Yerba 1kg', amount: 1100, category: 'alimentos' }],
        },
        {
          id: 'r2',
          purchase_date: '2026-08-06',
          items: [
            {
              name: 'Yerba 500g',
              amount: 1300,
              category: 'alimentos',
              quantity: 2,
            },
          ],
        },
      ],
      'alimentos',
      '2026-08',
    );
    // r1 has no quantity → counted as 1; r2 contributes 2 → 3 total.
    assert.deepEqual(out, [{ name: 'yerba', amount: 2400, quantity: 3, currency: null }]);
  });

  await test('aggregateItemsByCategory scopes to category and month', () => {
    const out = homeMod.aggregateItemsByCategory(
      [
        {
          id: 'r1',
          purchase_date: '2026-08-05',
          items: [
            { name: 'leche', amount: 50, category: 'lacteos', quantity: 3 },
            { name: 'pan', amount: 20, category: 'panaderia', quantity: 2 },
          ],
        },
        {
          id: 'r2',
          purchase_date: '2026-07-05',
          items: [
            { name: 'yogur', amount: 30, category: 'lacteos', quantity: 6 },
          ],
        },
      ],
      'lacteos',
      '2026-08',
    );
    // panaderia row excluded by category; July yogur excluded by month.
    assert.deepEqual(out, [{ name: 'leche', amount: 50, quantity: 3, currency: null }]);
  });

  console.log('\n[tests] compareReceiptsByScan total order\n');

  await test('equal keys return 0', () => {
    const a = { scanned_at: '2026-08-10', purchase_date: '2026-08-01' };
    const b = { scanned_at: '2026-08-10', purchase_date: '2026-08-01' };
    assert.equal(homeMod.compareReceiptsByScan(a, b), 0);
    assert.equal(homeMod.compareReceiptsByScan(b, a), 0);
  });

  await test('unequal keys: cmp(a, b) === -cmp(b, a) (anti-symmetric)', () => {
    const a = { scanned_at: '2026-08-10', purchase_date: '2026-08-05' };
    const b = { scanned_at: '2026-08-02', purchase_date: '2026-08-01' };
    assert.equal(
      homeMod.compareReceiptsByScan(a, b),
      -homeMod.compareReceiptsByScan(b, a),
    );
  });

  await test('orders by scanned_at (newer first); ties break by purchase_date', () => {
    const list = [
      { id: 'old-scan', scanned_at: '2026-08-01', purchase_date: '2026-08-10' },
      { id: 'new-scan', scanned_at: '2026-08-10', purchase_date: '2026-08-01' },
    ];
    assert.deepEqual(
      [...list].sort(homeMod.compareReceiptsByScan).map((r) => r.id),
      ['new-scan', 'old-scan'],
    );
    // Same scanned_at: the purchase_date tie-break decides (newer first).
    const tie = [
      { id: 'p-older', scanned_at: '2026-08-05', purchase_date: '2026-08-01' },
      { id: 'p-newer', scanned_at: '2026-08-05', purchase_date: '2026-08-10' },
    ];
    assert.deepEqual(
      [...tie].sort(homeMod.compareReceiptsByScan).map((r) => r.id),
      ['p-newer', 'p-older'],
    );
  });

  await test('falls back to purchase_date when scanned_at is missing (still anti-symmetric)', () => {
    const a = { purchase_date: '2026-08-01' };
    const b = { purchase_date: '2026-08-10' };
    assert.equal(homeMod.compareReceiptsByScan(a, b), 1);
    assert.equal(homeMod.compareReceiptsByScan(b, a), -1);
  });

  console.log('\n[tests] aggregateCategoryItemCounts\n');

  await test('counts one per item ROW, not per quantity (matches RPC count(*))', () => {
    const out = homeMod.aggregateCategoryItemCounts(
      [
        {
          id: 'r1',
          purchase_date: '2026-08-05',
          items: [
            { name: 'leche', amount: 50, category: 'lacteos', quantity: 3 },
            { name: 'pan', amount: 20, category: 'panaderia', quantity: 2 },
          ],
        },
        {
          id: 'r2',
          purchase_date: '2026-08-06',
          items: [{ name: 'yogur', amount: 30, category: 'lacteos', quantity: 6 }],
        },
      ],
      '2026-08',
    );
    // 3 units of leche still count once; lacteos = 2 rows total.
    assert.deepEqual(out, { lacteos: 2, panaderia: 1 });
  });

  await test('receipts from other months are excluded', () => {
    const out = homeMod.aggregateCategoryItemCounts(
      [
        {
          id: 'r1',
          purchase_date: '2026-07-05',
          items: [{ name: 'Luz', amount: 300, category: 'servicios' }],
        },
        {
          id: 'r2',
          purchase_date: '2026-08-05',
          items: [{ name: 'leche', amount: 50, category: 'lacteos' }],
        },
      ],
      '2026-08',
    );
    assert.deepEqual(out, { lacteos: 1 });
  });

  await test('receipts with no items contribute 0 (category absent from result)', () => {
    const out = homeMod.aggregateCategoryItemCounts(
      [
        { id: 'r1', purchase_date: '2026-08-05', items: [] },
        {
          id: 'r2',
          purchase_date: '2026-08-06',
          items: [{ name: 'pan', amount: 20, category: 'panaderia' }],
        },
      ],
      '2026-08',
    );
    assert.deepEqual(out, { panaderia: 1 });
  });

  await test('empty list → empty map', () => {
    assert.deepEqual(homeMod.aggregateCategoryItemCounts([], '2026-08'), {});
  });

  await test('deterministic: same input always yields the same output', () => {
    const list = [
      {
        id: 'r1',
        purchase_date: '2026-08-05',
        items: [
          { name: 'leche', amount: 50, category: 'lacteos' },
          { name: 'pan', amount: 20, category: 'panaderia' },
        ],
      },
      {
        id: 'r2',
        purchase_date: '2026-08-06',
        items: [
          { name: 'yogur', amount: 30, category: 'lacteos' },
          { name: 'Luz', amount: 300, category: 'servicios' },
        ],
      },
    ];
    const first = homeMod.aggregateCategoryItemCounts(list, '2026-08');
    const second = homeMod.aggregateCategoryItemCounts(list, '2026-08');
    assert.deepEqual(first, second);
    assert.deepEqual(first, { lacteos: 2, panaderia: 1, servicios: 1 });
  });

  console.log('\n[tests] resolveMonthNavigation (forward navigation)\n');

    await test(
    'current month absent from monthKeys is synthesized at the front (return-to-current fix)',
    () => {
      const current = homeMod.currentMonthKey();
      const prev = homeMod.previousMonthKey(current);
      const older = homeMod.previousMonthKey(prev);
      // Bug case: the current month has NO receipts, so it is absent from
      // the monthKeys list — the user could go older but never return.
      // monthKeys is newest-first: [prev, older].
      const nav = homeMod.resolveMonthNavigation([prev, older], prev);
      assert.ok(
        nav.months.includes(current),
        'current month must be synthesized',
      );
      assert.equal(nav.months[0], current, 'current month is newest (front)');
      assert.equal(nav.currentIndex, 1, 'selected (prev) month at index 1');
      assert.equal(nav.canGoNewer, true, 'can navigate newer toward current');
      assert.equal(nav.newerKey, current, 'goNewer returns to current month');
      assert.equal(nav.canGoOlder, true);
      assert.equal(nav.olderKey, older);
    },
  );

  await test(
    'current month already in monthKeys is left in place (newest, canGoNewer=false)',
    () => {
      const current = homeMod.currentMonthKey();
      const prev = homeMod.previousMonthKey(current);
      const nav = homeMod.resolveMonthNavigation([current, prev], current);
      assert.deepEqual(
        nav.months,
        [current, prev],
        'list unchanged — current already present',
      );
      assert.equal(nav.currentIndex, 0);
      assert.equal(nav.canGoNewer, false, 'nothing newer than current');
      assert.equal(nav.newerKey, null);
      assert.equal(nav.canGoOlder, true);
      assert.equal(nav.olderKey, prev);
    },
  );

  await test(
    'on a past month, goNewer walks toward newer including the current (empty) month',
    () => {
      const current = homeMod.currentMonthKey();
      const older = homeMod.previousMonthKey(
        homeMod.previousMonthKey(current),
      );
      // Only one past month has receipts; current is empty/absent.
      const nav = homeMod.resolveMonthNavigation([older], older);
      assert.deepEqual(nav.months, [current, older]);
      assert.equal(nav.currentIndex, 1);
      assert.equal(nav.canGoNewer, true, 'can step forward to current');
      assert.equal(nav.newerKey, current);
      assert.equal(nav.canGoOlder, false, 'nothing older in the list');
      assert.equal(nav.olderKey, null);
    },
  );

  await test('unknown out-of-list month degrades to newest (older-only, no crash)', () => {
    const nav = homeMod.resolveMonthNavigation(
      ['2020-01', '2020-02'],
      '1999-12',
    );
    assert.equal(nav.currentIndex, 0, 'falls back to the newest position');
    assert.equal(nav.canGoNewer, false);
    assert.equal(nav.canGoOlder, true);
  });

  console.log('\n[tests] mapPurchaseRowsToHomeFeed (origin propagation, REQ-007)\n');

  await test('mapPurchaseRowsToHomeFeed surfaces isManual from the raw row', () => {
    const feed = homeMod.mapPurchaseRowsToHomeFeed(
      [
        {
          id: 'p-scanned',
          store_name: 'Coto Hipermercado',
          purchase_date: '2026-08-06',
          scanned_at: '2026-08-06T10:00:00.000Z',
          total: 55.5,
          image_url: null,
          status: 'confirmed',
          payment_method: 'card',
          is_manual: false,
          wants_snacks_total: 0,
          category_totals: { lacteos: 55.5 },
          items: [],
        },
        {
          id: 'p-manual',
          store_name: 'Almacén Barrio Norte',
          purchase_date: '2026-08-05',
          scanned_at: '2026-08-05T14:30:00.000Z',
          total: 120,
          image_url: null,
          status: 'confirmed',
          payment_method: 'cash',
          is_manual: true,
          wants_snacks_total: 0,
          category_totals: { alimentos: 120 },
          items: [],
        },
      ],
      null,
      '2026-08',
      null,
      'USD',
    );
    // Recent receipts order by scan (newer first), so the scanned row leads
    // the manual one; each summary carries the origin of its raw row.
    assert.deepEqual(feed.receipts, [
      {
        id: 'p-scanned',
        name: 'Coto Hipermercado',
        date: '2026-08-06',
        amount: 55.5,
        imageUrl: null,
        isManual: false,
        currency: null,
      },
      {
        id: 'p-manual',
        name: 'Almacén Barrio Norte',
        date: '2026-08-05',
        amount: 120,
        imageUrl: null,
        isManual: true,
        currency: null,
      },
    ]);
    assert.equal(
      feed.receipts[1].isManual,
      true,
      'manual-origin receipt → isManual true',
    );
    assert.equal(
      feed.receipts[0].isManual,
      false,
      'scanned receipt → isManual false',
    );
  });

  console.log('\n[tests] row unit carried into summaries + drill-downs (REQ-8 s4)\n');

  const unitRow = {
    id: 'p-clp',
    store_name: 'Coto',
    purchase_date: '2026-08-06',
    scanned_at: '2026-08-06T10:00:00.000Z',
    total: 5000,
    image_url: null,
    status: 'confirmed',
    payment_method: 'cash',
    is_manual: false,
    currency: 'CLP',
    wants_snacks_total: 0,
    category_totals: {},
    items: [],
  };

  await test('mapPurchaseRowsToHomeFeed surfaces the row unit; unit-less rows read null', () => {
    const withUnit = homeMod.mapPurchaseRowsToHomeFeed([unitRow], null, '2026-08', null, 'USD');
    assert.equal(
      withUnit.receipts[0].currency,
      'CLP',
      'the ReceiptSummary must carry the row unit for the home row render',
    );
    const withoutUnit = homeMod.mapPurchaseRowsToHomeFeed(
      [{ ...unitRow, currency: undefined }],
      null,
      '2026-08',
      null,
      'USD',
    );
    assert.equal(
      withoutUnit.receipts[0].currency,
      null,
      'a legacy row reads null (viewer fallback), never undefined',
    );
  });

  await test('a CLP row renders "$ 5.000" through formatCurrency (composition pin)', () => {
    // End-to-end composition: the home row's amount binds the row unit into
    // the formatter, so '$ 5.000' depends on BOTH hops — the unit carried by
    // the mapper AND zero-decimal LATAM formatting — which neither the unit
    // pin nor the formatter's own harness observes alone.
    const feed = homeMod.mapPurchaseRowsToHomeFeed([unitRow], null, '2026-08', null, 'USD');
    const row = feed.receipts[0];
    assert.equal(
      fmtMod.formatCurrency(row.amount, row.currency),
      '$ 5.000',
      'the CLP summary row must render through the real formatter as $ 5.000',
    );
  });

  await test('aggregateItemsByCategory keeps a single unit; mixed/absent collapses to null', () => {
    const receipt = (id, currency, amount) => ({
      id,
      purchase_date: '2026-08-05',
      ...(currency === undefined ? {} : { currency }),
      items: [{ name: 'Yerba', amount, category: 'alimentos' }],
    });
    const allSame = homeMod.aggregateItemsByCategory(
      [receipt('r1', 'CLP', 1100), receipt('r2', 'CLP', 1300)],
      'alimentos',
      '2026-08',
    );
    assert.equal(
      allSame[0].currency,
      'CLP',
      'a collapsed row over same-unit receipts keeps that unit',
    );
    const mixed = homeMod.aggregateItemsByCategory(
      [receipt('r1', 'CLP', 1100), receipt('r2', 'USD', 1300)],
      'alimentos',
      '2026-08',
    );
    assert.equal(
      mixed[0].currency,
      null,
      'a collapsed row spanning units has no single unit → null (viewer fallback)',
    );
    const legacy = homeMod.aggregateItemsByCategory(
      [receipt('r1', undefined, 1100)],
      'alimentos',
      '2026-08',
    );
    assert.equal(
      legacy[0].currency,
      null,
      'legacy unit-less receipts collapse to null',
    );
  });

  await test('groupTotalsByUnit splits per unit (never sums across units), sorts desc', () => {
    const out = homeMod.groupTotalsByUnit(
      [
        { amount: 100, currency: 'USD' },
        { amount: 5000, currency: 'CLP' },
        { amount: 800, currency: 'USD' },
      ],
      'USD',
    );
    assert.deepEqual(out, [
      { currency: 'CLP', total: 5000 },
      { currency: 'USD', total: 900 },
    ]);
  });

  await test('groupTotalsByUnit folds unit-less rows into the viewer unit', () => {
    const out = homeMod.groupTotalsByUnit(
      [
        { amount: 10, currency: null },
        { amount: 20 },
        { amount: 5, currency: 'USD' },
      ],
      'USD',
    );
    assert.deepEqual(out, [{ currency: 'USD', total: 35 }]);
  });

  await test('groupTotalsByUnit single unit → one figure equal to the total', () => {
    const out = homeMod.groupTotalsByUnit(
      [
        { amount: 1100, currency: 'CLP' },
        { amount: 1300, currency: 'CLP' },
      ],
      'USD',
    );
    assert.deepEqual(out, [{ currency: 'CLP', total: 2400 }]);
  });

  await test('useHouseholdMonthTotal: resolved-but-empty month → one {viewer,0} group, never blank (source pin)', () => {
    // The empty household month must render a real "0" for the viewer unit,
    // not an empty group list (which the headline would drop). RN hook internals
    // are unreachable from this node harness, so the fallback is pinned at the
    // source; it gates on `data !== undefined` so the LOADING state stays [].
    const src = readFileSync(
      join(root, 'src/features/home/hooks/useHomeFeed.ts'),
      'utf8',
    );
    const body = src.slice(src.indexOf('export function useHouseholdMonthTotal'));
    assert.match(
      body,
      /householdTotalQuery\.data !== undefined && rows\.length === 0[\s\S]*?\[\{ currency, total: 0 \}\]/,
      'the resolved-empty household month must yield one viewer-unit {total:0} group',
    );
  });

  await test('useHouseholdMonthTotal: previous-month query + viewer-currency changePct (source pin)', () => {
    // The household card badge needs a month-over-month delta: the hook must
    // read the PREVIOUS month under the same household-scoped key family and
    // derive the delta from the VIEWER-currency row only (never a
    // cross-currency sum — the RPC contract is one row per unit). RN hook
    // internals are unreachable from this node harness, so the behavior is
    // pinned at source; the body slice scopes both matches to this hook.
    const src = readFileSync(
      join(root, 'src/features/home/hooks/useHomeFeed.ts'),
      'utf8',
    );
    const start = src.indexOf('export function useHouseholdMonthTotal');
    const body = src.slice(
      start,
      src.indexOf('export function ', start + 1),
    );
    assert.match(
      body,
      /readMonthlyPurchasesTotal\(\s*previousMonthKey\(monthKey\)/,
      'the hook must read the previous month via readMonthlyPurchasesTotal(previousMonthKey(monthKey), …)',
    );
    assert.match(
      body,
      /Math\.round\(\(\([\s\S]*?\) \* 1000\) \/ 10/,
      'the hook must compute the viewer-currency changePct (Math.round(… * 1000) / 10)',
    );
  });

  await test('a row without the origin flag defaults to scanned (isManual false)', () => {
    // Producers that do not emit `is_manual` (the optimistic review row)
    // must read as scanned until proven manual — never undefined.
    const feed = homeMod.mapPurchaseRowsToHomeFeed(
      [
        {
          id: 'p-no-flag',
          store_name: 'Desconocido',
          purchase_date: '2026-08-05',
          scanned_at: null,
          total: 10,
          image_url: null,
          status: 'confirmed',
          payment_method: 'cash',
          wants_snacks_total: 0,
          category_totals: {},
          items: [],
        },
      ],
      null,
      '2026-08',
      null,
      'USD',
    );
    assert.equal(feed.receipts.length, 1);
    assert.equal(feed.receipts[0].isManual, false);
  });

  await test('wantsSnacksTotal binds the viewer unit; a mixed month never sums across units', () => {
    // Invariants (money-integrity): the snacks total is ONE figure rendered
    // under the budget card's single viewer-currency label, so it must reduce
    // only viewer-unit rows — a CLP row never joins a USD sum. Unit-less rows
    // count as the viewer (REQ-8 s4).
    const snack = (id, currency, snacks) => ({
      id,
      store_name: 'Kiosco',
      purchase_date: '2026-08-05',
      scanned_at: null,
      total: 10,
      image_url: null,
      status: 'confirmed',
      payment_method: 'cash',
      is_manual: false,
      wants_snacks_total: snacks,
      category_totals: {},
      items: [],
      ...(currency === undefined ? {} : { currency }),
    });
    const rows = [
      snack('r-usd-1', 'USD', 4),
      snack('r-clp', 'CLP', 500),
      snack('r-usd-2', 'USD', 6),
      snack('r-legacy', undefined, 2),
    ];

    const usd = homeMod.mapPurchaseRowsToHomeFeed(rows, null, '2026-08', null, 'USD');
    assert.equal(
      usd.wantsSnacksTotal,
      12,
      'a USD viewer counts the two USD rows + the unit-less row, never the CLP row',
    );

    const clp = homeMod.mapPurchaseRowsToHomeFeed(rows, null, '2026-08', null, 'CLP');
    assert.equal(
      clp.wantsSnacksTotal,
      502,
      'a CLP viewer counts the CLP row + the unit-less row, never the USD rows',
    );
  });

  await test('search pipeline binds the viewer unit (mixed USD/CLP/legacy)', () => {
    // Mirrors `useItemSearch`: `aggregateItemsByMonth(bindViewerRows(rows,
    // viewer), monthKey)`. A CLP receipt must never be collapsed into the USD
    // search figure (Invariants); a legacy unit-less row counts as the viewer
    // (REQ-8 s4). This is the PURE half of the History search binding — the
    // screen-level call order is pinned separately below.
    const searchRows = [
      {
        id: 'r-usd-1',
        purchase_date: '2026-08-05',
        currency: 'USD',
        items: [{ name: 'Leche 1kg', amount: 4, category: 'lacteos' }],
      },
      {
        id: 'r-usd-2',
        purchase_date: '2026-08-06',
        currency: 'USD',
        items: [{ name: 'Leche 500g', amount: 6, category: 'lacteos' }],
      },
      {
        id: 'r-legacy',
        purchase_date: '2026-08-07',
        items: [{ name: 'Arroz', amount: 2, category: 'alimentos' }],
      },
      {
        id: 'r-clp',
        purchase_date: '2026-08-08',
        currency: 'CLP',
        items: [{ name: 'Pan', amount: 500, category: 'alimentos' }],
      },
    ];

    const usd = homeMod.aggregateItemsByMonth(
      moneyMod.bindViewerRows(searchRows, 'USD'),
      '2026-08',
    );
    assert.deepEqual(usd, [
      { name: 'leche', amount: 10 },
      { name: 'arroz', amount: 2 },
    ]);
    assert.equal(
      usd.reduce((sum, i) => sum + i.amount, 0),
      12,
      'the CLP row (500) never joins the USD search total',
    );

    const clp = homeMod.aggregateItemsByMonth(
      moneyMod.bindViewerRows(searchRows, 'CLP'),
      '2026-08',
    );
    assert.deepEqual(clp, [
      { name: 'pan', amount: 500 },
      { name: 'arroz', amount: 2 },
    ]);
  });

  console.log('\n[tests] catalog-aware display resolution (6.1/6.2, REQ-008)\n');

  // Stub merged catalog: canonical rows whose DB visuals DIFFER from the
  // static registry (the spec requires canonical rows render EXACTLY as
  // today — static-first), plus a user-scoped custom row, and no 'otros'
  // entry (the resolver falls back to the static taxonomy).
  const stubCatalog = {
    refrescos: {
      id: 'r1',
      slug: 'refrescos',
      name: 'Refrescos',
      kind: 'need',
      icon: 'cup.and.saucer.fill',
      color: '#10B981',
      sort_order: 0,
    },
    delivery: {
      id: 'c1',
      slug: 'delivery',
      name: 'Delivery',
      kind: 'want',
      icon: 'car.fill',
      color: '#EA580C',
      sort_order: 100,
    },
  };

  await test('resolveCategoryDisplay: canonical slug → static taxonomy (NOT the DB row)', () => {
    // The merged catalog carries a DIFFERENT icon/color for 'refrescos'
    // than the static registry; canonical rows must render as today.
    const out = catsMod.resolveCategoryDisplay(stubCatalog, 'refrescos');
    assert.equal(out.key, 'refrescos');
    assert.equal(out.label, 'Refrescos');
    assert.equal(out.icon, 'takeoutbag.and.cup.and.straw.fill');
    assert.equal(out.background, '#EA580C');
    assert.equal(out.foreground, '#FFFFFF');
  });

  await test('resolveCategoryDisplay: custom slug → own visuals from the catalog', () => {
    const out = catsMod.resolveCategoryDisplay(stubCatalog, 'delivery');
    assert.equal(out.key, 'delivery');
    assert.equal(out.label, 'Delivery');
    assert.equal(out.icon, 'car.fill');
    assert.equal(out.background, '#EA580C');
    assert.equal(out.foreground, '#FFFFFF');
  });

  await test('resolveCategoryDisplay: unknown slug → static otros taxonomy', () => {
    const out = catsMod.resolveCategoryDisplay(stubCatalog, 'zzz-nope');
    assert.equal(out.key, 'otros');
    assert.equal(out.label, 'Otros');
    assert.equal(out.icon, 'sparkles');
    assert.equal(out.background, '#4B5563');
    assert.equal(out.foreground, '#FFFFFF');
  });

  await test('resolveCategoryDisplay: absent catalog → falls back to static taxonomy', () => {
    const custom = catsMod.resolveCategoryDisplay(undefined, 'delivery');
    assert.equal(custom.label, 'Otros', 'no catalog → custom slug buckets to otros');
    const canonical = catsMod.resolveCategoryDisplay(undefined, 'lacteos');
    assert.equal(canonical.label, 'Lácteos', 'no catalog → canonical stays static');
  });

  await test('resolveCategoryDisplay: prototype-key slug (constructor) → static otros, never garbage', () => {
    // 'constructor' is NOT an own key of the plain-object registry, and a
    // plain-literal catalog must not leak Object.prototype members either
    // (proto-key trap: EXPENSE_CATEGORIES['constructor'] / catalog['constructor']
    // are truthy inherited functions, not category rows).
    const out = catsMod.resolveCategoryDisplay(stubCatalog, 'constructor');
    assert.equal(out.key, 'otros');
    assert.equal(out.label, 'Otros');
    assert.equal(out.icon, 'sparkles');
    assert.equal(out.background, '#4B5563');
    const emptyCatalogOut = catsMod.resolveCategoryDisplay({}, 'constructor');
    assert.equal(emptyCatalogOut.label, 'Otros', 'empty catalog + prototype key → otros');
  });

  await test('resolveCategoryDisplay: custom catalog row keyed constructor → its own visuals (own property)', () => {
    // A user MAY create a custom category whose slugify output is
    // 'constructor' (slugify only strips non-[a-z0-9]): the own-property
    // guard must let that row resolve through — while __proto__-style
    // inherited members never do.
    const withConstructor = {
      ...stubCatalog,
      constructor: {
        id: 'c2',
        slug: 'constructor',
        name: 'Constructor',
        kind: 'want',
        icon: 'hammer.fill',
        color: '#2563EB',
        sort_order: 100,
      },
    };
    const out = catsMod.resolveCategoryDisplay(withConstructor, 'constructor');
    assert.equal(out.key, 'constructor');
    assert.equal(out.label, 'Constructor');
    assert.equal(out.icon, 'hammer.fill');
    assert.equal(out.background, '#2563EB');
    assert.equal(out.foreground, '#FFFFFF');
  });

  await test('aggregateCategoriesByMonth: custom slug renders own name+icon with catalog', () => {
    const list = [
      {
        id: 'r1',
        purchase_date: '2026-08-05',
        category_totals: { delivery: 100 },
      },
    ];
    const out = homeMod.aggregateCategoriesByMonth(list, '2026-08', stubCatalog);
    assert.equal(out.length, 1);
    assert.equal(out[0].key, 'delivery');
    assert.equal(out[0].name, 'Delivery');
    assert.equal(out[0].icon, 'car.fill');
    assert.equal(out[0].amount, 100);
  });

  await test('aggregateCategoriesByMonth: canonical slug stays byte-identical with catalog', () => {
    const list = [
      {
        id: 'r1',
        purchase_date: '2026-08-05',
        category_totals: { refrescos: 50 },
      },
    ];
    const out = homeMod.aggregateCategoriesByMonth(list, '2026-08', stubCatalog);
    assert.equal(out.length, 1);
    assert.equal(out[0].key, 'refrescos');
    assert.equal(out[0].name, 'Refrescos');
    assert.equal(out[0].icon, 'takeoutbag.and.cup.and.straw.fill', 'static icon, not the DB row icon');
  });

  await test('aggregateCategoriesByMonth: unknown slug keeps its own identity', () => {
    const list = [
      {
        id: 'r1',
        purchase_date: '2026-08-05',
        category_totals: { 'zzz-nope': 30 },
      },
    ];
    const out = homeMod.aggregateCategoriesByMonth(list, '2026-08', stubCatalog);
    assert.equal(out.length, 1);
    assert.equal(out[0].key, 'zzz-nope');
    assert.equal(out[0].name, 'zzz-nope');
    assert.equal(out[0].icon, 'sparkles');
  });

  await test('aggregateCategoriesByMonth: no catalog keeps custom slug identity (approval)', () => {
    const list = [
      {
        id: 'r1',
        purchase_date: '2026-08-05',
        category_totals: { lacteos: 50, delivery: 20 },
      },
    ];
    const out = homeMod.aggregateCategoriesByMonth(list, '2026-08');
    const lacteos = out.find((c) => c.key === 'lacteos');
    const custom = out.find((c) => c.key === 'delivery');
    assert.equal(lacteos.name, 'Lácteos');
    assert.equal(custom.name, 'delivery', 'no catalog → custom slug keeps its own label');
    assert.equal(custom.icon, 'sparkles');
  });

  await test('mapPurchaseRowsToHomeFeed: catalog forwarded to home-feed categories', () => {
    const feed = homeMod.mapPurchaseRowsToHomeFeed(
      [
        {
          id: 'p1',
          store_name: 'PedidosYa',
          purchase_date: '2026-08-05',
          scanned_at: '2026-08-05T10:00:00.000Z',
          total: 100,
          image_url: null,
          status: 'confirmed',
          payment_method: 'card',
          is_manual: false,
          wants_snacks_total: 0,
          category_totals: { delivery: 100 },
          items: [],
        },
      ],
      null,
      '2026-08',
      stubCatalog,
      'USD',
    );
    assert.equal(feed.categories.length, 1);
    assert.equal(feed.categories[0].name, 'Delivery');
    assert.equal(feed.categories[0].icon, 'car.fill');
  });

  // ── W-2 (display convergence) ─────────────────────────────────────────
  // The Home tab must CONVERGE like the other tabs: the container mounts
  // `useCategoryCatalog` and forwards the merged catalog into the feed
  // derivation — otherwise the strip/chips fall back to 'otros' visuals
  // for custom categories while history/analytics/charts show the row.
  await test('home screen wires the merged catalog into mapPurchaseRowsToHomeFeed (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/(tabs)/index.tsx'), 'utf8');
    assert.ok(
      src.includes('useCategoryCatalog'),
      'the Home container must mount the category catalog hook',
    );
    assert.ok(
      /mapPurchaseRowsToHomeFeed\([\s\S]*?catalog/.test(src),
      'the feed derivation must forward the catalog',
    );
    assert.ok(
      /\[monthList,\s*householdTotal,\s*monthKey,\s*catalog,\s*currency\]/.test(src),
      'the feed memo must depend on the catalog AND the viewer unit (the snacks total binds it)',
    );
    assert.match(
      src,
      /mapPurchaseRowsToHomeFeed\(\s*monthList,\s*householdTotal,\s*monthKey,\s*catalog,\s*currency\s*\)/,
      'the feed derivation must pass the viewer unit as the 5th argument (required param)',
    );
  });

  // ── History binds the viewer unit BEFORE aggregating (money-integrity).
  // `useHomeFeed.mapPurchaseRowsToHomeFeed` requires the viewer unit; the
  // History screen derives its category strip + item counts through the same
  // binding. RN screen internals are unreachable from a node harness, so the
  // ORDER is pinned at the source: `bindViewerRows(fullMonthList, currency)`
  // must run and feed the aggregators — a regression that aggregates the raw
  // month list would re-introduce the cross-unit sum.
  await test('History binds the viewer unit before aggregating (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/(tabs)/history.tsx'), 'utf8');
    assert.match(
      src,
      /bindViewerRows\(fullMonthList, currency\)[\s\S]*?aggregateCategoriesByMonth\(viewerList/,
      'the category strip must aggregate the viewer-bound list, not the raw month list',
    );
    assert.match(
      src,
      /bindViewerRows\(fullMonthList, currency\)[\s\S]*?aggregateCategoryItemCounts\(viewerList/,
      'the per-category item counts must aggregate the viewer-bound list',
    );
  });

  // ── money-integrity slice B (2.6): single-row renders bind the row's
  // OWN unit with the viewer profile as fallback. RN screen internals are
  // unreachable from a node harness, so the binding is pinned at the
  // source (design.md testing strategy; REQ-8 s4: a profile switch must
  // not relabel stored rows — rows carry their own unit).
  await test('home feed passes each receipt row unit to ReceiptRow (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/(tabs)/index.tsx'), 'utf8');
    assert.match(
      src,
      /<ReceiptRow[\s\S]*?currency=\{r\.currency \?\? currency\}/,
      'the ReceiptRow caller must bind r.currency with the profile fallback, not the bare profile',
    );
  });

  // ── Bug #185 scan-quota gate (REQ-GATE-4): BOTH creation paths (camera
  // and manual) must not open while the free monthly cap is exhausted.
  // RN screen internals are unreachable from a node harness, so the
  // branching is pinned at the source: each FAB goes through a handler
  // that awaits the shared `ensureCanScan()` gate and early-returns BEFORE
  // pushing its route; the gate itself shows the quota dialog with the
  // Pro paywall CTA.
  await test('home FABs gate camera and manual entry through the quota check (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/(tabs)/index.tsx'), 'utf8');
    assert.match(
      src,
      /onPress=\{handleScanPress\}/,
      'the scan FAB must route through the gating handler',
    );
    assert.match(
      src,
      /onPress=\{handleManualPress\}/,
      'the manual FAB must route through the gating handler',
    );
    assert.match(
      src,
      /const handleScanPress = useCallback\(async \(\) => \{[\s\S]*?if \(!\(await ensureCanScan\(\)\)\) return;[\s\S]*?router\.push\('\/ticket\/camera'\)/,
      'the camera handler must await the gate and early-return before the camera push',
    );
    assert.match(
      src,
      /const handleManualPress = useCallback\(async \(\) => \{[\s\S]*?if \(!\(await ensureCanScan\(\)\)\) return;[\s\S]*?router\.push\('\/ticket\/manual'\)/,
      'the manual handler must await the gate and early-return before the manual push',
    );
    assert.match(
      src,
      /useScanQuotaGate/,
      'the screen must use the shared quota gate',
    );

    const gate = readFileSync(
      join(root, 'src/features/home/hooks/useScanQuotaGate.ts'),
      'utf8',
    );
    assert.match(
      gate,
      /if \(state\.exhausted\)[\s\S]*?buildQuotaDialogCopy\([\s\S]*?state\.effectiveLimit,?\s*\)[\s\S]*?useDialogStore\.getState\(\)\.show\(/,
      'the exhausted branch must show the localized quota dialog',
    );
    assert.match(
      gate,
      /title: copy\.title[\s\S]*?return false;/,
      'the exhausted branch must return false before either route pushes',
    );
    assert.match(
      gate,
      /message: copy\.message/,
      'the dialog message must come from the localized catalog copy',
    );
    assert.match(
      gate,
      /onPrimary: \(\) => router\.push\('\/pro'\)/,
      'the dialog primary action must suggest the Pro paywall',
    );
  });

  await test('scan gate uses a fresh verdict fast path, awaiting DB only when needed', () => {
    const gate = readFileSync(
      join(root, 'src/features/home/hooks/useScanQuotaGate.ts'),
      'utf8',
    );
    const reconcilePos = gate.indexOf('reconcileEntitlementFromDB(');
    const quotaPos = gate.indexOf('computeQuotaState(');
    assert.ok(reconcilePos >= 0, 'the gate must still be able to reconcile from DB');
    assert.ok(
      quotaPos > reconcilePos,
      `computeQuotaState must run after the verdict is chosen (got ${reconcilePos}/${quotaPos})`,
    );
    assert.match(
      gate,
      /import \{[\s\S]*?getFastPathVerdict,[\s\S]*?reconcileEntitlementFromDB,?[\s\S]*?\} from '@\/features\/pro\/entitlement-reconcile';/,
      'the gate must import the synchronous verdict snapshot alongside reconciliation',
    );
    assert.match(
      gate,
      /const fastPath = userId \? getFastPathVerdict\(userId\) : null;/,
      'a fresh verdict must be read synchronously, before any network wait',
    );
    assert.match(
      gate,
      /const reconciledIsPro = fastPath[\s\S]*?\? fastPath\.isPro[\s\S]*?: userId[\s\S]*?\? await reconcileEntitlementFromDB\(userId,[^)]*\)[\s\S]*?: isPro;/,
      'a fresh verdict settles the tap; absent/stale verdicts or a pending revoke await a real DB read',
    );
    assert.match(
      gate,
      /if \(userId && fastPath\) \{[\s\S]*?void reconcileEntitlementFromDB\(userId,[^)]*\);[\s\S]*?\}/,
      'the background reconcile must refresh the verdict without blocking this tap',
    );
    assert.match(
      gate,
      /await reconcileEntitlementFromDB\(\s*userId,/,
      'the forced fresh check must be awaited, not fired and forgotten',
    );
    assert.doesNotMatch(
      gate,
      /reconcileEntitlementFromDB\(userId,\s*\(\)\s*=>\s*true/,
      'a fake always-current guard must never be passed — the session store must arbitrate',
    );
    assert.match(
      gate,
      /useSessionStore\.getState\(\)\.session\?\.user\.id === userId/,
      'the gate must pass a real session-based race guard from the auth store',
    );
    assert.match(
      gate,
      /computeQuotaState\(used, limit, reconciledIsPro\)/,
      'the reconciled flag (not the stale hook value) must drive quota state',
    );
    assert.match(
      gate,
      /if \(used === null && !reconciledIsPro && userId\)/,
      'the scan-usage refetch must also use the reconciled flag',
    );
    assert.match(
      gate,
      /if \(used !== null\)[\s\S]*?computeQuotaState\(/,
      'unknown scan-usage state must still never block',
    );
  });

  await test('scan gate memoizes the typed translate adapter on t', () => {
    const gate = readFileSync(
      join(root, 'src/features/home/hooks/useScanQuotaGate.ts'),
      'utf8',
    );
    assert.match(
      gate,
      /const translate = useCallback<QuotaDialogTranslator>\(\s*\(key, options\) =>[\s\S]*?t\(key, \{ defaultValue: key, \.\.\.options \}\),\s*\[t\],?\s*\)/,
      'the typed t() adapter must keep a stable identity until t changes',
    );
    assert.match(
      gate,
      /buildQuotaDialogCopy\(translate, state\.effectiveLimit\)/,
      'the memoized adapter must still be the one passed to the copy builder',
    );
  });

  await test('scan-usage refetch is bounded by the same 2.5s tap guard', () => {
    const gate = readFileSync(
      join(root, 'src/features/home/hooks/useScanQuotaGate.ts'),
      'utf8',
    );
    assert.match(
      gate,
      /import \{ withTimeout \} from '@\/lib\/with-timeout';/,
      'the gate must import the shared bounded-wait helper',
    );
    assert.match(
      gate,
      /SCAN_USAGE_REFETCH_TIMEOUT_MS = 2_500/,
      'the scan-usage refetch must use the same 2.5s bound as reconciliation',
    );
    assert.match(
      gate,
      /withTimeout\(\s*queryClient\.refetchQueries\(\{ queryKey: key \}\),\s*SCAN_USAGE_REFETCH_TIMEOUT_MS,\s*undefined,?\s*\)/,
      'a hung refetch must settle to cached data instead of blocking the tap',
    );
    const refetchPos = gate.indexOf('queryClient.refetchQueries(');
    const cacheReadPos = gate.indexOf('queryClient.getQueryData<');
    assert.ok(
      refetchPos >= 0 && cacheReadPos > refetchPos,
      'the value already in cache must be read after the bounded refetch settles',
    );
  });

  // The household card has TWO async inputs: the household/members read
  // (`useHousehold`) and the month-total read (`useHouseholdMonthTotal`).
  // The skeleton must own the footprint while EITHER is pending — otherwise
  // the card pops in fully formed when one read is cached and the other
  // lands. `householdLoading` is only true while the enabled query is
  // pending, so users without a household never see a phantom skeleton.
  await test('home household card skeletons both loading reads (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/(tabs)/index.tsx'), 'utf8');
    assert.match(
      src,
      /isLoading: householdLoading/,
      'the household info loading flag must be read from useHousehold',
    );
    assert.match(
      src,
      /\{household \|\| householdLoading \? \(/,
      'the card slot must also render while the household info is pending',
    );
    assert.match(
      src,
      /householdLoading \|\| feedLoading \? \([\s\S]*?<HouseholdCardSkeleton \/>/,
      'the skeleton must cover both the info read and the total read',
    );
  });

  // The run-rate trend badge must not overlap the "RITMO DEL MES" kicker
  // on narrow screens: it lives in its own top-right flow row instead of
  // floating absolutely over the content.
  await test('run-rate badge owns its own top-right row (source pin)', () => {
    const src = readFileSync(
      join(root, 'src/features/home/components/RunRateCard.tsx'),
      'utf8',
    );
    assert.match(
      src,
      /styles\.badgeRow/,
      'the badge must render inside the dedicated badge row',
    );
    assert.match(
      src,
      /badgeRow:\s*\{[\s\S]*?justifyContent: 'flex-end'/,
      'the badge row must right-align the badge',
    );
    assert.doesNotMatch(
      src,
      /position: 'absolute'/,
      'the badge must not float over the kicker',
    );
  });

  await test('store + item drill-down purchases carry the receipt unit (source pin)', () => {
    const src = readFileSync(
      join(root, 'src/features/home/hooks/useHomeFeed.ts'),
      'utf8',
    );
    const itemDetail = src.slice(
      src.indexOf('export function useItemDetail'),
      src.indexOf('export function useStoreDetail'),
    );
    const storeDetail = src.slice(src.indexOf('export function useStoreDetail'));
    assert.match(
      itemDetail,
      /currency: receipt\.currency \?\? null/,
      'useItemDetail must attach the source receipt unit to each purchase',
    );
    assert.match(
      storeDetail,
      /currency: receipt\.currency \?\? null/,
      'useStoreDetail must attach the source receipt unit to each purchase',
    );
  });

  await test('store drill-down rows render the row unit with viewer fallback (source pin)', () => {
    const src = readFileSync(
      join(root, 'src/app/stores/[name].tsx'),
      'utf8',
    );
    const hits =
      src.match(/formatCurrency\(purchase\.amount, purchase\.currency \?\? currency\)/g) ??
      [];
    assert.equal(
      hits.length,
      2,
      'both the a11y label and the visible amount must bind the row unit, got: ' +
        hits.length,
    );
  });

  await test('item drill-down rows render the row unit with viewer fallback (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/items/[name].tsx'), 'utf8');
    const hits =
      src.match(/formatCurrency\(purchase\.amount, purchase\.currency \?\? currency\)/g) ??
      [];
    assert.equal(
      hits.length,
      1,
      'the item purchase row must bind the receipt unit, got: ' + hits.length,
    );
  });

  await test('category drill-down item rows render the collapsed unit with viewer fallback (source pin)', () => {
    const src = readFileSync(
      join(root, 'src/app/categories/[key].tsx'),
      'utf8',
    );
    const hits =
      src.match(/formatCurrency\(item\.amount, item\.currency \?\? currency\)/g) ?? [];
    assert.equal(
      hits.length,
      1,
      'the category item row must bind the collapsed row unit, got: ' + hits.length,
    );
  });

  // ── themed-View background pin (structural, NOT a behavior test) ─────
  // `View` injects `backgroundColor: theme.background` ahead of caller
  // styles, so a themed View nested in a white Card paints a light-gray
  // rectangle unless it explicitly opts out. RN screen internals are
  // unreachable from this node harness: pin the SOURCE SHAPE only — all
  // three drill-downs must declare `transparent` on the total wrapper and
  // on the header's inner View. No rendering/layout behavior is asserted.
  await test('all three drill-downs opt themed Views out of the card background (themed-View background pin)', () => {
    const screens = [
      'src/app/categories/[key].tsx',
      'src/app/stores/[name].tsx',
      'src/app/items/[name].tsx',
    ];
    for (const screen of screens) {
      const src = readFileSync(join(root, screen), 'utf8');
      for (const style of ['totalAmounts', 'headerText']) {
        const block = new RegExp(`\\b${style}:\\s*\\{([^}]*)\\}`).exec(src);
        assert.ok(block, `${screen}: missing ${style} style block`);
        assert.match(
          block[1],
          /backgroundColor:\s*'transparent'/,
          `${screen} ${style}: themed View must opt out of the card background`,
        );
      }
    }
  });

  console.log('');
  if (failed > 0) {
    console.error(`[tests] ${failed} failed, ${passed} passed`);
    process.exitCode = 1;
  } else {
    console.log(`[tests] all ${passed} tests passed`);
  }
}

try {
  await run();
} catch (err) {
  console.error('[tests] harness crashed:', err);
  process.exitCode = 1;
} finally {
  rmSync(workdir, { recursive: true, force: true });
}
