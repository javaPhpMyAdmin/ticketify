#!/usr/bin/env node
/**
 * Node harness for the authenticated-only feature reads (data-access slice).
 *
 * Compiles the data-access seam (`src/lib/supabase/feature-access.ts`) and
 * the feature APIs (profile, budget, analytics, tickets) into a temp
 * directory with an isolated tsconfig that remaps `@/lib/supabase` to the
 * hand-written test double (scripts/test-stubs/supabase.ts), then asserts the
 * data-access spec boundaries. (The home-feed hooks module is compiled in a
 * second pass with `tsconfig.home-test.json` so `currentMonthKey` — the LOCAL
 * current month the budget spent query shares with analytics as its cache
 * key — can be asserted directly, its local counterpart to `utcYearMonth`.)
 *
 *   - authenticated profile / budget reads hit `profiles` (ok, missing-profile,
 *     unconfigured, error → user-safe message),
 *   - authenticated scan usage reads hit `scan_usage` (missing month row is a
 *     normal ok/null),
 *   - analytics reads call
 *     `rpc('monthly_category_totals', { p_year_month, p_household_id: null })`
 *     (the explicit null pins the grouped 2-arg overload) and a not-deployed
 *     RPC fails safe,
 *   - budget spent: the `monthly_purchases_total` RPC seam
 *     (`readMonthlyPurchasesTotal`) — the SUM of `purchases.total`
 *     (post-discount, what the user was actually charged), asserted via
 *     `__lastRpcCall` and the PGRST202 fails-safe path, plus the
 *     `readCategoryTotals` rows the analytics breakdown reads. (The hook
 *     itself is out of scope here: it
 *     imports react, so the harness cannot compile it; its cache-collision
 *     behavior is proven by a standalone TanStack probe.)
 *   - `saveReceipt` persists a confirmed draft via the single `save_receipt`
 *     transactional RPC: store resolution (reuse by name or create as the
 *     user's own row), category slug→id mapping, impulse flag, and the
 *     atomic cap check + purchases/purchase_items insert all live INSIDE
 *     the RPC. The failure branches are exercised through the double's rpc
 *     seam: empty store name and store resolution errors surface the
 *     user-safe message with no RPC call; an ok=false answer throws
 *     QuotaExceededError; a transport error (data:null/error) throws the
 *     user-safe message. On any failure an uploaded photo object is removed
 *     best-effort. The RPC payload asserts the resolved store id, the
 *     purchase fields, and each item row (slug→uuid, is_impulse,
 *     sort_order, no purchase_id). A successful save invalidates the
 *     scanUsage + shared monthlyTotals cache by USER PREFIX: the
 *     behavioral proof seeds the real TanStack client (the singleton the
 *     compiled api requires) with the current-UTC-month key and a
 *     different-month key, then asserts BOTH turn isInvalidated after the
 *     save while another user's entry stays untouched — the
 *     pinned-UTC-month invalidation this replaces could only ever hit one
 *     of them (the UTC/local month-boundary miss).
 *   - pure query layer: `utcYearMonth` + key factories (userId-scoped, shared
 *     year-month), `currentMonthKey` (the LOCAL current month — local
 *     counterpart of `utcYearMonth`, and the month the budget spent query's
 *     shared key is built on), and the throwing adapters (`toQueryData`
 *     ok/throw branches, `shouldRetry` definitive-vs-transient gating,
 *     `toQueryErrorMessage` copy mapping).
 *
 * The double is type-checked against the compiled production code, so a
 * signature drift between the app and its tests fails the typecheck here.
 *
 * Usage: pnpm test:features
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
const harnessConfig = join(__dirname, 'tsconfig.feature-test.json');
// Second compile pass (see `compile`): the home-feed hooks module holds the
// LOCAL current-month key the budget spent query shares with analytics.
const homeHarnessConfig = join(__dirname, 'tsconfig.home-test.json');

// Same module instance as the compiled `api.js` (which requires
// '@supabase/supabase-js'), so `instanceof FunctionsHttpError` works in the
// error-mapping tests below.
const supabaseJs = require('@supabase/supabase-js');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'feature-test-'));
const outDir = join(workdir, 'out');

const DRAFT = {
  store_name: 'Whole Foods Market',
  purchase_date: '2026-08-02',
  total: 42.18,
  payment_method: 'card',
  image_url: 'https://picsum.photos/seed/ticketify-test/800/1200',
  items: [],
};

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

/** Asserts `fn` throws a `FeatureQueryError` with the given kind. */
async function throwsFeatureQueryError(fn, kind) {
  try {
    await fn();
  } catch (err) {
    assert.ok(
      err instanceof adaptersMod.FeatureQueryError,
      `expected FeatureQueryError, got ${err && err.name}`,
    );
    assert.equal(err.kind, kind);
    return err;
  }
  assert.fail('expected a FeatureQueryError to be thrown');
}

/**
 * Mirrors the harness tsconfig's `paths` at runtime: tsc type-checks against
 * the remapped files but emits the ORIGINAL specifier, so plain node cannot
 * resolve `@/…` in the compiled CommonJS output. The hook rewrites exactly
 * those specifiers (and the native-bound `expo-file-system` module used by
 * the tickets api) to their compiled locations and passes everything else
 * (zustand, …) through untouched.
 */
function installRequireHook() {
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function rewrittenResolve(request, ...rest) {
    if (request === '@/lib/supabase') {
      request = join(outDir, 'scripts', 'test-stubs', 'supabase.js');
    } else if (request === '@/lib/supabase/storage-adapter') {
      // Only the home-feed pass (tsconfig.home-test) emits this stub; the
      // auth graph pulled in by `useHomeFeed.js` needs it in plain node.
      request = join(outDir, 'scripts', 'test-stubs', 'storage-adapter.js');
    } else if (request === 'expo-file-system') {
      request = join(outDir, 'scripts', 'test-stubs', 'expo-file-system.js');
    } else if (request === 'expo-localization') {
      // The sign-in graph reaches the device-currency adapter, the sole
      // getLocales() reader on the currency path (precedent:
      // test-i18n-init.mjs). Without this branch node tries to load the
      // real native module.
      request = join(outDir, 'scripts', 'test-stubs', 'expo-localization.js');
    } else if (request === 'react-native') {
      // Mirrors the auth harness: the real package cannot load in plain node
      // (flow syntax); `query-client.ts` only touches AppState + Platform.OS.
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
  // Second pass into the SAME output tree: the features tsconfig cannot
  // compile `useHomeFeed.ts` (react graph, no jsx), but the home-feed
  // harness config compiles it and its dependencies with the matching
  // stubs. The emitted modules are additive; files both configs compile
  // (e.g. query-keys, format, the supabase stub) emit identically.
  execFileSync(
    process.execPath,
    [tscBin, '-p', homeHarnessConfig, '--outDir', outDir],
    { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] },
  );
}

function load(mod) {
  return import(pathToFileURL(join(outDir, mod)).href);
}

/**
 * Real-looking URL + anon key: the double's `isSupabaseConfigured` derives
 * `true` from these, so reads reach the network seam.
 */
const CONFIGURED_URL = 'https://real-project.supabase.co';
const CONFIGURED_ANON_KEY = 'real-anon-key';

/** The `app.json` fallback values: the real derivation must reject them. */
const PLACEHOLDER_URL = 'https://YOUR-PROJECT.supabase.co';
const PLACEHOLDER_ANON_KEY = 'YOUR-ANON-KEY';

/** Resets the double (rows, RPCs, invoke results, file sources, call log). */
function resetAll() {
  stubMod.__resetSupabaseBehavior();
  stubMod.__setSupabaseConfigInputs(CONFIGURED_URL, CONFIGURED_ANON_KEY);
  expoFsMod.__resetFileSources();
}

let seamMod;
let stubMod;
let expoFsMod;
let profileMod;
let budgetMod;
let analyticsMod;
let ticketsMod;
let photoMod;
let keysMod;
let homeHooksMod;
let pictureSizeMod;
let cardMod;
let adaptersMod;
let configStatusMod;
let queryClientMod;

async function run() {
  console.log('\n[tests] compiling data-access modules…');
  await compile();
  // The app reads React Native's `__DEV__` global for dev-only behavior
  // (e.g. the home-feed dev error log); plain node has none. Declared for
  // tsc via test-stubs/globals.d.ts; defined here so the compiled modules
  // behave like a Release build.
  globalThis.__DEV__ = false;
  installRequireHook();
  console.log('[tests] loading compiled modules…');

  seamMod = await load('src/lib/supabase/feature-access.js');
  stubMod = await load('scripts/test-stubs/supabase.js');
  expoFsMod = await load('scripts/test-stubs/expo-file-system.js');
  profileMod = await load('src/features/profile/api.js');
  budgetMod = await load('src/features/budget/api.js');
  analyticsMod = await load('src/features/analytics/api.js');
  ticketsMod = await load('src/features/tickets/api.js');
  photoMod = await load('src/lib/supabase/receipt-photo.js');
  keysMod = await load('src/lib/query-keys.js');
  // From the home-feed pass: the LOCAL current-month key derivation the
  // budget spent query's shared cache key is built on.
  homeHooksMod = await load('src/features/home/hooks/useHomeFeed.js');
  adaptersMod = await load('src/lib/supabase/query-adapters.js');
  // The real pure derivation (no native deps): the double derives its
  // `isSupabaseConfigured` from this same function.
  configStatusMod = await load('src/lib/supabase/config-status.js');
  pictureSizeMod = await load('src/features/tickets/lib/picture-size.js');
  cardMod = await load('supabase/functions/parse-ticket/lib/card.js');
  // The REAL TanStack singleton the compiled tickets api requires — seeding
  // its cache and reading `isInvalidated` after a save proves the
  // invalidation behavior on the actual library, not a stub.
  queryClientMod = await load('src/lib/query-client.js');

  console.log('\n[tests] authenticated profile reads\n');

  await test('fetchProfile returns the profiles row for the signed-in user', async () => {
    resetAll();
    stubMod.__setTableRead('profiles', {
      rows: [
        {
          id: 'u1',
          full_name: 'Ana',
          avatar_url: null,
          monthly_budget: 900,
          currency: 'EUR',
          tier: 'free',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    const result = await profileMod.fetchProfile('u1');
    assert.equal(result.status, 'ok');
    assert.equal(result.data.id, 'u1');
    assert.equal(result.data.monthly_budget, 900);
  });

  await test('missing profiles row reports missing-profile (no crash)', async () => {
    resetAll();
    stubMod.__setTableRead('profiles', { rows: [] });
    const result = await profileMod.fetchProfile('u1');
    assert.equal(result.status, 'missing-profile');
  });

  await test('PostgREST error maps to a user-safe message, never raw text', async () => {
    resetAll();
    stubMod.__setTableRead('profiles', {
      error: { message: 'relation "profiles" does not exist', code: '42P01' },
    });
    const result = await profileMod.fetchProfile('u1');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
    assert.notEqual(result.message, 'relation "profiles" does not exist');
  });

  await test('unconfigured client reports unconfigured and skips the network', async () => {
    resetAll();
    // The double derives the flag through the real pure derivation: the
    // app.json placeholder URL disqualifies the configuration (same contract
    // the app runs at module load).
    stubMod.__setSupabaseConfigInputs(PLACEHOLDER_URL, CONFIGURED_ANON_KEY);
    const result = await profileMod.fetchProfile('u1');
    assert.equal(result.status, 'unconfigured');
    assert.equal(stubMod.__getCallLog().length, 0, 'no network when unconfigured');
  });

  await test('fetchScanUsage returns the user-month row', async () => {
    resetAll();
    stubMod.__setTableRead('scan_usage', {
      rows: [{ user_id: 'u1', year_month: '2026-08', scans_used: 3, scans_limit: 10 }],
    });
    const result = await profileMod.fetchScanUsage('u1', '2026-08');
    assert.equal(result.status, 'ok');
    assert.equal(result.data.scans_used, 3);
    assert.equal(result.data.scans_limit, 10);
  });

  await test('no scan_usage row for the month resolves to ok/null (normal)', async () => {
    resetAll();
    stubMod.__setTableRead('scan_usage', { rows: [] });
    const result = await profileMod.fetchScanUsage('u1', '2026-09');
    assert.equal(result.status, 'ok');
    assert.equal(result.data, null);
  });

  console.log('\n[tests] profile currency write\n');

  await test('setProfileCurrency writes profiles.currency for the signed-in user row', async () => {
    resetAll();
    // The write is verified through `.select('id')` (fail-closed 0-row
    // check), so arm the updated-row representation like updateReceipt does.
    stubMod.__setDeleteRead('profiles', [{ id: 'u1' }]);
    const result = await profileMod.setProfileCurrency('u1', 'USD');
    assert.equal(result.status, 'ok');
    // Payload seam: the exact columns written (not just "an update happened").
    assert.deepEqual(stubMod.__getUpdated('profiles'), { currency: 'USD' });
    // Target seam: the update chain filters on the user's own row id — a
    // bare table update would hit every profile row.
    const ops = stubMod.__getQueryCalls('profiles');
    assert.ok(
      ops.some((o) => o.op === 'eq' && o.column === 'id' && o.value === 'u1'),
      'update targets the user row via eq(id, userId)',
    );
    assert.ok(
      stubMod.__getCallLog().some((e) => e.kind === 'update' && e.table === 'profiles'),
      'update call logged on profiles',
    );
  });

  await test('setProfileCurrency canonicalizes the code to uppercase at the write boundary', async () => {
    resetAll();
    stubMod.__setDeleteRead('profiles', [{ id: 'u1' }]);
    const result = await profileMod.setProfileCurrency('u1', 'mxn');
    assert.equal(result.status, 'ok');
    // NFR-1: every code the app WRITES is uppercase ISO 4217. Case folding
    // stays display-side in formatCurrency, so canonicalizing here is the
    // single boundary that makes the invariant true for every future caller.
    assert.deepEqual(
      stubMod.__getUpdated('profiles'),
      { currency: 'MXN' },
      'a lowercase submitted code must be stored uppercase',
    );
  });

  await test('setProfileCurrency rejects out-of-catalog codes without touching the network', async () => {
    resetAll();
    // An out-of-catalog code must be rejected at the validation boundary with
    // the user-safe error and must never reach the network. XCG is deferred.
    stubMod.__setDeleteRead('profiles', [{ id: 'u1' }]);
    const result = await profileMod.setProfileCurrency('u1', 'XCG');
    assert.equal(result.status, 'error', 'out-of-catalog code is rejected');
    assert.equal(result.message, profileMod.WRITE_ERROR_MESSAGE);
    assert.equal(
      stubMod.__getCallLog().length,
      0,
      'no network when code is rejected',
    );
  });

  await test('setProfileCurrency surfaces a user-safe error on DB failure, never raw text', async () => {
    resetAll();
    stubMod.__failNextUpdate('profiles', {
      message: 'permission denied for table profiles',
      code: '42501',
    });
    const result = await profileMod.setProfileCurrency('u1', 'USD');
    assert.equal(result.status, 'error');
    assert.equal(result.message, profileMod.WRITE_ERROR_MESSAGE);
    assert.equal(result.message, 'No se pudo guardar el cambio. Inténtalo de nuevo.');
    assert.notEqual(result.message, 'permission denied for table profiles');
  });

  await test('setProfileCurrency fails closed when the update matches no rows', async () => {
    resetAll();
    // No write-read armed: `update().select('id')` resolves a 0-row result —
    // the missing-profiles-row case (nothing creates the row on signup).
    // The write must report an error, never a silent fake success.
    const result = await profileMod.setProfileCurrency('u1', 'USD');
    assert.equal(result.status, 'error');
    assert.equal(result.message, profileMod.WRITE_ERROR_MESSAGE);
  });

  await test('setProfileCurrency reports unconfigured without touching the network', async () => {
    resetAll();
    // The double derives the flag through the real pure derivation: the
    // app.json placeholder URL disqualifies the configuration (same contract
    // the app runs at module load).
    stubMod.__setSupabaseConfigInputs(PLACEHOLDER_URL, CONFIGURED_ANON_KEY);
    const result = await profileMod.setProfileCurrency('u1', 'USD');
    assert.equal(result.status, 'error');
    assert.equal(result.message, profileMod.WRITE_ERROR_MESSAGE);
    assert.equal(
      stubMod.__getCallLog().length,
      0,
      'no network when unconfigured',
    );
  });

  console.log('\n[tests] authenticated budget reads\n');

  await test('fetchMonthlyBudget reads profiles.monthly_budget and currency', async () => {
    resetAll();
    stubMod.__setTableRead('profiles', {
      rows: [{ monthly_budget: 900, currency: 'EUR' }],
    });
    const result = await budgetMod.fetchMonthlyBudget('u1');
    assert.equal(result.status, 'ok');
    assert.deepEqual(result.data, { amount: 900, currency: 'EUR' });
  });

  await test('missing profile row reports missing-profile for budget', async () => {
    resetAll();
    stubMod.__setTableRead('profiles', { rows: [] });
    const result = await budgetMod.fetchMonthlyBudget('u1');
    assert.equal(result.status, 'missing-profile');
  });

  console.log('\n[tests] authenticated analytics reads (ADR-7 RPC)\n');

  await test('category totals call the RPC with p_year_month and an explicit null p_household_id', async () => {
    resetAll();
    stubMod.__setRpcResult('monthly_category_totals', {
      rows: [
        {
          category_id: '1',
          category_name: 'Groceries',
          category_slug: 'groceries',
          total: 450,
          item_count: 24,
          percent_of_total: 0.5,
        },
      ],
    });
    const result = await analyticsMod.fetchCategoryBreakdown('2026-08');
    assert.equal(result.status, 'ok');
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].category_name, 'Groceries');
    assert.deepEqual(stubMod.__lastRpcCall(), {
      fn: 'monthly_category_totals',
      params: { p_year_month: '2026-08', p_household_id: null },
    });
  });

  await test('not-deployed RPC fails safe with a user-safe error (no crash)', async () => {
    resetAll();
    stubMod.__setRpcResult('monthly_category_totals', {
      error: {
        message: 'function monthly_category_totals(text) does not exist',
        code: 'PGRST202',
      },
    });
    const result = await analyticsMod.fetchMonthlyTotals('2026-08');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
  });

  await test('readCategoryTotals reaches the RPC with p_year_month + null household and its rows sum to the month total', async () => {
    resetAll();
    stubMod.__setRpcResult('monthly_category_totals', {
      rows: [
        {
          category_id: '1',
          category_name: 'Groceries',
          category_slug: 'groceries',
          total: 450,
          item_count: 24,
          percent_of_total: 0.79,
        },
        {
          category_id: '2',
          category_name: 'Snacks',
          category_slug: 'snacks',
          total: 120,
          item_count: 6,
          percent_of_total: 0.21,
        },
      ],
    });
    const result = await seamMod.readCategoryTotals('2026-08');
    assert.equal(result.status, 'ok');
    assert.deepEqual(stubMod.__lastRpcCall(), {
      fn: 'monthly_category_totals',
      params: { p_year_month: '2026-08', p_household_id: null },
    });
    assert.equal(
      result.data.reduce((acc, row) => acc + row.total, 0),
      570,
    );
  });

  await test('readCategoryTotals includes the NULL-category money: total covers every item and lands in the otros bucket (0009 regression)', async () => {
    resetAll();
    // Regression pin for the NULL category_id fix (0009): the hardened RPC
    // LEFT JOINs categories and COALESCEs `category_id IS NULL` items onto
    // the 'otros' row, so a month mixing N categorized items and M
    // NULL-category items returns an explicit 'otros' row holding the M
    // money. The budget spent must count EVERYTHING (N+M) — the pre-fix RPC
    // (INNER JOIN on categories) dropped the M items from the breakdown
    // entirely, understating spend. The stub arms exactly the rows the RPC
    // contract now returns for such a month.
    const normalItems = [
      {
        category_id: 'cat-lacteos',
        category_name: 'Lácteos',
        category_slug: 'lacteos',
        total: 3500,
        item_count: 20,
        percent_of_total: 0.64,
      },
      {
        category_id: 'cat-snacks',
        category_name: 'Snacks / Galletas',
        category_slug: 'snacks',
        total: 1200,
        item_count: 8,
        percent_of_total: 0.22,
      },
    ];
    // M = the NULL-category items' money, aggregated under 'otros' by the
    // RPC's COALESCE (category_id NULL → the fallback_otros row).
    const nullMoneyBucket = {
      category_id: 'cat-otros',
      category_name: 'Otros',
      category_slug: 'otros',
      total: 800,
      item_count: 3,
      percent_of_total: 0.14,
    };
    stubMod.__setRpcResult('monthly_category_totals', {
      rows: [...normalItems, nullMoneyBucket],
    });
    const result = await seamMod.readCategoryTotals('2026-08');
    assert.equal(result.status, 'ok');
    // 3500 + 1200 + 800: N + M — the 'otros' money is never dropped.
    assert.equal(
      result.data.reduce((acc, row) => acc + row.total, 0),
      5500,
    );
    const otros = result.data.find((row) => row.category_slug === 'otros');
    assert.ok(otros, 'NULL-category items land under the otros bucket');
    assert.equal(otros.total, 800, 'the M NULL items money sits in otros');
    assert.equal(otros.item_count, 3, 'every NULL-category item is counted');
  });

  await test('readCategoryTotals fails safe on a not-deployed RPC', async () => {
    resetAll();
    stubMod.__setRpcResult('monthly_category_totals', {
      error: {
        message: 'function monthly_category_totals(text) does not exist',
        code: 'PGRST202',
      },
    });
    const result = await seamMod.readCategoryTotals('2026-08');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
  });

  await test('readMonthlyPurchasesTotal (budget spent seam) pins the grouped overload with an explicit null household', async () => {
    resetAll();
    stubMod.__setRpcResult('monthly_purchases_total', {
      rows: [{ total: 301.45 }],
    });
    const result = await seamMod.readMonthlyPurchasesTotal('2026-08');
    assert.equal(result.status, 'ok');
    assert.deepEqual(stubMod.__lastRpcCall(), {
      fn: 'monthly_purchases_total',
      params: { p_year_month: '2026-08', p_household_id: null },
    });
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].total, 301.45);
  });

  await test('readMonthlyPurchasesTotal of an empty month is ok with an empty array (no fabricated zero)', async () => {
    resetAll();
    stubMod.__setRpcResult('monthly_purchases_total', { rows: [] });
    const result = await seamMod.readMonthlyPurchasesTotal('2026-08');
    assert.equal(result.status, 'ok');
    assert.deepEqual(result.data, []);
  });

  await test('readMonthlyPurchasesTotal fails safe on a not-deployed RPC (user-safe message)', async () => {
    resetAll();
    stubMod.__setRpcResult('monthly_purchases_total', {
      error: {
        message: 'function monthly_purchases_total(text) does not exist',
        code: 'PGRST202',
      },
    });
    const result = await seamMod.readMonthlyPurchasesTotal('2026-08');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
  });

  console.log('\n[tests] household invite codes (read-first reuse + RPC error mapping)\n');

  await test('generateInviteCode maps the 24h rate-limit error to actionable copy', async () => {
    resetAll();
    // A `raise exception` surfaces as P0001 with the exception text in
    // error.message — the seam must map it, never show the raw text.
    stubMod.__setRpcResult('generate_invite_code', {
      error: {
        message: 'too many active invite codes (max 3 per 24h)',
        code: 'P0001',
      },
    });
    const result = await seamMod.generateInviteCode('h-1');
    assert.equal(result.status, 'error');
    assert.match(result.message, /3 códigos activos/);
    assert.notEqual(result.message, 'too many active invite codes (max 3 per 24h)');
    assert.deepEqual(stubMod.__lastRpcCall(), {
      fn: 'generate_invite_code',
      params: { p_household_id: 'h-1' },
    });
  });

  await test('generateInviteCode maps the Pro-required error to actionable copy', async () => {
    resetAll();
    stubMod.__setRpcResult('generate_invite_code', {
      error: { message: 'Pro subscription required', code: 'P0001' },
    });
    const result = await seamMod.generateInviteCode('h-1');
    assert.equal(result.status, 'error');
    assert.match(result.message, /Pro/);
  });

  await test('generateInviteCode maps the owner-only error to actionable copy', async () => {
    resetAll();
    stubMod.__setRpcResult('generate_invite_code', {
      error: { message: 'only the owner can generate invite codes', code: 'P0001' },
    });
    const result = await seamMod.generateInviteCode('h-1');
    assert.equal(result.status, 'error');
    assert.match(result.message, /dueño del hogar/);
  });

  await test('generateInviteCode maps the household-full error to actionable copy', async () => {
    resetAll();
    stubMod.__setRpcResult('generate_invite_code', {
      error: { message: 'household is full (max 5 members)', code: 'P0001' },
    });
    const result = await seamMod.generateInviteCode('h-1');
    assert.equal(result.status, 'error');
    assert.match(result.message, /máximo 5 miembros/);
  });

  await test('generateInviteCode keeps the fixed fallback for unknown RPC errors', async () => {
    resetAll();
    stubMod.__setRpcResult('generate_invite_code', {
      error: { message: 'connection reset', code: 'PGRST300' },
    });
    const result = await seamMod.generateInviteCode('h-1');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
    assert.notEqual(result.message, 'connection reset');
  });

  await test('generateInviteCode keeps the fixed fallback for household-not-found', async () => {
    resetAll();
    stubMod.__setRpcResult('generate_invite_code', {
      error: { message: 'household not found', code: 'P0001' },
    });
    const result = await seamMod.generateInviteCode('h-1');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
  });

  await test('readActiveInviteCode returns the most recent unconsumed code row', async () => {
    resetAll();
    const codeRow = {
      id: 'ic-1',
      household_id: 'h-1',
      code: 'ABC123',
      created_by: 'u1',
      expires_at: '2026-09-08T00:00:00.000Z',
      consumed_by: null,
      consumed_at: null,
      created_at: '2026-09-05T00:00:00.000Z',
    };
    stubMod.__setTableRead('invite_codes', { rows: [codeRow] });
    const result = await seamMod.readActiveInviteCode('h-1');
    assert.equal(result.status, 'ok');
    assert.deepEqual(result.data, codeRow);
    // The reuse query is scoped to the household, filters unconsumed +
    // unexpired, and takes the most recent — the rate-limit-avoiding
    // contract the modal's read-first flow relies on.
    const ops = stubMod.__getQueryCalls('invite_codes');
    assert.ok(
      ops.some((o) => o.op === 'eq' && o.column === 'household_id' && o.value === 'h-1'),
      'read is scoped to the household (eq filter)',
    );
    assert.ok(
      ops.some((o) => o.op === 'is' && o.column === 'consumed_by' && o.value === null),
      'unconsumed codes only (is null on consumed_by)',
    );
    assert.ok(
      ops.some((o) => o.op === 'gt' && o.column === 'expires_at'),
      'unexpired codes only (gt on expires_at)',
    );
    const orderOp = ops.find((o) => o.op === 'order');
    assert.ok(
      orderOp && orderOp.column === 'created_at' && orderOp.opts?.ascending === false,
      'most recent first (order created_at desc)',
    );
    assert.ok(
      ops.some((o) => o.op === 'limit' && o.count === 1),
      'single code capped via limit(1)',
    );
  });

  await test('readActiveInviteCode resolves ok/null when no active code exists', async () => {
    resetAll();
    stubMod.__setTableRead('invite_codes', { rows: [] });
    const result = await seamMod.readActiveInviteCode('h-1');
    assert.equal(result.status, 'ok');
    assert.equal(result.data, null);
  });

  await test('readActiveInviteCode surfaces the user-safe message on read failure', async () => {
    resetAll();
    stubMod.__setTableRead('invite_codes', {
      error: { message: 'permission denied for table invite_codes', code: '42501' },
    });
    const result = await seamMod.readActiveInviteCode('h-1');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
    assert.notEqual(result.message, 'permission denied for table invite_codes');
  });

  console.log('\n[tests] household join (join_household RPC error mapping)\n');

  await test('joinHousehold maps the already-in-a-household error to actionable copy', async () => {
    resetAll();
    // A `raise exception` surfaces as P0001 with the exception text in
    // error.message — the seam must map it, never show the raw text. The
    // join copy is DIFFERENT from the create copy: the user is joining,
    // not creating, so the guidance must say "leave to join another".
    stubMod.__setRpcResult('join_household', {
      error: { message: 'already in a household', code: 'P0001' },
    });
    const result = await seamMod.joinHousehold('ABC123');
    assert.equal(result.status, 'error');
    assert.match(result.message, /primero tenés que salir del actual/);
    assert.doesNotMatch(result.message, /crear uno nuevo/);
    assert.notEqual(result.message, 'already in a household');
    assert.deepEqual(stubMod.__lastRpcCall(), {
      fn: 'join_household',
      params: { p_code: 'ABC123' },
    });
  });

  await test('joinHousehold maps the invalid-or-expired-code error to actionable copy', async () => {
    resetAll();
    stubMod.__setRpcResult('join_household', {
      error: { message: 'invalid or expired invite code', code: 'P0001' },
    });
    const result = await seamMod.joinHousehold('ABC123');
    assert.equal(result.status, 'error');
    assert.match(result.message, /El código es inválido o expiró/);
    assert.match(result.message, /Pedile un código nuevo/);
    assert.notEqual(result.message, 'invalid or expired invite code');
  });

  await test('joinHousehold maps the household-full error to actionable copy', async () => {
    resetAll();
    stubMod.__setRpcResult('join_household', {
      error: { message: 'household is full', code: 'P0001' },
    });
    const result = await seamMod.joinHousehold('ABC123');
    assert.equal(result.status, 'error');
    assert.match(result.message, /máximo 5 miembros/);
    assert.notEqual(result.message, 'household is full');
  });

  await test('joinHousehold keeps the fixed fallback for unknown RPC errors', async () => {
    resetAll();
    stubMod.__setRpcResult('join_household', {
      error: { message: 'connection reset', code: 'PGRST300' },
    });
    const result = await seamMod.joinHousehold('ABC123');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
    assert.notEqual(result.message, 'connection reset');
  });

  await test('joinHousehold reads the error from details when message is missing', async () => {
    resetAll();
    // Defensive read: some PostgREST surfaces surface `raise exception`
    // text under `details`; the seam must still map it.
    stubMod.__setRpcResult('join_household', {
      error: { code: 'P0001', details: 'invalid or expired invite code' },
    });
    const result = await seamMod.joinHousehold('ABC123');
    assert.equal(result.status, 'error');
    assert.match(result.message, /El código es inválido o expiró/);
  });

  await test('joinHousehold returns ok and calls the RPC with the code', async () => {
    resetAll();
    // The RPC is `returns uuid` (scalar): PostgREST resolves data as a bare
    // uuid string, NOT a row array. The stub resolves row arrays, so the
    // data payload shape here is meaningless — the success contract is
    // status ok + the correct RPC call, never the data shape.
    stubMod.__setRpcResult('join_household', {
      rows: [{ household_id: 'h-1' }],
    });
    const result = await seamMod.joinHousehold('ABC123');
    assert.equal(result.status, 'ok');
    assert.deepEqual(stubMod.__lastRpcCall(), {
      fn: 'join_household',
      params: { p_code: 'ABC123' },
    });
  });

  console.log('\n[tests] household members list (get_household_members RPC contract)\n');

  await test('readHouseholdMembers maps the RPC rows to flattened member objects (no nested profiles)', async () => {
    resetAll();
    // The `get_household_members` SECURITY DEFINER RPC (migration 0027)
    // returns each member row with the profile fields FLATTENED at top
    // level. The old direct query used `profiles!inner(...)`, but the
    // `profiles_select_own` RLS policy (auth.uid() = id) made every OTHER
    // member's profile invisible to the caller, so PostgREST dropped those
    // rows and the list only held the caller. This test pins the new
    // flattened wire shape the accessor maps into HouseholdMember.
    stubMod.__setRpcResult('get_household_members', {
      rows: [
        {
          household_id: 'h-1',
          user_id: 'u-owner',
          role: 'owner',
          joined_at: '2026-09-01T00:00:00.000Z',
          full_name: 'Ana',
          avatar_url: 'https://example.com/ana.jpg',
        },
        {
          household_id: 'h-1',
          user_id: 'u-2',
          role: 'member',
          joined_at: '2026-09-02T00:00:00.000Z',
          full_name: 'Bruno',
          avatar_url: 'https://example.com/bruno.jpg',
        },
      ],
    });
    const result = await seamMod.readHouseholdMembers('h-1');
    assert.equal(result.status, 'ok');
    assert.equal(result.data.length, 2);
    assert.deepEqual(result.data[0], {
      household_id: 'h-1',
      user_id: 'u-owner',
      role: 'owner',
      joined_at: '2026-09-01T00:00:00.000Z',
      full_name: 'Ana',
      avatar_url: 'https://example.com/ana.jpg',
    });
    // The accessor flattens the RPC columns at top level — it must never
    // resurrect the old `profiles` nested-embed shape the direct query
    // returned.
    assert.ok(
      !Object.prototype.hasOwnProperty.call(result.data[0], 'profiles'),
      'member rows carry no nested profiles embed',
    );
    // The RPC is the only data path: called with the household id arg.
    assert.deepEqual(stubMod.__lastRpcCall(), {
      fn: 'get_household_members',
      params: { p_household_id: 'h-1' },
    });
  });

  await test('readHouseholdMembers maps null profile fields to undefined', async () => {
    resetAll();
    // A member whose profile row has no avatar/full name (the denormalized
    // fields are nullable on the wire): the accessor must surface the
    // optional-member shape consumers expect (undefined, never null).
    stubMod.__setRpcResult('get_household_members', {
      rows: [
        {
          household_id: 'h-1',
          user_id: 'u-3',
          role: 'member',
          joined_at: '2026-09-03T00:00:00.000Z',
          full_name: null,
          avatar_url: null,
        },
      ],
    });
    const result = await seamMod.readHouseholdMembers('h-1');
    assert.equal(result.status, 'ok');
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].full_name, undefined);
    assert.equal(result.data[0].avatar_url, undefined);
  });

  await test('readHouseholdMembers fails safe on a not-deployed RPC (user-safe message)', async () => {
    resetAll();
    // The RPC is new (migration 0027): if it has not been deployed yet,
    // PostgREST answers PGRST202 — the read must surface the generic
    // user-safe message, never the raw function-name text.
    stubMod.__setRpcResult('get_household_members', {
      error: {
        message: 'function get_household_members(uuid) does not exist',
        code: 'PGRST202',
      },
    });
    const result = await seamMod.readHouseholdMembers('h-1');
    assert.equal(result.status, 'error');
    assert.equal(result.message, seamMod.READ_ERROR_MESSAGE());
    assert.notEqual(
      result.message,
      'function get_household_members(uuid) does not exist',
    );
  });

  console.log('\n[tests] pure query layer (keys + throwing adapters + config-status)\n');

  await test('utcYearMonth derives the shared UTC year-month with zero padding', async () => {
    assert.equal(keysMod.utcYearMonth(new Date(Date.UTC(2026, 7, 15))), '2026-08');
    assert.equal(keysMod.utcYearMonth(new Date(Date.UTC(2026, 0, 1))), '2026-01');
    assert.equal(keysMod.utcYearMonth(new Date(Date.UTC(2026, 11, 31))), '2026-12');
  });

  await test('currentMonthKey returns the LOCAL current month as YYYY-MM (the budget spent key source — a UTC slice would drift a month in UTC-x zones)', () => {
    // Local counterpart of the `utcYearMonth` test above: the derivation
    // reads the clock internally, so the expected value is computed from the
    // LOCAL parts of `new Date()` — never `getUTCMonth`, which is exactly
    // the drift the function exists to avoid (useBudget's spent query builds
    // its shared cache key on this LOCAL month).
    const local = new Date();
    const expected = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}`;
    assert.equal(homeHooksMod.currentMonthKey(), expected);
    assert.match(homeHooksMod.currentMonthKey(), /^\d{4}-\d{2}$/);
  });

  await test('query key factories are userId-scoped with the designed shapes', async () => {
    assert.deepEqual(keysMod.queryKeys.profile('u1'), ['profile', 'u1']);
    assert.deepEqual(keysMod.queryKeys.scanUsage('u1', '2026-08'), [
      'scan-usage',
      'u1',
      '2026-08',
    ]);
    assert.deepEqual(keysMod.queryKeys.budget('u1'), ['budget', 'u1']);
    assert.deepEqual(keysMod.queryKeys.monthlyTotals('u1', '2026-08'), [
      'analytics',
      'monthly-totals',
      'u1',
      '2026-08',
    ]);
    assert.deepEqual(keysMod.queryKeys.homeFeed('u1'), ['home', 'feed', 'u1']);
  });

  await test('two users never share a key (cross-user isolation)', async () => {
    assert.notDeepEqual(keysMod.queryKeys.profile('uA'), keysMod.queryKeys.profile('uB'));
    assert.notDeepEqual(keysMod.queryKeys.budget('uA'), keysMod.queryKeys.budget('uB'));
    assert.notDeepEqual(
      keysMod.queryKeys.monthlyTotals('uA', '2026-08'),
      keysMod.queryKeys.monthlyTotals('uB', '2026-08'),
    );
  });

  await test('scan-usage and analytics keys embed the same shared year-month', async () => {
    const ym = keysMod.utcYearMonth(new Date(Date.UTC(2026, 7, 15)));
    assert.equal(keysMod.queryKeys.scanUsage('u1', ym)[2], '2026-08');
    assert.equal(keysMod.queryKeys.monthlyTotals('u1', ym)[3], '2026-08');
    assert.equal(
      keysMod.queryKeys.scanUsage('u1', ym)[2],
      keysMod.queryKeys.monthlyTotals('u1', ym)[3],
    );
  });

  await test('toQueryData resolves ok data and treats ok-null as success', async () => {
    const data = { id: 'u1', monthly_budget: 900 };
    assert.equal(adaptersMod.toQueryData({ status: 'ok', data }), data);
    assert.equal(adaptersMod.toQueryData({ status: 'ok', data: null }), null);
  });

  await test('toQueryData throws missing-profile with the generic copy', async () => {
    const err = await throwsFeatureQueryError(
      () => adaptersMod.toQueryData({ status: 'missing-profile' }),
      'missing-profile',
    );
    assert.equal(err.message, seamMod.READ_ERROR_MESSAGE());
  });

  await test('toQueryData throws unconfigured with the generic copy', async () => {
    const err = await throwsFeatureQueryError(
      () => adaptersMod.toQueryData({ status: 'unconfigured' }),
      'unconfigured',
    );
    assert.equal(err.message, seamMod.READ_ERROR_MESSAGE());
  });

  await test('toQueryData throws error kind carrying the seam message', async () => {
    const err = await throwsFeatureQueryError(
      () => adaptersMod.toQueryData({ status: 'error', message: 'boom' }),
      'error',
    );
    assert.equal(err.message, 'boom');
  });

  await test('shouldRetry never retries definitive kinds', async () => {
    assert.equal(
      adaptersMod.shouldRetry(0, new adaptersMod.FeatureQueryError('missing-profile', 'x')),
      false,
    );
    assert.equal(
      adaptersMod.shouldRetry(3, new adaptersMod.FeatureQueryError('unconfigured', 'x')),
      false,
    );
  });

  await test('shouldRetry retries transient errors up to 2 failures', async () => {
    const err = new adaptersMod.FeatureQueryError('error', 'x');
    assert.equal(adaptersMod.shouldRetry(0, err), true);
    assert.equal(adaptersMod.shouldRetry(1, err), true);
    assert.equal(adaptersMod.shouldRetry(2, err), false);
  });

  await test('shouldRetry bounds unknown errors through the same gate', async () => {
    assert.equal(adaptersMod.shouldRetry(0, new Error('network down')), true);
    assert.equal(adaptersMod.shouldRetry(2, new Error('network down')), false);
  });

  await test('toQueryErrorMessage maps missing-profile to the dedicated copy', async () => {
    const msg = adaptersMod.toQueryErrorMessage(
      new adaptersMod.FeatureQueryError('missing-profile', 'x'),
    );
    assert.equal(msg, adaptersMod.MISSING_PROFILE_MESSAGE);
    assert.equal(
      msg,
      'Tu perfil aún no está configurado. Inténtalo de nuevo.',
    );
  });

  await test('toQueryErrorMessage carries the seam message for error kind', async () => {
    const msg = adaptersMod.toQueryErrorMessage(
      new adaptersMod.FeatureQueryError('error', seamMod.READ_ERROR_MESSAGE()),
    );
    assert.equal(msg, seamMod.READ_ERROR_MESSAGE());
  });

  await test('toQueryErrorMessage maps non-adapter errors to the generic copy', async () => {
    assert.equal(adaptersMod.toQueryErrorMessage(new Error('raw text')), seamMod.READ_ERROR_MESSAGE());
    assert.equal(adaptersMod.toQueryErrorMessage('not an error'), seamMod.READ_ERROR_MESSAGE());
  });

  await test('config-status: a missing URL disqualifies the configuration', async () => {
    assert.equal(
      configStatusMod.isSupabaseConfigured(undefined, CONFIGURED_ANON_KEY),
      false,
    );
  });

  await test('config-status: a missing anon key disqualifies the configuration', async () => {
    assert.equal(
      configStatusMod.isSupabaseConfigured(CONFIGURED_URL, undefined),
      false,
    );
  });

  await test('config-status: empty strings (the real module-load unconfigured state) disqualify', async () => {
    // The module falls back to `''` when env + app.json are both absent —
    // that is the most common unconfigured path at load time.
    assert.equal(configStatusMod.isSupabaseConfigured('', CONFIGURED_ANON_KEY), false);
    assert.equal(configStatusMod.isSupabaseConfigured(CONFIGURED_URL, ''), false);
    assert.equal(configStatusMod.isSupabaseConfigured('', ''), false);
  });

  await test('config-status: the app.json placeholder URL is rejected', async () => {
    assert.equal(
      configStatusMod.isSupabaseConfigured(PLACEHOLDER_URL, CONFIGURED_ANON_KEY),
      false,
    );
  });

  await test('config-status: the app.json placeholder anon key is rejected', async () => {
    assert.equal(
      configStatusMod.isSupabaseConfigured(CONFIGURED_URL, PLACEHOLDER_ANON_KEY),
      false,
    );
  });

  await test('config-status: the defensive placeholder marker is rejected', async () => {
    // The marker list also guards `'placeholder'` (e.g. the fallback client
    // domain `https://placeholder.supabase.co` and `placeholder-anon-key`).
    assert.equal(
      configStatusMod.isSupabaseConfigured('https://placeholder.supabase.co', CONFIGURED_ANON_KEY),
      false,
    );
    assert.equal(
      configStatusMod.isSupabaseConfigured(CONFIGURED_URL, 'placeholder-anon-key'),
      false,
    );
  });

  await test('config-status: real URL + anon key derive configured', async () => {
    assert.equal(
      configStatusMod.isSupabaseConfigured(CONFIGURED_URL, CONFIGURED_ANON_KEY),
      true,
    );
  });

  console.log('\n[tests] purchase write boundary\n');

  await test('saveReceipt calls the single save_receipt RPC with the resolved store + items payload (real mode)', async () => {
    resetAll();
    // No matching store row yet → the save creates the store as the user's
    // own row; categories arm the slug→id map. The purchases + purchase_items
    // inserts happen INSIDE the save_receipt RPC, so the client only issues
    // one rpc call — arm its success result.
    stubMod.__setTableRead('stores', { rows: [] });
    stubMod.__setTableRead('categories', {
      rows: [
        { id: 'cat-lacteos', slug: 'lacteos' },
        { id: 'cat-snacks', slug: 'snacks' },
      ],
    });
    stubMod.__setRpcResult('save_receipt', {
      rows: [
        {
          ok: true,
          purchase_id: 'purc-uuid',
          scans_used: 1,
          scans_limit: 15,
        },
      ],
    });
    const result = await ticketsMod.saveReceipt('u1', {
      ...DRAFT,
      items: [
        {
          temp_id: 't1',
          name: 'Leche',
          quantity: 1,
          unit_price: 3.5,
          total_price: 3.5,
          category_id: 'lacteos',
          is_impulse: false,
          ai_suggested_category_id: null,
        },
        {
          temp_id: 't2',
          name: 'Papas fritas',
          quantity: 2,
          unit_price: 2,
          total_price: 4,
          category_id: null,
          is_impulse: true,
          ai_suggested_category_id: 'snacks',
        },
      ],
    });
    assert.deepEqual(result, { id: 'purc-uuid' }, 'returns { id: purchase_id } on ok:true');
    const log = stubMod.__getCallLog();
    assert.ok(
      log.some((e) => e.kind === 'from' && e.table === 'stores'),
      'resolves/creates the store',
    );
    // The store the save created is resolved/inserted BEFORE the RPC; the
    // purchase + items writes now live inside save_receipt, so there is no
    // client-side insert on purchases / purchase_items.
    const rpcCall = stubMod.__lastRpcCall();
    assert.equal(rpcCall.fn, 'save_receipt');
    const params = rpcCall.params;
    const insertedStores = stubMod.__getInserted('stores');
    assert.equal(insertedStores.length, 1, 'store created as the user own row');
    assert.equal(insertedStores[0].user_id, 'u1');
    assert.equal(insertedStores[0].name, 'Whole Foods Market');
    assert.equal(
      params.p_store_id,
      insertedStores[0].id,
      'RPC receives the resolved/created store id',
    );
    assert.equal(params.p_purchase_date, '2026-08-02');
    assert.equal(params.p_total, 42.18);
    assert.equal(params.p_payment_method, 'card');
    assert.equal(
      params.p_image_url,
      'https://picsum.photos/seed/ticketify-test/800/1200',
    );
    // Item payload: each row carries name/quantity/unit_price/total_price/
    // category_id (slug resolved to uuid)/is_impulse/sort_order — and NO
    // purchase_id (the RPC provides it).
    assert.deepEqual(params.p_items, [
      {
        name: 'Leche',
        quantity: 1,
        unit_price: 3.5,
        total_price: 3.5,
        category_id: 'cat-lacteos',
        is_impulse: false,
        sort_order: 0,
      },
      {
        name: 'Papas fritas',
        quantity: 2,
        unit_price: 2,
        total_price: 4,
        category_id: 'cat-snacks',
        is_impulse: true,
        sort_order: 1,
      },
    ]);
    assert.ok(
      !params.p_items.some((i) => 'purchase_id' in i),
      'item payload never carries a purchase_id (the RPC provides it)',
    );
  });

  await test('saveReceipt falls back to the otros category when user pick AND AI suggestion are both absent', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [] });
    // The stub map carries the seeded 'otros' row (0001_initial_schema.sql
    // L226 seeds slug 'otros', kind 'need') — without it, the
    // `?? categoryIds['otros'] ?? null` fallback is never exercised. The
    // row shape matches the app's `select('id, slug')`, exactly like the
    // other stub categories.
    stubMod.__setTableRead('categories', {
      rows: [
        { id: 'cat-lacteos', slug: 'lacteos' },
        { id: 'cat-snacks', slug: 'snacks' },
        { id: 'cat-otros', slug: 'otros' },
      ],
    });
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: true, purchase_id: 'purc-uuid', scans_used: 1, scans_limit: 15 }],
    });
    const result = await ticketsMod.saveReceipt('u1', {
      ...DRAFT,
      items: [
        {
          temp_id: 't1',
          name: 'Leche',
          quantity: 1,
          unit_price: 3.5,
          total_price: 3.5,
          category_id: 'lacteos',
          is_impulse: false,
          ai_suggested_category_id: null,
        },
        {
          temp_id: 't2',
          name: 'Chicle',
          quantity: 1,
          unit_price: 1,
          total_price: 1,
          // The regression seam: NO user pick AND NO AI suggestion — the
          // slug-resolution chain ends at `categoryIds['otros'] ?? null`.
          category_id: null,
          is_impulse: false,
          ai_suggested_category_id: null,
        },
      ],
    });
    assert.ok(result.id.length > 0, 'save succeeded');
    const pItems = stubMod.__lastRpcCall().params.p_items;
    assert.equal(pItems[0].category_id, 'cat-lacteos');
    assert.equal(
      pItems[1].category_id,
      'cat-otros',
      'an unresolved slug (no user pick, no AI suggestion) passes the otros id — never NULL',
    );
    // Deterministic, user-scoped category map (0032): the fetch carries the
    // or-filter (global rows + the caller's own custom categories) and the
    // explicit sort_order,slug ordering, so neither another user's custom
    // slug nor arbitrary physical row order can displace 'otros'; the 500-row
    // cap sits well above the catalog size.
    assert.deepEqual(stubMod.__getQueryCalls('categories'), [
      { op: 'or', filter: 'user_id.is.null,user_id.eq.u1' },
      { op: 'order', column: 'sort_order,slug', opts: undefined },
      { op: 'limit', count: 500 },
    ]);
  });

  await test('saveReceipt invalidates monthly totals by user prefix: every month variant, own user only', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: true, purchase_id: 'purc-uuid', scans_used: 1, scans_limit: 15 }],
    });
    // Seed the shared monthlyTotals cache on the REAL TanStack client the
    // compiled api uses: the current UTC month (what the old pinned-UTC
    // invalidation hit) plus a DIFFERENT month (the local-month variant the
    // budget spent / analytics readers hold at the UTC/local boundary), and
    // another user's entry to prove the prefix stays user-scoped. A
    // pinned-month invalidation can only ever hit one of the two u1 keys;
    // the user-prefix invalidation must hit both and leave u2 alone.
    const qc = queryClientMod.queryClient;
    qc.getQueryCache().clear();
    const utcNow = new Date();
    const prevMonth = new Date(
      Date.UTC(utcNow.getUTCFullYear(), utcNow.getUTCMonth() - 1, 1),
    );
    const currentYm = keysMod.utcYearMonth(utcNow);
    const otherYm = keysMod.utcYearMonth(prevMonth);
    assert.notEqual(currentYm, otherYm, 'the two seeded months must differ');
    const keyCurrent = keysMod.queryKeys.monthlyTotals('u1', currentYm);
    const keyOther = keysMod.queryKeys.monthlyTotals('u1', otherYm);
    const keyOtherUser = keysMod.queryKeys.monthlyTotals('u2', currentYm);
    qc.setQueryData(keyCurrent, [{ category_id: '1', total: 10 }]);
    qc.setQueryData(keyOther, [{ category_id: '1', total: 20 }]);
    qc.setQueryData(keyOtherUser, [{ category_id: '1', total: 30 }]);

    const result = await ticketsMod.saveReceipt('u1', DRAFT);
    assert.ok(result.id.length > 0, 'save succeeded');

    const find = (key) => qc.getQueryCache().find({ queryKey: key });
    assert.equal(
      find(keyCurrent).state.isInvalidated,
      true,
      'current-month variant invalidated',
    );
    assert.equal(
      find(keyOther).state.isInvalidated,
      true,
      'different-month (local boundary) variant invalidated',
    );
    assert.equal(
      find(keyOtherUser).state.isInvalidated,
      false,
      'another user untouched — the prefix keeps the userId',
    );
  });

  await test('saveReceipt reuses an existing store by name', async () => {
    resetAll();
    stubMod.__setTableRead('stores', {
      rows: [{ id: 'store-global-1' }],
    });
    stubMod.__setTableRead('categories', { rows: [] });
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: true, purchase_id: 'purc-uuid', scans_used: 1, scans_limit: 15 }],
    });
    const result = await ticketsMod.saveReceipt('u1', DRAFT);
    assert.ok(result.id.length > 0);
    const log = stubMod.__getCallLog();
    const storeInserts = log.filter(
      (e) => e.kind === 'insert' && e.table === 'stores',
    );
    assert.equal(storeInserts.length, 0, 'store already exists — no insert');
    assert.equal(
      stubMod.__lastRpcCall().params.p_store_id,
      'store-global-1',
      'RPC receives the existing store id',
    );
  });

  await test('saveReceipt rejects an empty store name with the user-safe message, no writes', async () => {
    resetAll();
    await assert.rejects(
      () => ticketsMod.saveReceipt('u1', { ...DRAFT, store_name: '   ' }),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    assert.equal(
      stubMod.__getCallLog().length,
      0,
      'no backend interaction for an empty store name',
    );
  });

  await test('saveReceipt store insert failure surfaces the user-safe message, no purchase', async () => {
    resetAll();
    // No matching store row and the create fails: resolveStoreId yields null
    // and the save must stop before touching purchases.
    stubMod.__setTableRead('stores', { rows: [] });
    stubMod.__failNextInsert('stores');
    await assert.rejects(
      () => ticketsMod.saveReceipt('u1', DRAFT),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'from' && e.table === 'purchases'),
      'purchase never written',
    );
  });

  await test('saveReceipt RPC transport failure surfaces the user-safe message and removes the uploaded photo', async () => {
    resetAll();
    // `rows: null` arms the RPC to resolve `{ data: null, error }` — a
    // transport/DB failure, distinct from the ok=false quota answer.
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    stubMod.__setRpcResult('save_receipt', {
      error: { message: 'connection reset', code: 'PGRST300' },
    });
    await assert.rejects(
      () => ticketsMod.saveReceipt('u1', DRAFT),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.ok(
      log.some((e) => e.kind === 'rpc' && e.fn === 'save_receipt'),
      'save_receipt RPC was attempted',
    );
    assert.ok(
      !log.some((e) => e.kind === 'delete'),
      'no compensating rollback — the RPC is atomic',
    );
  });

  await test('saveReceipt ok=false throws QuotaExceededError and removes the uploaded photo', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [{ id: 'cat-a', slug: 'a' }] });
    expoFsMod.__setFileSource('file:///scan.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    // Hard cap: the RPC answers ok:false (the user is at/over the cap).
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: false, purchase_id: null, scans_used: 15, scans_limit: 15 }],
    });
    const draft = { ...DRAFT, image_url: 'file:///scan.jpg' };
    await assert.rejects(
      () => ticketsMod.saveReceipt('u1', draft),
      (err) => {
        assert.ok(
          err instanceof ticketsMod.QuotaExceededError,
          'cap rejection surfaces QuotaExceededError',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    const uploadCall = log.find((e) => e.kind === 'storage-upload');
    assert.ok(uploadCall, 'photo was uploaded before the cap answer');
    const removeCall = log.find((e) => e.kind === 'storage-remove');
    assert.ok(removeCall, 'cleanup attempted after the cap rejection');
    assert.deepEqual(
      removeCall.paths,
      [uploadCall.path],
      'cleanup targets exactly the object uploaded by this save',
    );
    assert.ok(
      !log.some((e) => e.kind === 'delete'),
      'no rollback — the RPC never inserted anything',
    );
  });

  await test('saveReceipt RPC transport failure removes the uploaded photo', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [{ id: 'cat-a', slug: 'a' }] });
    expoFsMod.__setFileSource('file:///scan.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    stubMod.__setRpcResult('save_receipt', {
      error: { message: 'connection reset', code: 'PGRST300' },
    });
    const draft = { ...DRAFT, image_url: 'file:///scan.jpg' };
    await assert.rejects(() => ticketsMod.saveReceipt('u1', draft), 'error');
    const log = stubMod.__getCallLog();
    const uploadCall = log.find((e) => e.kind === 'storage-upload');
    assert.ok(uploadCall, 'photo was uploaded before the RPC call');
    const removeCall = log.find((e) => e.kind === 'storage-remove');
    assert.ok(removeCall, 'cleanup attempted after the RPC failure');
    assert.deepEqual(
      removeCall.paths,
      [uploadCall.path],
      'cleanup targets exactly the uploaded object',
    );
  });

  await test('saveReceipt still surfaces the user-safe error when cleanup fails', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [{ id: 'cat-a', slug: 'a' }] });
    expoFsMod.__setFileSource('file:///scan.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    stubMod.__setRpcResult('save_receipt', {
      error: { message: 'connection reset', code: 'PGRST300' },
    });
    stubMod.__setStorageBehavior('receipts', {
      removeError: { message: 'cleanup denied', code: '403' },
    });
    const draft = { ...DRAFT, image_url: 'file:///scan.jpg' };
    await assert.rejects(
      () => ticketsMod.saveReceipt('u1', draft),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
          'cleanup failure must not mask the original save error',
        );
        return true;
      },
    );
  });

  await test('saveReceipt ok=false with no uploaded photo still throws QuotaExceededError', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: false, purchase_id: null, scans_used: 15, scans_limit: 15 }],
    });
    await assert.rejects(
      () => ticketsMod.saveReceipt('u1', DRAFT),
      (err) => {
        assert.ok(
          err instanceof ticketsMod.QuotaExceededError,
          'cap rejection surfaces QuotaExceededError even without an uploaded photo',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.equal(
      log.filter((e) => e.kind === 'storage-remove').length,
      0,
      'no upload → no cleanup attempt',
    );
  });

  console.log('\n[tests] edit/delete receipt flow\n');

  // Real user ids are uuids (auth.users.id): the storage photo ownership
  // guard (`isOwnedReceiptPath`) only passes uuid-shaped `userId/<object>`
  // paths, so the fixtures below use a uuid-shaped id, NOT the 'u1' shorthands
  // the rest of the harness uses for query-key/user-scope assertions.
  const USER_ID = '11111111-1111-4111-8111-111111111111';
  const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';

  // Pre-edit state armed for every updateReceipt test: updateReceipt now
  // captures the row + items via fetchPurchaseDetail BEFORE any write, so a
  // failed write can restore them (it never deletes the pre-existing receipt).
  const PRE_EDIT_PURCHASE = {
    id: 'p-1',
    store_id: 'store-1',
    total: 42.18,
    purchase_date: '2026-08-02',
    payment_method: 'card',
    image_url: `${USER_ID}/p-1.jpg`,
    status: 'confirmed',
    currency: 'CLP',
    stores: { name: 'Whole Foods Market' },
    purchase_items: [
      {
        id: 'item-old-1',
        name: 'Pan',
        quantity: 1,
        unit_price: 2.5,
        total_price: 2.5,
        category_id: 'cat-pan',
        is_impulse: false,
        sort_order: 0,
        categories: {
          id: 'cat-pan',
          slug: 'panaderia',
          name: 'Panadería',
          kind: 'grocery',
          icon: 'cart',
          color: '#ffffff',
          sort_order: 2,
        },
      },
    ],
  };

  await test('fetchPurchaseDetail loads the full row: store name + item categories', async () => {
    resetAll();
    stubMod.__setTableRead('purchases', {
      rows: [
        {
          id: 'p-1',
          store_id: 'store-1',
          total: 42.18,
          purchase_date: '2026-08-02',
          payment_method: 'card',
          image_url: 'u1/p-1.jpg',
          status: 'confirmed',
          is_manual: false,
          // PostgREST returns to-one embeds (single FK: purchases.store_id,
          // purchase_items.category_id) as JSON OBJECTS — not arrays.
          stores: { name: 'Whole Foods Market' },
          purchase_items: [
            {
              id: 'item-1',
              name: 'Leche',
              quantity: 1,
              unit_price: 3.5,
              total_price: 3.5,
              category_id: 'cat-lacteos',
              is_impulse: false,
              sort_order: 0,
              categories: {
                id: 'cat-lacteos',
                slug: 'lacteos',
                name: 'Lácteos',
                kind: 'grocery',
                icon: 'cart',
                color: '#ffffff',
                sort_order: 1,
              },
            },
            {
              id: 'item-2',
              name: 'Galletas',
              quantity: 2,
              unit_price: 1.25,
              total_price: 2.5,
              category_id: null,
              is_impulse: true,
              sort_order: 1,
              categories: null,
            },
          ],
        },
      ],
    });
    const purchase = await ticketsMod.fetchPurchaseDetail('u1', 'p-1');
    assert.equal(purchase.id, 'p-1');
    assert.equal(purchase.store_name, 'Whole Foods Market');
    assert.equal(purchase.items.length, 2);
    assert.equal(purchase.items[0].category?.slug, 'lacteos');
    assert.equal(purchase.items[1].category, null);
    assert.equal(purchase.status, 'confirmed');
    assert.equal(purchase.image_url, 'u1/p-1.jpg');
    assert.equal(purchase.is_manual, false, 'scanned origin survives the detail read');
    assert.equal(purchase.items[0].sort_order, 0);
    assert.equal(purchase.items[1].sort_order, 1);
    // The detail read is scoped to the edited purchase AND the session user
    // (defense in depth — RLS already scopes) and ordered by sort_order.
    const ops = stubMod.__getQueryCalls('purchases');
    assert.ok(
      ops.some((o) => o.op === 'eq' && o.column === 'id' && o.value === 'p-1'),
      'fetch is scoped with eq(id)',
    );
    assert.ok(
      ops.some((o) => o.op === 'eq' && o.column === 'user_id' && o.value === 'u1'),
      'fetch is scoped to the session user',
    );
    const orderOp = ops.find((o) => o.op === 'order');
    assert.ok(
      orderOp && orderOp.column === 'sort_order',
      'items are fetched in sort_order (edit round trips keep line order)',
    );
  });

  await test('fetchPurchaseDetail also handles array-shaped to-one embeds', async () => {
    resetAll();
    stubMod.__setTableRead('purchases', {
      rows: [
        {
          id: 'p-2',
          store_id: 'store-2',
          total: 7,
          purchase_date: '2026-08-04',
          payment_method: 'cash',
          image_url: null,
          status: 'confirmed',
          is_manual: true,
          // Some selects deliver the to-one embed as a ONE-ELEMENT ARRAY —
          // both shapes must map to the same object (firstOrSelf).
          stores: [{ name: 'Feria Vecinal' }],
          purchase_items: [
            {
              id: 'item-3',
              name: 'Tomates',
              quantity: 1,
              unit_price: 7,
              total_price: 7,
              category_id: 'cat-verduras',
              is_impulse: false,
              sort_order: 0,
              categories: [
                {
                  id: 'cat-verduras',
                  slug: 'verduras',
                  name: 'Verduras',
                  kind: 'grocery',
                  icon: 'cart',
                  color: '#ffffff',
                  sort_order: 3,
                },
              ],
            },
          ],
        },
      ],
    });
    const purchase = await ticketsMod.fetchPurchaseDetail('u1', 'p-2');
    assert.equal(purchase.store_name, 'Feria Vecinal');
    assert.equal(purchase.items[0].category?.slug, 'verduras');
    assert.equal(purchase.is_manual, true, 'manual origin survives the detail read');
  });

  console.log('\n[tests] receipt row unit — detail read + edit draft (REQ-8 s4)\n');

  await test('fetchPurchaseDetail surfaces the row currency; unit-less rows read null', async () => {
    resetAll();
    stubMod.__setTableRead('purchases', {
      rows: [
        {
          id: 'p-clp',
          store_id: 's1',
          total: 5000,
          purchase_date: '2026-08-02',
          payment_method: 'cash',
          image_url: null,
          status: 'confirmed',
          is_manual: false,
          currency: 'CLP',
          stores: { name: 'Feria' },
          purchase_items: [],
        },
      ],
    });
    const withUnit = await ticketsMod.fetchPurchaseDetail('u1', 'p-clp');
    assert.equal(withUnit.currency, 'CLP', 'the detail read must carry the row unit');
    // The stub resolves armed rows unfiltered (no eq-id narrowing), so the
    // legacy case gets its own arm.
    resetAll();
    stubMod.__setTableRead('purchases', {
      rows: [
        {
          // Legacy row written before the column existed: no currency field.
          id: 'p-legacy',
          store_id: 's1',
          total: 100,
          purchase_date: '2026-08-02',
          payment_method: 'cash',
          image_url: null,
          status: 'confirmed',
          is_manual: false,
          stores: { name: 'Feria' },
          purchase_items: [],
        },
      ],
    });
    const legacy = await ticketsMod.fetchPurchaseDetail('u1', 'p-legacy');
    assert.equal(
      legacy.currency,
      null,
      'a unit-less row reads null (viewer fallback), never undefined',
    );
    // The column must be REQUESTED, not just mapped: the stub returns armed
    // rows regardless of the select string, so pin the select at the source.
    const src = readFileSync(join(root, 'src/features/tickets/api.ts'), 'utf8');
    const sel = src.match(/\.select\(\s*`id, store_id,[^`]*purchase_date[^`]*`/);
    assert.ok(sel, 'fetchPurchaseDetail must keep its joined select');
    assert.ok(
      sel[0].includes('currency'),
      'the detail select must ask for the currency column',
    );
  });

  await test('purchaseToDraft preserves the purchase fields and maps category uuids to slugs', async () => {
    resetAll();
    const purchase = {
      id: 'p-1',
      store_id: 'store-1',
      store_name: 'Whole Foods Market',
      purchase_date: '2026-08-02',
      total: 42.18,
      payment_method: 'card',
      image_url: 'u1/p-1.jpg',
      status: 'confirmed',
      items: [
        {
          id: 'item-1',
          name: 'Leche',
          quantity: 1,
          unit_price: 3.5,
          total_price: 3.5,
          category_id: 'cat-lacteos',
          category: {
            id: 'cat-lacteos',
            slug: 'lacteos',
            name: 'Lácteos',
            kind: 'grocery',
            icon: 'cart',
            color: '#ffffff',
            sort_order: 1,
          },
          is_impulse: false,
          sort_order: 0,
        },
        {
          id: 'item-2',
          name: 'Galletas',
          quantity: 2,
          unit_price: 1.25,
          total_price: 2.5,
          category_id: null,
          category: null,
          is_impulse: true,
          sort_order: 1,
        },
      ],
    };
    const draft = ticketsMod.purchaseToDraft(purchase);
    assert.equal(draft.store_name, 'Whole Foods Market');
    assert.equal(draft.purchase_date, '2026-08-02');
    assert.equal(draft.total, 42.18);
    assert.equal(draft.payment_method, 'card');
    assert.equal(draft.image_url, 'u1/p-1.jpg');
    assert.equal(draft.items.length, 2);
    assert.equal(draft.items[0].category_id, 'lacteos', 'category uuid maps to its slug');
    assert.equal(draft.items[0].ai_suggested_category_id, null);
    assert.equal(draft.items[0].is_impulse, false);
    assert.equal(draft.items[1].category_id, null);
    assert.equal(draft.items[1].is_impulse, true);
    // Origin is SEALED to the insert path (migration 0029, D4): re-saving an
    // existing ticket must never flip its origin via purchaseToDraft.
    assert.ok(!('is_manual' in draft), 'purchaseToDraft never maps the origin flag (D4)');
    assert.equal(draft.items[0].name, 'Leche', 'line order is preserved');
    assert.equal(draft.items[1].name, 'Galletas', 'line order is preserved');
    assert.ok(draft.items[0].temp_id && draft.items[1].temp_id, 'fresh temp ids for the review list keys');
  });

  await test('purchaseToDraft seeds the draft unit from the row (edit-mode render, REQ-8 s4)', () => {
    const base = {
      id: 'p-1',
      store_id: 'store-1',
      store_name: 'Feria',
      purchase_date: '2026-08-02',
      total: 5000,
      payment_method: 'cash',
      image_url: null,
      status: 'confirmed',
      items: [],
    };
    const draft = ticketsMod.purchaseToDraft({ ...base, currency: 'CLP' });
    assert.equal(
      draft.currency,
      'CLP',
      'the edit draft must carry the row unit so edit-mode renders label correctly',
    );
    const legacy = ticketsMod.purchaseToDraft({
      ...base,
      currency: null,
    });
    assert.equal(
      legacy.currency,
      undefined,
      'a unit-less row seeds NO draft unit → viewer fallback on review',
    );
  });

  await test('fetchPurchaseDetail surfaces the user-safe load message when the row is missing', async () => {
    resetAll();
    await assert.rejects(
      () => ticketsMod.fetchPurchaseDetail('u1', 'missing'),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo cargar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
  });

  await test('updateReceipt updates the purchase in place and replaces its items', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', {
      rows: [{ id: 'cat-lacteos', slug: 'lacteos' }],
    });
    const draft = {
      store_name: 'Whole Foods Market',
      purchase_date: '2026-08-03',
      total: 9.5,
      payment_method: 'cash',
      image_url: `${USER_ID}/p-1.jpg`,
      items: [
        {
          temp_id: 't1',
          name: 'Leche',
          quantity: 1,
          unit_price: 3.5,
          total_price: 3.5,
          category_id: 'lacteos',
          is_impulse: false,
          ai_suggested_category_id: null,
        },
        {
          temp_id: 't2',
          name: 'Galletas',
          quantity: 2,
          unit_price: 3,
          total_price: 6,
          category_id: null,
          is_impulse: true,
          ai_suggested_category_id: null,
        },
      ],
    };
    const result = await ticketsMod.updateReceipt(USER_ID, 'p-1', draft);
    assert.equal(result.id, 'p-1');

    const updated = stubMod.__getUpdated('purchases');
    assert.equal(updated.store_id, 'store-global-1');
    assert.equal(updated.purchase_date, '2026-08-03');
    assert.equal(updated.total, 9.5);
    assert.equal(updated.payment_method, 'cash');
    assert.equal(updated.status, 'confirmed');
    assert.ok(
      !('is_manual' in updated),
      'the UPDATE payload never writes the origin flag (D1, migration 0029)',
    );
    assert.equal(
      updated.image_url,
      `${USER_ID}/p-1.jpg`,
      'an already-persisted storage path passes through — no re-upload',
    );

    const log = stubMod.__getCallLog();
    const itemDeletes = log.filter(
      (e) => e.kind === 'delete' && e.table === 'purchase_items',
    );
    assert.equal(
      itemDeletes.length,
      1,
      'items are replaced wholesale: delete first, then re-insert',
    );
    assert.ok(
      !log.some((e) => e.kind === 'storage-upload'),
      'storage paths are never re-uploaded',
    );

    const itemPayloads = stubMod.__getInserted('purchase_items');
    assert.equal(itemPayloads.length, 2);
    assert.equal(itemPayloads[0].category_id, 'cat-lacteos');
    assert.equal(itemPayloads[1].category_id, null);
    assert.equal(itemPayloads[0].sort_order, 0);
    assert.equal(itemPayloads[1].sort_order, 1);
    assert.equal(itemPayloads[1].is_impulse, true);
    assert.ok(
      itemPayloads.every((i) => i.purchase_id === 'p-1'),
      'item rows link back to the edited purchase',
    );
    const updateOps = stubMod.__getQueryCalls('purchases');
    assert.ok(
      updateOps.some(
        (o) => o.op === 'eq' && o.column === 'user_id' && o.value === USER_ID,
      ),
      'the row update is scoped to the session user',
    );
  });

  // ── money-integrity edit path (task 2.8, REQ-8 #6): the update payload
  // carries the unit — f8 parity CLIENT-side (this path is a direct
  // PostgREST PATCH: no update_receipt RPC exists, so there is no server
  // re-check to lean on). Relabel only; magnitudes ride the draft. ──────
  await test('updateReceipt persists an edit-mode unit relabel: normalized catalog code in the PATCH payload (REQ-8 #6)', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    const draft = { ...DRAFT, currency: ' uyu ' };
    const result = await ticketsMod.updateReceipt(USER_ID, 'p-1', draft);
    assert.equal(result.id, 'p-1');
    const updated = stubMod.__getUpdated('purchases');
    assert.equal(
      updated.currency,
      'UYU',
      'the payload must carry the unit normalized (trim + upper), f8 parity',
    );
    assert.equal(
      updated.total,
      42.18,
      'a relabel never rewrites magnitudes — amounts ride the draft unchanged',
    );
  });

  await test('updateReceipt stores no unit for an out-of-catalog edit value and never fails on it (f8 parity)', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    const draft = { ...DRAFT, currency: 'XYZ' };
    const result = await ticketsMod.updateReceipt(USER_ID, 'p-1', draft);
    assert.equal(
      result.id,
      'p-1',
      'an unknown code must not fail the edit (REQ-8 #6: never fails on the unit)',
    );
    const updated = stubMod.__getUpdated('purchases');
    assert.equal(
      updated.currency,
      null,
      'out-of-catalog → stored as no unit (viewer fallback), like the save path',
    );
  });

  await test('updateReceipt omits the currency key for a unit-less draft (stored unit untouched)', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    const draft = { ...DRAFT };
    await ticketsMod.updateReceipt(USER_ID, 'p-1', draft);
    const updated = stubMod.__getUpdated('purchases');
    assert.ok(
      !('currency' in updated),
      'a draft without a unit must leave the column out of the payload entirely — ' +
        'writing null here would wipe a legitimately stored unit on every ordinary edit',
    );
  });

  await test('updateReceipt uploads a device-local photo and persists the storage path', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    expoFsMod.__setFileSource('file:///edit.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    const draft = { ...DRAFT, image_url: 'file:///edit.jpg' };
    const result = await ticketsMod.updateReceipt(USER_ID, 'p-1', draft);
    assert.equal(result.id, 'p-1');
    const log = stubMod.__getCallLog();
    assert.ok(
      log.some((e) => e.kind === 'storage-upload'),
      'device-local photo is uploaded before the update',
    );
    const updated = stubMod.__getUpdated('purchases');
    assert.match(
      updated.image_url,
      new RegExp(`^${USER_ID}/.+\\.jpg$`),
      'persists the storage path under the user folder',
    );
  });

  await test('updateReceipt best-effort removes the previous photo when image_url changed', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] }); // image_url `${USER_ID}/p-1.jpg`
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    expoFsMod.__setFileSource('file:///new-photo.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    const draft = { ...DRAFT, image_url: 'file:///new-photo.jpg' };
    await ticketsMod.updateReceipt(USER_ID, 'p-1', draft);
    const log = stubMod.__getCallLog();
    const removeCall = log.find((e) => e.kind === 'storage-remove');
    assert.ok(removeCall, 'previous photo object is removed after the edit succeeds');
    assert.deepEqual(removeCall.paths, [`${USER_ID}/p-1.jpg`]);
    // The cleanup runs only AFTER the item write succeeded — a failed edit
    // restores the old photo reference instead.
    const insertIndex = log.findIndex(
      (e) => e.kind === 'insert' && e.table === 'purchase_items',
    );
    const removeIndex = log.findIndex((e) => e.kind === 'storage-remove');
    assert.ok(insertIndex < removeIndex, 'photo cleanup runs only after a successful update');
  });

  await test('updateReceipt item write failure RESTORES the original row + items (never deletes the receipt)', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    stubMod.__failNextInsert('purchase_items');
    const draft = {
      ...DRAFT,
      items: [
        {
          temp_id: 't1',
          name: 'Leche',
          quantity: 1,
          unit_price: 3.5,
          total_price: 3.5,
          category_id: 'lacteos',
          is_impulse: false,
          ai_suggested_category_id: null,
        },
      ],
    };
    await assert.rejects(
      () => ticketsMod.updateReceipt(USER_ID, 'p-1', draft),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'delete' && e.table === 'purchases'),
      'the pre-existing purchase is NEVER deleted on an edit failure',
    );
    // The restore update re-applies the ORIGINAL row fields (the draft
    // update had already applied before the item insert failed).
    const restored = stubMod.__getUpdated('purchases');
    assert.equal(restored.store_id, 'store-1');
    assert.equal(restored.purchase_date, '2026-08-02');
    assert.equal(restored.total, 42.18);
    assert.equal(restored.payment_method, 'card');
    assert.equal(restored.image_url, `${USER_ID}/p-1.jpg`);
    assert.equal(restored.status, 'confirmed');
    assert.equal(
      restored.currency,
      'CLP',
      'the rollback restores the ORIGINAL unit too — a failed edit must not ' +
        'leave a half-applied relabel behind while restoring every other field',
    );
    assert.ok(
      !('is_manual' in restored),
      'the restore UPDATE never writes the origin flag either (D1, migration 0029)',
    );
    // The original items are re-inserted with their ORIGINAL values (the
    // wholesale delete had already removed them).
    const restoredItems = stubMod.__getInserted('purchase_items');
    assert.equal(restoredItems.length, 1);
    assert.equal(restoredItems[0].name, 'Pan');
    assert.equal(restoredItems[0].category_id, 'cat-pan');
    assert.equal(restoredItems[0].sort_order, 0);
    assert.equal(restoredItems[0].is_impulse, false);
    assert.equal(restoredItems[0].purchase_id, 'p-1');
  });

  await test('updateReceipt surfaces the user-safe message when the purchase update fails', async () => {
    resetAll();
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    stubMod.__failNextUpdate('purchases');
    await assert.rejects(
      () => ticketsMod.updateReceipt(USER_ID, 'p-1', DRAFT),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    assert.equal(
      stubMod.__getInserted('purchase_items'),
      null,
      'no item writes when the update never persisted',
    );
  });

  await test('updateReceipt fails with the save message when the update matches no rows', async () => {
    resetAll();
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    // No delete-read armed: `update().select('id')` resolves a 0-row result
    // (an RLS miss or a row deleted mid-edit) — the edit must fail closed
    // like deleteReceipt does, and the pre-edit items must stay untouched.
    await assert.rejects(
      () => ticketsMod.updateReceipt(USER_ID, 'p-1', DRAFT),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'delete' && e.table === 'purchase_items'),
      'item rows are untouched when the update matches no rows',
    );
    assert.equal(
      stubMod.__getInserted('purchase_items'),
      null,
      'no item writes on a 0-row update',
    );
  });

  await test('updateReceipt fails with the load message when the purchase is missing', async () => {
    resetAll();
    // No purchases read armed: the pre-edit fetch resolves null (a miss) —
    // the edit must not proceed (and must not write anything).
    await assert.rejects(
      () => ticketsMod.updateReceipt(USER_ID, 'missing', DRAFT),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo cargar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.ok(!log.some((e) => e.kind === 'update'), 'no row update when the purchase does not exist');
    assert.ok(!log.some((e) => e.kind === 'insert'), 'no item writes when the purchase does not exist');
  });

  await test('updateReceipt invalidates the cached receipt feeds (monthly totals prefix, own user only)', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1' }]);
    stubMod.__setTableRead('purchases', { rows: [PRE_EDIT_PURCHASE] });
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [] });
    // Same shared-cache probe saveReceipt uses: BOTH month variants of the
    // monthlyTotals key must turn invalidated, another user's untouched.
    const qc = queryClientMod.queryClient;
    qc.getQueryCache().clear();
    const utcNow = new Date();
    const prevMonth = new Date(
      Date.UTC(utcNow.getUTCFullYear(), utcNow.getUTCMonth() - 1, 1),
    );
    const currentYm = keysMod.utcYearMonth(utcNow);
    const otherYm = keysMod.utcYearMonth(prevMonth);
    const keyCurrent = keysMod.queryKeys.monthlyTotals(USER_ID, currentYm);
    const keyOther = keysMod.queryKeys.monthlyTotals(USER_ID, otherYm);
    const keyOtherUser = keysMod.queryKeys.monthlyTotals('u2', currentYm);
    qc.setQueryData(keyCurrent, [{ category_id: '1', total: 10 }]);
    qc.setQueryData(keyOther, [{ category_id: '1', total: 20 }]);
    qc.setQueryData(keyOtherUser, [{ category_id: '1', total: 30 }]);
    // The home feed + budget spent keys must be invalidated too, and scan
    // usage must NOT (only a SAVE consumes a scan).
    const keyFeed = keysMod.queryKeys.homeFeed(USER_ID);
    const keyBudget = keysMod.queryKeys.budget(USER_ID);
    const keyScan = keysMod.queryKeys.scanUsage(USER_ID, currentYm);
    qc.setQueryData(keyFeed, []);
    qc.setQueryData(keyBudget, { budget: 100 });
    qc.setQueryData(keyScan, { scans_used: 1, scans_limit: 10 });
    // Item search reads the same rows: EVERY month/query variant must
    // refetch (an edit can rename or remove items).
    const keySearch = keysMod.queryKeys.itemSearch(USER_ID, currentYm, 'leche');
    const keySearchOtherMonth = keysMod.queryKeys.itemSearch(USER_ID, otherYm, 'pan');
    qc.setQueryData(keySearch, []);
    qc.setQueryData(keySearchOtherMonth, []);

    await ticketsMod.updateReceipt(USER_ID, 'p-1', DRAFT);

    const find = (key) => qc.getQueryCache().find({ queryKey: key });
    assert.equal(find(keyCurrent).state.isInvalidated, true);
    assert.equal(find(keyOther).state.isInvalidated, true);
    assert.equal(find(keyOtherUser).state.isInvalidated, false);
    // Home feed is NOT invalidated after an edit: the optimistic upsertReceiptRow
    // handles the local feed state. Invalidating the infinite query would refetch
    // from page 0 and collapse loaded pages (dipping snack/impulse totals).
    assert.equal(find(keyFeed).state.isInvalidated, false, 'home feed NOT refetched on edit');
    assert.equal(find(keyBudget).state.isInvalidated, true, 'budget spent refetches');
    assert.equal(find(keySearch).state.isInvalidated, true, 'item search refetches (any query)');
    assert.equal(
      find(keySearchOtherMonth).state.isInvalidated,
      true,
      'item search refetches for every month variant',
    );
    assert.equal(
      find(keyScan).state.isInvalidated,
      false,
      'scan usage untouched — an edit consumes no scan',
    );
  });

  await test('deleteReceipt removes the row first (fail-closed), then the storage photo', async () => {
    resetAll();
    // `delete().select('id, image_url')` returns the DELETED rows — the
    // stub mirrors that via the delete-read seam (unarmed = 0 rows).
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1', image_url: `${USER_ID}/p-1.jpg` }]);
    await ticketsMod.deleteReceipt(USER_ID, 'p-1');
    const log = stubMod.__getCallLog();
    const deleteIndex = log.findIndex(
      (e) => e.kind === 'delete' && e.table === 'purchases',
    );
    const removeCall = log.find((e) => e.kind === 'storage-remove');
    assert.ok(removeCall, 'storage photo removal attempted');
    assert.equal(removeCall.bucket, 'receipts');
    assert.deepEqual(removeCall.paths, [`${USER_ID}/p-1.jpg`]);
    const removeIndex = log.findIndex((e) => e.kind === 'storage-remove');
    assert.ok(
      deleteIndex < removeIndex,
      'the ROW is deleted before the photo is removed',
    );
    const deleteOps = stubMod.__getQueryCalls('purchases');
    assert.ok(
      deleteOps.some(
        (o) => o.op === 'eq' && o.column === 'id' && o.value === 'p-1',
      ),
      'row delete is scoped to the purchase id (eq filter)',
    );
    assert.ok(
      deleteOps.some(
        (o) => o.op === 'eq' && o.column === 'user_id' && o.value === USER_ID,
      ),
      'row delete is scoped to the session user',
    );
  });

  await test('deleteReceipt still deletes when the storage remove THROWS (rejected promise)', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1', image_url: `${USER_ID}/p-1.jpg` }]);
    // storage-js re-throws non-StorageError exceptions from handleOperation:
    // a network failure REJECTS the remove instead of returning {error}. The
    // delete must survive — the row is already gone, a retry would hit the
    // fail-closed 0-row check, and a skipped invalidation would leave a
    // ghost receipt in the store + feed caches.
    stubMod.__setStorageBehavior('receipts', { removeThrows: true });
    const qc = queryClientMod.queryClient;
    qc.getQueryCache().clear();
    const keyFeed = keysMod.queryKeys.homeFeed(USER_ID);
    qc.setQueryData(keyFeed, []);
    await ticketsMod.deleteReceipt(USER_ID, 'p-1');
    const log = stubMod.__getCallLog();
    assert.ok(log.some((e) => e.kind === 'storage-remove'), 'photo remove attempted');
    assert.ok(
      qc.getQueryCache().find({ queryKey: keyFeed }).state.isInvalidated,
      'feed still invalidated after a rejected remove',
    );
  });

  await test('deleteReceipt skips the storage remove for a remote photo', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [
      {
        id: 'p-1',
        image_url: 'https://picsum.photos/seed/ticketify-test/800/1200',
      },
    ]);
    await ticketsMod.deleteReceipt(USER_ID, 'p-1');
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'storage-remove'),
      'remote urls are not storage objects — no remove',
    );
    assert.ok(
      log.some((e) => e.kind === 'delete' && e.table === 'purchases'),
      'row is still deleted',
    );
  });

  await test('deleteReceipt never removes a storage object owned by another user', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [
      { id: 'p-1', image_url: `${OTHER_USER_ID}/p-1.jpg` },
    ]);
    await ticketsMod.deleteReceipt(USER_ID, 'p-1');
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'storage-remove'),
      'foreign object paths are never passed to storage.remove',
    );
    assert.ok(
      log.some((e) => e.kind === 'delete' && e.table === 'purchases'),
      'row is still deleted',
    );
  });

  await test('deleteReceipt fails closed when the delete matches no rows', async () => {
    resetAll();
    // No delete-read armed: the delete resolves a 0-row result (RLS miss or
    // already gone) — that must NOT be treated as success.
    await assert.rejects(
      () => ticketsMod.deleteReceipt(USER_ID, 'missing'),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo eliminar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'storage-remove'),
      'no photo remove on a 0-row delete',
    );
  });

  await test('deleteReceipt surfaces the user-safe message when the row delete fails', async () => {
    resetAll();
    stubMod.__failNextDelete('purchases', { message: 'permission denied', code: '42501' });
    await assert.rejects(
      () => ticketsMod.deleteReceipt(USER_ID, 'p-1'),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo eliminar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'storage-remove'),
      'no photo remove when the row delete failed',
    );
  });

  await test('deleteReceipt invalidates the cached receipt feeds', async () => {
    resetAll();
    stubMod.__setDeleteRead('purchases', [{ id: 'p-1', image_url: null }]);
    const qc = queryClientMod.queryClient;
    qc.getQueryCache().clear();
    const keyFeed = keysMod.queryKeys.homeFeed(USER_ID);
    const keyBudget = keysMod.queryKeys.budget(USER_ID);
    const keySearch = keysMod.queryKeys.itemSearch(USER_ID, '2026-08', 'leche');
    qc.setQueryData(keyFeed, []);
    qc.setQueryData(keyBudget, { budget: 100 });
    qc.setQueryData(keySearch, []);
    await ticketsMod.deleteReceipt(USER_ID, 'p-1');
    const find = (key) => qc.getQueryCache().find({ queryKey: key });
    assert.equal(find(keyFeed).state.isInvalidated, true, 'home feed refetches');
    assert.equal(find(keyBudget).state.isInvalidated, true, 'budget spent refetches');
    assert.equal(
      find(keySearch).state.isInvalidated,
      true,
      'item search refetches — a delete removes items from results',
    );
  });

  // ── money-integrity slice B (2.6): the receipt detail screen renders
  // THIS receipt's unit with the profile currency as fallback (REQ-8 s4).
  // RN screen internals are unreachable from a node harness, so the
  // binding is pinned at the source.
  console.log('\n[tests] receipt detail unit binding (REQ-8 s4)\n');

  await test('receipt detail maps the row unit onto the rendered feed row (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/receipts/[id].tsx'), 'utf8');
    assert.match(
      src,
      /currency: p\.currency/,
      'purchaseToFeedRow must carry the detail read unit onto the rendered row',
    );
    const hits =
      src.match(
        /formatCurrency\((?:receipt\.total|entry\.amount|item\.amount), receipt\.currency \?\? currency\)/g,
      ) ?? [];
    assert.equal(
      hits.length,
      3,
      'total, category-entry and item rows must all bind receipt.currency with the profile fallback, got: ' +
        hits.length,
    );
    assert.match(
      src,
      /<ReceiptCategoryItemsModal[\s\S]*?currency=\{receipt\.currency \?\? currency\}/,
      'the category sheet must receive the receipt unit, not the bare profile',
    );
  });

  await test('receipt detail renders item unit price via t(receipts:itemUnitPrice) with formatCurrency (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/receipts/[id].tsx'), 'utf8');
    assert.ok(src.includes("t('receipts:itemUnitPrice'"), 'must call t with receipts:itemUnitPrice');
    assert.ok(
      /formatCurrency\(item\.unit_price,\s*receipt\.currency \?\? currency\)/.test(src),
      'must format unit_price with the receipt currency',
    );
    assert.ok(
      /receipt\.currency \?\? currency/.test(src),
      'must bind the receipt currency (receipt.currency ?? currency)',
    );
    assert.ok(
      /unitText !== amountText/.test(src),
      'unit-price visibility must compare the formatted strings (unitText !== amountText)',
    );
    // A value edit dropping the placeholder would render the label with no price.
    for (const loc of ['en', 'es-419', 'pt-BR']) {
      const catalog = JSON.parse(
        readFileSync(join(root, `src/i18n/locales/${loc}/receipts.json`), 'utf8'),
      );
      assert.ok(
        catalog.itemUnitPrice.includes('{{price}}'),
        `${loc}/receipts.json:itemUnitPrice must include the {{price}} placeholder`,
      );
    }
  });

  await test('receipt detail renders the per-item price delta chip via t(receipts:itemPriceDelta*) (source pin)', () => {
    const src = readFileSync(join(root, 'src/app/receipts/[id].tsx'), 'utf8');
    assert.ok(
      src.includes("t('receipts:itemPriceDeltaUp'"),
      'must call t with receipts:itemPriceDeltaUp for the up chip',
    );
    assert.ok(
      src.includes("t('receipts:itemPriceDeltaDown'"),
      'must call t with receipts:itemPriceDeltaDown for the down chip',
    );
    assert.ok(
      /delta != null/.test(src),
      'the chip must be gated on a real delta (delta != null)',
    );
    assert.ok(
      /computeItemPriceDeltas\(/.test(src),
      'the screen must call computeItemPriceDeltas',
    );
    assert.ok(
      /feed\.currency \?\? currency/.test(src),
      'the delta memo must bind the receipt unit (feed.currency ?? currency) — never the bare profile currency',
    );
    for (const loc of ['en', 'es-419', 'pt-BR']) {
      const catalog = JSON.parse(
        readFileSync(join(root, `src/i18n/locales/${loc}/receipts.json`), 'utf8'),
      );
      assert.ok(
        catalog.itemPriceDeltaUp.includes('{{value}}'),
        `${loc}/receipts.json:itemPriceDeltaUp must include the {{value}} placeholder`,
      );
      assert.ok(
        catalog.itemPriceDeltaDown.includes('{{value}}'),
        `${loc}/receipts.json:itemPriceDeltaDown must include the {{value}} placeholder`,
      );
    }
  });

  await test('receipt photo zoom uses a shared value — no plain ref captured by the pinch worklet', () => {
    const src = readFileSync(join(root, 'src/app/receipts/[id].tsx'), 'utf8');
    assert.ok(
      /const photoScaleLogical = useSharedValue\(1\);/.test(src),
      'photoScaleLogical must be a Reanimated shared value, readable/writable inside the pinch worklet',
    );
    assert.ok(
      !/const photoScaleLogical = useRef\(/.test(src),
      'a plain useRef captured by the worklet would be frozen in dev; JS writes to it are silently discarded',
    );
    assert.ok(
      !/photoScaleLogical\.current/.test(src),
      'no photoScaleLogical.current anywhere — every read/write must go through .value',
    );
  });

  await test('receipt zoom handlers all read/write the shared value (.value)', () => {
    const src = readFileSync(join(root, 'src/app/receipts/[id].tsx'), 'utf8');
    assert.ok(
      /photoScaleLogical\.value = 1;/.test(src),
      'resetPhotoZoom must assign .value',
    );
    assert.ok(
      /photoScaleLogical\.value = clamped;/.test(src),
      'the pinch worklet must assign .value to the clamped scale',
    );
    assert.equal(
      (src.match(/photoScaleLogical\.value > 1/g) ?? []).length,
      2,
      'both the hardware-back handler and the photo backdrop handler must read .value > 1',
    );
  });

  await test('DialogHost exit guard reads a shared value, not a captured ref', () => {
    const src = readFileSync(
      join(root, 'src/components/atoms/Dialog/DialogHost.tsx'),
      'utf8',
    );
    assert.ok(
      /const visibleValue = useSharedValue\(false\);/.test(src),
      'visibleValue must be a Reanimated shared value initialized to false',
    );
    const guard = src.match(/if \(finished && ![^\n]+\) \{/)?.[0] ?? '';
    assert.ok(
      /if \(finished && !visibleValue\.value\) \{/.test(guard),
      'the exit worklet guard must read visibleValue.value',
    );
    assert.ok(
      !/\bvisibleRef\b/.test(src) && !/\.current/.test(guard),
      'no visibleRef / .current pattern may remain for that guard',
    );
  });

    await test('ReceiptCategoryItemsModal renders ONLY its currency prop (never the profile itself)', () => {
    const src = readFileSync(
      join(root, 'src/features/receipts/components/ReceiptCategoryItemsModal.tsx'),
      'utf8',
    );
    const hits = src.match(/formatCurrency\([^,]+, currency\)/g) ?? [];
    assert.equal(
      hits.length,
      2,
      'item rows and the pinned total must both read the currency prop, got: ' +
        hits.length,
    );
    assert.ok(
      !src.includes('useSettingsStore'),
      'the sheet must not read the profile currency — its caller binds the row unit',
    );
  });

  console.log('\n[tests] delete-account edge envelope invariants (PR4 WU-4.3)\n');

  // The PR2 delete-account edge function emits a 4-code envelope and the
  // PR3 feature-access wrapper consumes it. This section pins the SHAPE
  // (the field names + types the wire carries) and the SET of codes —
  // any drift on either side would crash the wrapper's narrow or render
  // the typed envelope unreadable. The companion test-delete-account.mjs
  // harness covers the wrapper's full mapping + the cleanup chain; here
  // we keep the invariant pins in this single harness so a regression
  // on the wire contract shows up alongside the data-access failures.

  await test('deleteAccount accepts the PR2 envelope shape with all 4 known error codes', async () => {
    resetAll();
    // The 4 codes the edge function emits. Each one must surface intact
    // through the wrapper — if the wrapper ever narrows against a stale
    // union, the typed code gets demoted to 'internal' and the screen
    // loses the actionable localized copy. The pin asserts the codes
    // round-trip verbatim, not the Spanish message — the wrapper never
    // surfaces server-supplied text (anti-enumeration), but the code
    // identity is the screen's routing key.
    const KNOWN_CODES = [
      'unauthenticated',
      'household_owner_with_members',
      'revenuecat_revoke_failed',
      'internal',
    ];
    for (const code of KNOWN_CODES) {
      stubMod.__setFunctionInvoke('delete-account', {
        data: { ok: false, error: code },
        error: null,
      });
      const result = await seamMod.deleteAccount();
      assert.equal(result.status, 'error');
      assert.equal(result.code, code, `code round-trips: ${code}`);
      assert.equal(
        result.message,
        '',
        'server-sourced message never surfaces (anti-enumeration)',
      );
    }
  });

  await test('deleteAccount accepts the envelope fields the edge function carries', async () => {
    resetAll();
    // Wire-shape contract: every field the edge function emits MUST be
    // tolerated by the wrapper. A drift on any of these field names would
    // crash the destructuring cast inside the wrapper. The test arms
    // each field independently and asserts the wrapper returns a usable
    // result (never throws).
    const FIELD_PROBES = [
      { name: 'already_deleted: true (idempotent)', data: { ok: true, already_deleted: true } },
      { name: 'already_deleted: false (explicit)', data: { ok: true, already_deleted: false } },
      { name: 'error + message body', data: { ok: false, error: 'revenuecat_revoke_failed', message: '…' } },
      { name: 'ok: true + error (legacy drift)', data: { ok: true, error: 'unknown_drift' } },
      { name: 'ok: false without error code', data: { ok: false } },
      { name: 'ok: true with null already_deleted', data: { ok: true, already_deleted: null } },
    ];
    for (const probe of FIELD_PROBES) {
      stubMod.__setFunctionInvoke('delete-account', {
        data: probe.data,
        error: null,
      });
      const result = await seamMod.deleteAccount();
      assert.ok(result, `${probe.name}: wrapper returned a value`);
      assert.ok(
        result.status === 'ok' || result.status === 'error',
        `${probe.name}: status is 'ok' or 'error'`,
      );
    }
  });

  await test('deleteAccount envelope omits alreadyDeleted when the edge did not set it', async () => {
    resetAll();
    // The spec's success shape is `{ status: 'ok' }` with alreadyDeleted
    // omitted (undefined) on a first-time delete. An envelope that leaks
    // `alreadyDeleted: false` would mislead downstream JSON comparisons
    // or test snapshots — the wrapper must omit the field when the edge
    // did not set it.
    stubMod.__setFunctionInvoke('delete-account', {
      data: { ok: true },
      error: null,
    });
    const result = await seamMod.deleteAccount();
    assert.equal(result.status, 'ok');
    assert.equal(
      result.alreadyDeleted,
      undefined,
      'alreadyDeleted is omitted on a first-time delete',
    );
  });

  await test('deleteAccount envelope carries the 4-code enum in the union signature', async () => {
    // The TypeScript union `DeleteAccountErrorCode` is erased at runtime,
    // so we cannot introspect it directly. Instead, the contract is pinned
    // by the WRAPPER's defensive narrow: a 5th (unknown) code must be
    // demoted to 'internal' (the wrapper's documented fallback), and all
    // 4 known codes must round-trip verbatim. Together these pins prove
    // the wrapper's narrow list is exactly the 4-code union.
    resetAll();
    stubMod.__setFunctionInvoke('delete-account', {
      data: { ok: false, error: 'not_a_real_code_xyz' },
      error: null,
    });
    const result = await seamMod.deleteAccount();
    assert.equal(result.status, 'error');
    assert.equal(
      result.code,
      'internal',
      'unknown server codes demote to internal (defensive narrow)',
    );
  });

  await test('deleteAccount never touches the storage endpoint directly', async () => {
    // Storage-scope invariant (WU-4.3): the wrapper MUST route the object
    // sweep exclusively through the edge function — it is the single
    // destructive authority. A future refactor that adds a direct
    // `storage.remove` / `storage-upload` / `storage-signed` call would
    // bypass the audit-signal RPC and the owner gate; this pin catches it.
    // Mirrors the `deleteReceipt` foreign-object guard above.
    resetAll();
    stubMod.__setFunctionInvoke('delete-account', {
      data: { ok: true },
      error: null,
    });
    const result = await seamMod.deleteAccount();
    assert.equal(result.status, 'ok');
    const log = stubMod.__getCallLog();
    assert.ok(
      !log.some((e) => e.kind === 'storage-remove'),
      'storage objects are never removed by the direct client',
    );
    assert.ok(
      !log.some((e) => e.kind === 'storage-upload'),
      'storage objects are never uploaded by the direct client',
    );
    assert.ok(
      !log.some((e) => e.kind === 'storage-signed'),
      'storage signed URLs are never requested by the direct client',
    );
  });

  console.log('\n[tests] receipt photo storage\n');

  await test('uploadToStorage uploads the local image and returns the object path', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///scan.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    const result = await ticketsMod.uploadToStorage('u1', 'file:///scan.jpg');
    assert.match(result.path, /^u1\/.+\.jpg$/, 'path is scoped under the user');
    const uploadCall = stubMod.__getCallLog().find(
      (e) => e.kind === 'storage-upload',
    );
    assert.ok(uploadCall, 'storage upload was attempted');
    assert.equal(uploadCall.bucket, 'receipts');
    assert.equal(uploadCall.path, result.path);
    assert.equal(uploadCall.contentType, 'image/jpeg');
  });

  await test('uploadToStorage failure surfaces the user-safe message, no partial path', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///scan.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    stubMod.__setStorageBehavior('receipts', {
      uploadError: { message: 'storage denied', code: '403' },
    });
    await assert.rejects(
      () => ticketsMod.uploadToStorage('u1', 'file:///scan.jpg'),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
  });

  await test('uploadToStorage is gated on configured supabase', async () => {
    resetAll();
    stubMod.__setSupabaseConfigInputs(PLACEHOLDER_URL, CONFIGURED_ANON_KEY);
    await assert.rejects(
      () => ticketsMod.uploadToStorage('u1', 'file:///scan.jpg'),
      (err) => {
        assert.equal(
          err.message,
          'No se pudo guardar el ticket. Inténtalo de nuevo.',
        );
        return true;
      },
    );
    assert.equal(
      stubMod.__getCallLog().filter((e) => e.kind === 'storage-upload').length,
      0,
      'no upload attempt when unconfigured',
    );
  });

  await test('saveReceipt uploads a local draft image and passes the storage path to the RPC', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [{ id: 'cat-a', slug: 'a' }] });
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: true, purchase_id: 'purc-uuid', scans_used: 1, scans_limit: 15 }],
    });
    expoFsMod.__setFileSource('file:///scan.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    const draft = {
      ...DRAFT,
      image_url: 'file:///scan.jpg',
    };
    const saved = await ticketsMod.saveReceipt('u1', draft);
    assert.ok(saved && saved.id, 'purchase persisted');
    const rpcParams = stubMod.__lastRpcCall().params;
    assert.match(
      rpcParams.p_image_url,
      /^u1\/.+\.jpg$/,
      'p_image_url passes the storage object path, not the local uri',
    );
    assert.ok(
      stubMod.__getCallLog().some((e) => e.kind === 'storage-upload'),
      'upload fired during save',
    );
  });

  await test('saveReceipt keeps a remote image_url untouched (no upload)', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [{ id: 'cat-a', slug: 'a' }] });
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: true, purchase_id: 'purc-uuid', scans_used: 1, scans_limit: 15 }],
    });
    const saved = await ticketsMod.saveReceipt('u1', DRAFT);
    assert.ok(saved && saved.id, 'purchase persisted');
    const rpcParams = stubMod.__lastRpcCall().params;
    assert.equal(
      rpcParams.p_image_url,
      DRAFT.image_url,
      'remote urls pass through unchanged',
    );
    assert.equal(
      stubMod.__getCallLog().filter((e) => e.kind === 'storage-upload').length,
      0,
      'no upload for remote urls',
    );
  });

  await test('saveReceipt passes an already-persisted storage path through (no re-upload)', async () => {
    resetAll();
    stubMod.__setTableRead('stores', { rows: [{ id: 'store-global-1' }] });
    stubMod.__setTableRead('categories', { rows: [{ id: 'cat-a', slug: 'a' }] });
    stubMod.__setRpcResult('save_receipt', {
      rows: [{ ok: true, purchase_id: 'purc-uuid', scans_used: 1, scans_limit: 15 }],
    });
    const draft = {
      ...DRAFT,
      image_url: 'u1/abc.jpg',
    };
    const saved = await ticketsMod.saveReceipt('u1', draft);
    assert.ok(saved && saved.id, 'purchase persisted');
    const rpcParams = stubMod.__lastRpcCall().params;
    assert.equal(
      rpcParams.p_image_url,
      'u1/abc.jpg',
      'storage paths pass through unchanged',
    );
    assert.equal(
      stubMod.__getCallLog().filter((e) => e.kind === 'storage-upload').length,
      0,
      'no upload for already-persisted storage paths',
    );
  });

  await test('resolveReceiptPhotoPath classifies urls vs storage paths vs null', () => {
    assert.deepEqual(photoMod.resolveReceiptPhotoPath('https://picsum.photos/x'), {
      kind: 'url',
      value: 'https://picsum.photos/x',
    });
    assert.deepEqual(photoMod.resolveReceiptPhotoPath('http://example.com/x.jpg'), {
      kind: 'url',
      value: 'http://example.com/x.jpg',
    });
    assert.deepEqual(photoMod.resolveReceiptPhotoPath('u1/abc.jpg'), {
      kind: 'path',
      value: 'u1/abc.jpg',
    });
    assert.equal(photoMod.resolveReceiptPhotoPath(null), null);
    assert.equal(photoMod.resolveReceiptPhotoPath(''), null);
  });

  await test('getSignedReceiptPhotoUrl resolves a storage path to a signed url', async () => {
    resetAll();
    stubMod.__setStorageBehavior('receipts', {
      signedUrl: 'https://signed.example/u1/abc.jpg?token=xyz',
    });
    const url = await photoMod.getSignedReceiptPhotoUrl('u1/abc.jpg');
    assert.equal(url, 'https://signed.example/u1/abc.jpg?token=xyz');
    const signedCall = stubMod.__getCallLog().find(
      (e) => e.kind === 'storage-signed',
    );
    assert.ok(signedCall, 'signed-url request was made');
    assert.equal(signedCall.bucket, 'receipts');
    assert.equal(signedCall.path, 'u1/abc.jpg');
  });

  await test('getSignedReceiptPhotoUrl returns null on failure (never throws)', async () => {
    resetAll();
    stubMod.__setStorageBehavior('receipts', {
      signedUrlError: { message: 'forbidden', code: '403' },
    });
    const url = await photoMod.getSignedReceiptPhotoUrl('u1/abc.jpg');
    assert.equal(url, null);
  });


// The scan flow resolves user-facing copy through i18next at call time. The
// compiled api shares this module instance, so initializing the real i18n
// runtime here proves the active language drives the error message (instead
// of a hardcoded Spanish string). Default: es-419, the app's base locale.
const i18next = require('i18next');
i18next.init({
  lng: 'es-419',
  fallbackLng: 'es-419',
  ns: ['errors'],
  defaultNS: 'errors',
  resources: {
    'es-419': {
      errors: JSON.parse(
        readFileSync(join(root, 'src/i18n/locales/es-419/errors.json'), 'utf8'),
      ),
    },
    en: {
      errors: JSON.parse(
        readFileSync(join(root, 'src/i18n/locales/en/errors.json'), 'utf8'),
      ),
    },
  },
  interpolation: { escapeValue: false },
  initImmediate: false,
});

  console.log('\n[tests] parseTicket edge-function wiring\n');

  await test('parseTicket maps a valid edge payload including payment_method', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///receipt.jpg', {
      size: 2048,
      type: 'image/jpeg',
      base64: 'c2FtcGxl',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'Whole Foods Market',
        purchase_date: '2026-08-02',
        total: 42.18,
        payment_method: 'apple_pay',
        items: [
          { name: 'Leche', quantity: 1, unit_price: 3.5, total_price: 3.5, suggested_category_slug: 'lacteos' },
          { name: 'Snacks', quantity: 2, unit_price: 2.0, total_price: 4.0, suggested_category_slug: 'snacks' },
        ],
      },
    });
    const parsed = await ticketsMod.parseTicket('file:///receipt.jpg');
    assert.equal(parsed.store, 'Whole Foods Market');
    assert.equal(parsed.date, '2026-08-02');
    assert.equal(parsed.total, 42.18);
    assert.equal(parsed.payment_method, 'apple_pay');
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.items[0].ai_suggested_category_id, 'lacteos');
    assert.ok(parsed.items[0].temp_id && parsed.items[0].temp_id.length > 0);
  });

  await test('parseTicket maps card_brand and card_type from the edge payload', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///card.jpg', {
      size: 1024,
      type: 'image/jpeg',
      base64: 'aGk=',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 12.5,
        payment_method: 'card',
        card_brand: 'Visa',
        card_type: 'debit',
        items: [
          { name: 'A', quantity: 1, unit_price: 12.5, total_price: 12.5, suggested_category_slug: null },
        ],
      },
    });
    const parsed = await ticketsMod.parseTicket('file:///card.jpg');
    assert.equal(parsed.card_brand, 'Visa');
    assert.equal(parsed.card_type, 'debit');
    assert.equal(parsed.payment_method, 'card');
  });

  await test('parseTicket trims card fields and compares card_type case-insensitively', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///norm.jpg', {
      size: 1024,
      type: 'image/jpeg',
      base64: 'aGk=',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 8,
        payment_method: 'card',
        card_brand: '  oca  ',
        card_type: 'DEBIT',
        items: [
          { name: 'A', quantity: 1, unit_price: 8, total_price: 8, suggested_category_slug: null },
        ],
      },
    });
    const parsed = await ticketsMod.parseTicket('file:///norm.jpg');
    // Trimmed; brand casing preserved as detected.
    assert.equal(parsed.card_brand, 'oca');
    // Compared lowercase and normalized.
    assert.equal(parsed.card_type, 'debit');

    resetAll();
    expoFsMod.__setFileSource('file:///norm2.jpg', {
      size: 1024,
      type: 'image/jpeg',
      base64: 'aGk=',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 8,
        payment_method: 'card',
        card_brand: 'Mastercard',
        card_type: 'Credit',
        items: [
          { name: 'A', quantity: 1, unit_price: 8, total_price: 8, suggested_category_slug: null },
        ],
      },
    });
    const creditParsed = await ticketsMod.parseTicket('file:///norm2.jpg');
    assert.equal(creditParsed.card_brand, 'Mastercard');
    assert.equal(creditParsed.card_type, 'credit');
  });

  await test('parseTicket maps absent or unrecognized card fields to null', async () => {
    resetAll();
    // Cash receipt: no card fields on the wire at all (old payload shape).
    expoFsMod.__setFileSource('file:///cash.jpg', {
      size: 1024,
      type: 'image/jpeg',
      base64: 'aGk=',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 4,
        payment_method: 'cash',
        items: [
          { name: 'A', quantity: 1, unit_price: 4, total_price: 4, suggested_category_slug: null },
        ],
      },
    });
    const cashParsed = await ticketsMod.parseTicket('file:///cash.jpg');
    assert.equal(cashParsed.card_brand, null);
    assert.equal(cashParsed.card_type, null);

    // Junk values degrade to null, never to a wrong brand/type.
    expoFsMod.__setFileSource('file:///junk.jpg', {
      size: 1024,
      type: 'image/jpeg',
      base64: 'aGk=',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 4,
        payment_method: 'card',
        card_brand: 42,
        card_type: 'prepaid',
        items: [
          { name: 'A', quantity: 1, unit_price: 4, total_price: 4, suggested_category_slug: null },
        ],
      },
    });
    const junkParsed = await ticketsMod.parseTicket('file:///junk.jpg');
    assert.equal(junkParsed.card_brand, null);
    assert.equal(junkParsed.card_type, null);
  });

  await test('parseTicket maps the detected unit and drops out-of-catalog currency (REQ-8 #2)', async () => {
    // Client-side wire gate (toClientReceipt -> normalizeCurrency): the edge
    // catalog-checks too, but a tampered or stale payload must never seed a
    // unit outside SUPPORTED_CURRENCIES — junk degrades to `undefined`,
    // which the draft turns into an ABSENT p_currency (viewer fallback).
    const invokeWithCurrency = async (currency) => {
      resetAll();
      expoFsMod.__setFileSource('file:///unit.jpg', {
        size: 1024,
        type: 'image/jpeg',
        base64: 'aGk=',
      });
      stubMod.__setFunctionInvoke('parse-ticket', {
        data: {
          store_name: 'X',
          purchase_date: '2026-08-02',
          total: 4,
          payment_method: 'cash',
          ...(currency === undefined ? {} : { currency }),
          items: [
            { name: 'A', quantity: 1, unit_price: 4, total_price: 4, suggested_category_slug: null },
          ],
        },
      });
      return ticketsMod.parseTicket('file:///unit.jpg');
    };

    const clpParsed = await invokeWithCurrency('CLP');
    assert.equal(clpParsed.currency, 'CLP', 'a catalog unit must reach the parsed receipt');

    const normalized = await invokeWithCurrency(' usd ');
    assert.equal(normalized.currency, 'USD', 'trim + uppercase, same rule as the edge');

    const junkParsed = await invokeWithCurrency('XYZ');
    assert.equal(
      junkParsed.currency,
      undefined,
      'out-of-catalog currency must be dropped, never persisted as-is',
    );

    const oldPayload = await invokeWithCurrency(undefined);
    assert.equal(
      oldPayload.currency,
      undefined,
      'an old payload with no currency field stays unit-less',
    );
  });

  await test('parseTicket sends the file MIME type and a non-zero timeout', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///scan.png', {
      size: 4096,
      type: 'image/png',
      base64: 'aGk=',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 1,
        payment_method: 'card',
        items: [{ name: 'A', quantity: 1, unit_price: 1, total_price: 1, suggested_category_slug: null }],
      },
    });
    await ticketsMod.parseTicket('file:///scan.png');
    const invoke = stubMod.__getCallLog().find((e) => e.kind === 'invoke');
    assert.ok(invoke, 'parse-ticket was invoked');
    assert.equal(invoke.opts.body.mime_type, 'image/png');
    assert.equal(typeof invoke.opts.timeout, 'number');
    assert.ok(invoke.opts.timeout > 0, 'timeout must be set');
  });

  await test('parseTicket rejects oversized images before invoking', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///big.jpg', {
      size: 20 * 1024 * 1024,
      type: 'image/jpeg',
      base64: 'Ymln',
    });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 1,
        payment_method: 'card',
        items: [{ name: 'A', quantity: 1, unit_price: 1, total_price: 1, suggested_category_slug: null }],
      },
    });
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///big.jpg'),
      (err) => {
        assert.match(err.message, /demasiado grande/);
        return true;
      },
    );
    const invokes = stubMod.__getCallLog().filter((e) => e.kind === 'invoke');
    assert.equal(invokes.length, 0, 'oversized image must not reach the edge function');
  });

  await test('parseTicket reports a missing image file with the read copy', async () => {
    resetAll();
    // No file source armed → the file does not exist.
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///missing.jpg'),
      /No se pudo leer la imagen/,
    );
  });

  await test('parseTicket maps edge HTTP errors to user-safe Spanish copy', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///r.jpg', { size: 1024, type: 'image/jpeg', base64: 'aGVsbG8=' });
    stubMod.__setFunctionInvoke('parse-ticket', {
      error: new supabaseJs.FunctionsHttpError(
        new Response(
          JSON.stringify({
            error: 'Monthly scan quota exceeded',
            code: 'quota_exceeded',
            limit: 10,
            used: 10,
          }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    });
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///r.jpg'),
      (err) => {
        assert.match(err.message, /límite mensual de escaneos/);
        return true;
      },
    );
  });

  await test('parseTicket localizes provider_overloaded to the active language', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///lang.jpg', { size: 1024, type: 'image/jpeg', base64: 'aGk=' });
    stubMod.__setFunctionInvoke('parse-ticket', {
      error: new supabaseJs.FunctionsHttpError(
        new Response(JSON.stringify({ error: 'busy', code: 'provider_overloaded' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    });
    await i18next.changeLanguage('en');
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///lang.jpg'),
      /scanning service is busy/,
    );
    await i18next.changeLanguage('es-419');
    stubMod.__setFunctionInvoke('parse-ticket', {
      error: new supabaseJs.FunctionsHttpError(
        new Response(JSON.stringify({ error: 'busy', code: 'provider_overloaded' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    });
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///lang.jpg'),
      /servicio de escaneo está saturado/,
    );
  });

  await test('parseTicket maps parse_failed to the retry copy', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///r2.jpg', { size: 1024, type: 'image/jpeg', base64: 'aGk=' });
    stubMod.__setFunctionInvoke('parse-ticket', {
      error: new supabaseJs.FunctionsHttpError(
        new Response(JSON.stringify({ error: 'x', code: 'parse_failed' }), {
          status: 422,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    });
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///r2.jpg'),
      /No se pudo leer el ticket en la imagen/,
    );
  });

  await test('parseTicket maps an AbortError timeout to the timeout copy', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///r3.jpg', { size: 1024, type: 'image/jpeg', base64: 'aGk=' });
    const abortError = new DOMException('The operation was aborted', 'AbortError');
    stubMod.__setFunctionInvoke('parse-ticket', {
      error: new supabaseJs.FunctionsFetchError(abortError),
    });
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///r3.jpg'),
      /tardó demasiado/,
    );
  });

  await test('parseTicket degrades an unknown payment_method to other', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///p.jpg', { size: 1024, type: 'image/jpeg', base64: 'aGk=' });
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 5,
        payment_method: 'crypto',
        items: [{ name: 'A', quantity: 1, unit_price: 5, total_price: 5, suggested_category_slug: null }],
      },
    });
    const parsed = await ticketsMod.parseTicket('file:///p.jpg');
    assert.equal(parsed.payment_method, 'other');
  });

  await test('parseTicket rejects an empty items payload from the wire', async () => {
    resetAll();
    expoFsMod.__setFileSource('file:///empty.jpg', { size: 1024, type: 'image/jpeg', base64: 'aGk=' });
    // A drift between the edge function and the client would otherwise let an
    // empty receipt reach the review screen as a confirmation.
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: {
        store_name: 'X',
        purchase_date: '2026-08-02',
        total: 0,
        payment_method: 'card',
        items: [],
      },
    });
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///empty.jpg'),
      /No se pudo procesar el ticket/,
    );
  });

  await test('parseTicket reports unconfigured before invoking', async () => {
    resetAll();
    // The anon-key placeholder side of the derivation (`YOUR-ANON-KEY` is
    // the app.json fallback); the profile test above covered the URL side.
    stubMod.__setSupabaseConfigInputs(CONFIGURED_URL, PLACEHOLDER_ANON_KEY);
    expoFsMod.__setFileSource('file:///u.jpg', { size: 1024, type: 'image/jpeg', base64: 'aGk=' });
    await assert.rejects(
      () => ticketsMod.parseTicket('file:///u.jpg'),
      /no está disponible/,
    );
    const invokes = stubMod.__getCallLog().filter((e) => e.kind === 'invoke');
    assert.equal(invokes.length, 0, 'no invoke when unconfigured');
  });

  console.log('\n[tests] warmUpParseTicket client contract (gemini warmup)\n');

  // The edge-side warmup branch (Deno handler + Gemini call + in-memory
  // throttle) stays out of scope in this harness, per the declared convention
  // in scripts/test-parse-ticket.mjs ("Network/Deno behavior ... out of
  // scope"). These tests pin the CLIENT contract: the invoke shape, the
  // never-throws promise, and the zero side effects (no quota, no RPC).

  await test('warmUpParseTicket invokes parse-ticket with { mode: "warmup" } and a sane timeout', async () => {
    resetAll();
    await ticketsMod.warmUpParseTicket();
    const invokes = stubMod.__getCallLog().filter((e) => e.kind === 'invoke');
    assert.equal(invokes.length, 1, 'exactly one invoke');
    assert.equal(invokes[0].fn, 'parse-ticket');
    assert.deepEqual(invokes[0].opts.body, { mode: 'warmup' });
    assert.equal(typeof invokes[0].opts.timeout, 'number');
    assert.ok(invokes[0].opts.timeout > 0, 'timeout must be set');
    assert.ok(
      invokes[0].opts.timeout <= 30_000,
      'warmup timeout must stay short (fire-and-forget)',
    );
  });

  await test('warmUpParseTicket touches NO quota or RPC paths (zero side effects)', async () => {
    resetAll();
    await ticketsMod.warmUpParseTicket();
    const log = stubMod.__getCallLog();
    // The only backend interaction allowed is the invoke itself: no
    // scan_usage read, no parse_try_take permit, no save RPC, no table query.
    const nonInvoke = log.filter((e) => e.kind !== 'invoke');
    assert.equal(nonInvoke.length, 0, 'warmup must not touch quota/RPC/table paths');
    assert.equal(log.filter((e) => e.kind === 'rpc').length, 0);
  });

  await test('warmUpParseTicket swallows an edge error (FunctionsHttpError) and resolves', async () => {
    resetAll();
    stubMod.__setFunctionInvoke('parse-ticket', {
      error: new supabaseJs.FunctionsHttpError(
        new Response(JSON.stringify({ error: 'x', code: 'internal' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    });
    // Must resolve silently — the raw edge error never surfaces to the UI.
    await ticketsMod.warmUpParseTicket();
    assert.ok(true, 'warmup resolved despite the edge error');
  });

  await test('warmUpParseTicket swallows a REJECTING invoke (transport/timeout abort)', async () => {
    resetAll();
    stubMod.__setFunctionInvoke('parse-ticket', {
      reject: new supabaseJs.FunctionsFetchError(
        new DOMException('The operation was aborted', 'AbortError'),
      ),
    });
    // A transport/abort failure rejects the invoke promise; the helper must
    // absorb it (no uncaught rejection, no throw from the await).
    await ticketsMod.warmUpParseTicket();
    assert.ok(true, 'warmup resolved despite the rejected invoke');
  });

  await test('warmUpParseTicket resolves silently when the edge throttles (200 warm:false)', async () => {
    resetAll();
    // The edge answers a throttled warmup with a 200 the client ignores; it
    // must stay fire-and-forget — no throw even when data is not "ok".
    stubMod.__setFunctionInvoke('parse-ticket', {
      data: { status: 'ok', warm: false, throttled: true },
    });
    await ticketsMod.warmUpParseTicket();
    assert.ok(true, 'warmup resolved on a throttled 200');
  });

  await test('warmUpParseTicket is a no-op when supabase is unconfigured (no invoke)', async () => {
    resetAll();
    stubMod.__setSupabaseConfigInputs(CONFIGURED_URL, PLACEHOLDER_ANON_KEY);
    await ticketsMod.warmUpParseTicket();
    const invokes = stubMod.__getCallLog().filter((e) => e.kind === 'invoke');
    assert.equal(invokes.length, 0, 'unconfigured client must not invoke');
  });

  await test('pickBestPictureSize prefers the largest size at or below the cap', async () => {
    assert.equal(
      pictureSizeMod.pickBestPictureSize(['3840x2160', '1920x1080', '1280x720']),
      '1280x720',
    );
  });

  await test('pickBestPictureSize returns the smallest when every size exceeds the cap', async () => {
    assert.equal(
      pictureSizeMod.pickBestPictureSize(['4000x3000', '3840x2160', '3264x2448']),
      '3264x2448',
    );
  });

  await test('pickBestPictureSize handles mixed-case and malformed entries', async () => {
    assert.equal(pictureSizeMod.pickBestPictureSize(['3840X2160', 'junk', '']), '3840X2160');
  });

  await test('pickBestPictureSize returns undefined for an empty list', async () => {
    assert.equal(pictureSizeMod.pickBestPictureSize([]), undefined);
  });

  await test('card normalizers keep a valid brand and both card kinds', async () => {
    assert.equal(cardMod.normalizeCardBrand('  Visa  '), 'Visa');
    assert.equal(cardMod.normalizeCardType('DEBIT'), 'debit');
    assert.equal(cardMod.normalizeCardType('Credit'), 'credit');
  });

  await test('card normalizers degrade blank, junk and non-string values to null', async () => {
    assert.equal(cardMod.normalizeCardBrand('   '), null);
    assert.equal(cardMod.normalizeCardBrand(null), null);
    assert.equal(cardMod.normalizeCardBrand(42), null);
    assert.equal(cardMod.normalizeCardType('prepaid'), null);
    assert.equal(cardMod.normalizeCardType(undefined), null);
    assert.equal(cardMod.normalizeCardType(123), null);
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
  // The compiled `query-client.js` (real TanStack singleton) keeps a handle
  // alive after the last assertion, so the event loop never drains and the
  // process appears hung in foreground even though every test already ran.
  // Exit explicitly after the cleanup instead of waiting for the loop.
  process.exit(process.exitCode ?? 0);
}
