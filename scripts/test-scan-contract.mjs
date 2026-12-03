#!/usr/bin/env node
/**
 * Node harness for the "consume scans at SAVE time + hard cap + parse
 * rate-limit" contract.  Tests the pure logic surfaced by:
 *
 *   - `QuotaExceededError` / `QUOTA_ERROR_MESSAGE`  (src/features/tickets/api.ts)
 *   - `messageFromEdgeError` — the `rate_limited` case + regression
 *     (src/features/tickets/api.ts)
 *   - `computeQuotaState` integration with the hard-cap flow
 *     (src/features/home/quota.ts)
 *   - Documented constant values (PARSE_RATE_LIMIT, SCANS_LIMIT)
 *     (supabase/functions/parse-ticket/index.ts)
 *
 * Compiles api.ts (with stubbed supabase + RN deps) and quota.ts
 * (zero imports) in a self-contained workdir, then asserts the contract.
 *
 * Usage: pnpm test:scan-contract
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const tscBin = require.resolve('typescript/bin/tsc');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'scan-contract-test-'));
const srcDir = join(workdir, 'src');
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

// ---------------------------------------------------------------------------
// Compilation — self-contained workdir (mirrors test-parse-ticket.mjs)
// ---------------------------------------------------------------------------

function compile() {
  mkdirSync(srcDir, { recursive: true });

  // --- quota.ts (zero imports, copy verbatim) ---
  copyFileSync(
    join(root, 'src/features/home/quota.ts'),
    join(srcDir, 'quota.ts'),
  );

  // --- api.ts — patch heavy @/ imports to local stubs ---
  const apiSource = readFileSync(
    join(root, 'src/features/tickets/api.ts'),
    'utf8',
  )
    // Supabase client + config flag → local stub
    .replace(
      /from ['"]@\/lib\/supabase['"]/g,
      "from '../lib-stubs/supabase'",
    )
    // Format helpers → local stub
    .replace(
      /from ['"]@\/lib\/format['"]/g,
      "from '../lib-stubs/format'",
    )
    // Query client → local stub
    .replace(
      /from ['"]@\/lib\/query-client['"]/g,
      "from '../lib-stubs/query-client'",
    )
    // Query keys → local stub
    .replace(
      /from ['"]@\/lib\/query-keys['"]/g,
      "from '../lib-stubs/query-keys'",
    )
    // Receipt-photo resolver → local stub
    .replace(
      /from ['"]@\/lib\/supabase\/receipt-photo['"]/g,
      "from '../lib-stubs/receipt-photo'",
    )
    // Domain types → local stub
    .replace(
      /from ['"]@\/types['"]/g,
      "from '../lib-stubs/types'",
    )
    // Household store → local stub (api.ts reads the household id from it)
    .replace(
      /from ['"]@\/stores\/use-household-store['"]/g,
      "from '../lib-stubs/use-household-store'",
    )
    // i18n runtime → local stub (scan copy is localized at call time)
    .replace(
      /from ['"]i18next['"]/g,
      "from '../lib-stubs/i18next'",
    );
  writeFileSync(join(srcDir, 'api.ts'), apiSource);

  // --- Stub modules (only the surface api.ts actually touches at import) ---
  mkdirSync(join(workdir, 'lib-stubs'), { recursive: true });

  writeFileSync(
    join(workdir, 'lib-stubs/supabase.ts'),
    `
    // Supabase client stub. Two distinct chain paths:
    //   - RPC path (.rpc(...)[.single()]) → resolves to the test-injected
    //     globalThis.__rpcResult (default { data: null, error: null }). This
    //     is what saveReceipt uses for the save_receipt call.
    //   - From path (.from().select().order().limit()/.maybeSingle() ...) →
    //     always resolves { data: null, error: null }. This is what
    //     fetchCategoryIdsBySlug / resolveStoreId use; keeping it null (never
    //     the injected rpc result) stops category fetching from misreading
    //     the save_receipt payload as category rows.
    //     Every chain call is recorded in globalThis.__fromCalls so tests can
    //     assert the query SHAPE fetchCategoryIdsBySlug(userId) emits (the
    //     user-scoped or-filter from migration 0032).
    const globalObj: any = globalThis;
    function rpcResult() {
      return Promise.resolve(globalObj.__rpcResult ?? { data: null, error: null });
    }
    // from-builder: chainable; awaiting it (or .then) resolves to a null
    // result so category/store reads never misread the injected rpc payload.
    const nullResult = () => Promise.resolve({ data: null, error: null });
    function makeFromBuilder(table: string, sharedCalls?: Array<{ method: string; args: unknown[] }>): any {
      const calls = sharedCalls ?? [];
      const builder: any = function () { return builder(); };
      return new Proxy(builder, {
        get(_t, prop) {
          if (prop === 'then') {
            return (resolve: any, _reject?: any) => {
              if (!Array.isArray(globalObj.__fromCalls)) globalObj.__fromCalls = [];
              for (const c of calls) globalObj.__fromCalls.push({ table, method: c.method, args: c.args });
              return resolve({ data: null, error: null });
            };
          }
          if (prop === Symbol.toPrimitive) return function () { return '[FromBuilder]'; };
          // Chain links SHARE the same calls array so the awaited link can
          // still see the whole chain (.or/.order/.limit…).
          return function (...args: unknown[]) {
            calls.push({ method: String(prop), args });
            return makeFromBuilder(table, calls);
          };
        },
        apply() { return makeFromBuilder(table, calls); },
      });
    }
    // top-level client: .rpc() enters the RPC path; .from() enters the from path;
    // .auth/.storage/.channel/.then fall through to a generic chain that returns nullResult.
    const supabaseProxy = new Proxy(function () { return makeChain(); }, {
      get(_t, prop) {
        if (prop === Symbol.toPrimitive) return function () { return '[SupabaseStub]'; };
        if (prop === 'rpc') {
          // .rpc(name, args)[.single()] — the terminal (single or the rpc
          // call itself) resolves to __rpcResult.
          return function () {
            return new Proxy(function () { return Promise.resolve(globalObj.__rpcResult ?? { data: null, error: null }); }, {
              get(_t2, prop2) {
                if (prop2 === Symbol.toPrimitive) return function () { return '[RpcBuilder]'; };
                // .single()/.maybeSingle() after .rpc() → rpc result
                if (typeof prop2 === 'string' && ['single', 'maybeSingle', 'then'].includes(prop2)) {
                  return prop2 === 'then'
                    ? function (resolve?: any, _reject?: any) { return Promise.resolve(globalObj.__rpcResult ?? { data: null, error: null }).then(resolve); }
                    : function () { return Promise.resolve(globalObj.__rpcResult ?? { data: null, error: null }); };
                }
                return function () { return Promise.resolve(globalObj.__rpcResult ?? { data: null, error: null }); };
              },
              apply() { return Promise.resolve(globalObj.__rpcResult ?? { data: null, error: null }); },
            });
          };
        }
        if (prop === 'from') return function (table: string) { return makeFromBuilder(table); };
        return function () { return nullResult(); };
      },
      apply() { return makeChain(); },
    });
    function makeChain(): any { return supabaseProxy; }
    export const supabase: any = supabaseProxy;
    export function __resetResults() { globalObj.__rpcResult = undefined; globalObj.__fromCalls = []; }
    export const isSupabaseConfigured = true;
  `,
  );

  // Catalog source of truth (W1): compile the REAL src/lib/format.ts beside
  // the stub and re-export the catalog from it — no hand-written mirror left
  // to drift (a catalog change in format.ts lands here automatically). Only
  // the clock and id counter stay stubbed (harness-local determinism, not
  // catalog data).
  copyFileSync(
    join(root, 'src', 'lib', 'format.ts'),
    join(workdir, 'lib-stubs', 'format-real.ts'),
  );
  writeFileSync(
    join(workdir, 'lib-stubs/format.ts'),
    `
    export { SUPPORTED_CURRENCIES } from './format-real';
    export type { SupportedCurrency } from './format-real';
    let _c = 0;
    export const tempId = () => 'test-' + (++_c);
    export const todayLocalISO = () => new Date().toISOString().slice(0, 10);
  `,
  );

  writeFileSync(
    join(workdir, 'lib-stubs/query-client.ts'),
    `
    // Records every invalidateQueries call so the household chart cache
    // invalidation can be asserted at runtime on save.
    const globalObj: any = globalThis;
    if (!Array.isArray(globalObj.__invalidateCalls)) globalObj.__invalidateCalls = [];
    export const queryClient = {
      invalidateQueries: async (opts: { queryKey: unknown }) => {
        globalObj.__invalidateCalls.push(opts.queryKey);
      },
    };
  `,
  );

  writeFileSync(
    join(workdir, 'lib-stubs/query-keys.ts'),
    `
    export function utcYearMonth(d: Date = new Date()): string {
      return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
    }
    function p(u: string) {
      return (...a: unknown[]) => [u, ...a];
    }
    export const queryKeys = {
      scanUsage: p('scan-usage'),
      homeFeed: p('home-feed'),
      budget: p('budget'),
      monthlyTotalsPrefix: p('monthly-totals'),
      monthlyPurchasesTotalPrefix: p('monthly-purchases-total'),
      householdMonthlyPurchasesTotal: p('household-purchases-total'),
      householdMonthlyPurchasesTotalPrefix: p('household-purchases-total'),
      householdChartSeriesPrefix: p('household-chart-series'),
      monthlyImpulseTotalPrefix: p('monthly-impulse-total'),
      monthlyImpulseItemsPrefix: p('monthly-impulse-items'),
      monthlyCachePrefix: p('monthly-cache'),
      itemSearchPrefix: p('item-search'),
      monthReceiptsPrefix: p('month-receipts'),
      monthKeys: p('month-keys'),
      receiptDetail: p('receipt-detail'),
    };
  `,
  );

  writeFileSync(
    join(workdir, 'lib-stubs/receipt-photo.ts'),
    `
    export function resolveReceiptPhotoPath(imageUrl: string) {
      return { kind: 'path' as const, value: imageUrl };
    }
  `,
  );


  writeFileSync(
    join(workdir, 'lib-stubs/i18next.ts'),
    `
    // Minimal i18next double: returns the catalog value for a key (or the key
    // itself when no value is injected) and interpolates every option.
    const globalObj: any = globalThis;
    const i18next = {
      t(key: string, options?: Record<string, unknown>): string {
        const catalogs = globalObj.__scanTranslations ?? {};
        const raw = catalogs[key] ?? key;
        if (!options) return raw;
        return Object.entries(options).reduce(
          (text, [name, value]) =>
            value == null ? text : text.split('{{' + name + '}}').join(String(value)),
          raw,
        );
      },
    };
    export const t = i18next.t;
    export default i18next;
  `,
  );

  writeFileSync(
    join(workdir, 'lib-stubs/types.ts'),
    `
    export type PaymentMethod = 'cash' | 'card' | 'apple_pay' | 'google_pay' | 'transfer' | 'other';
    export type CardType = 'debit' | 'credit';
    export type PurchaseStatus = 'pending' | 'parsed' | 'confirmed' | 'failed';
    export interface Category { id: string; slug: string; name: string; kind: string; icon: string; color: string; sort_order: number; }
    export interface ReceiptDraft { store_name: string; purchase_date: string; total: number; payment_method: PaymentMethod; is_manual?: boolean; image_url: string; currency?: string; items: ReviewItem[]; }
    export interface ReviewItem { temp_id: string; name: string; quantity: number; unit_price: number; total_price: number; category_id: string | null; is_impulse: boolean; ai_suggested_category_id: string | null; }
  `,
  );

  // --- tsconfig (self-contained, no root paths needed) ---
  const tsconfig = {
    compilerOptions: {
      module: 'commonjs',
      target: 'es2020',
      lib: ['es2020', 'dom'],
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
      rootDir: '.',
      outDir: './out',
    },
    include: ['./src/*.ts', './lib-stubs/*.ts'],
  };
  writeFileSync(
    join(workdir, 'lib-stubs/use-household-store.ts'),
    `
    // Minimal Zustand-shaped stub: api.ts reads getState().household?.id via
    // invalidateHouseholdNetTotal. Tests can join a household to assert the
    // household chart series cache is invalidated on save.
    type Household = { id: string } | null;
    let household: Household = null;
    export const useHouseholdStore = {
      getState: (): { household: Household } => ({ household }),
      setHousehold: (next: Household): void => { household = next; },
    };
  `,
  );

  writeFileSync(
    join(workdir, 'tsconfig.json'),
    JSON.stringify(tsconfig, null, 2),
  );

  execFileSync(process.execPath, [tscBin, '-p', 'tsconfig.json'], {
    cwd: workdir,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

function load(mod) {
  return import(pathToFileURL(join(outDir, mod)).href);
}

// ---------------------------------------------------------------------------
// Edge function constants — read from source at test time (no compile)
// ---------------------------------------------------------------------------

function readEdgeConstants() {
  const src = readFileSync(
    join(root, 'supabase/functions/parse-ticket/index.ts'),
    'utf8',
  );
  const parseRateMatch = src.match(
    /const\s+PARSE_RATE_LIMIT\s*=\s*(\d+)/,
  );
  const scansLimitMatch = src.match(
    /const\s+SCANS_LIMIT\s*=\s*(\d+)/,
  );
  return {
    PARSE_RATE_LIMIT: parseRateMatch ? Number(parseRateMatch[1]) : null,
    SCANS_LIMIT: scansLimitMatch ? Number(scansLimitMatch[1]) : null,
  };
}

// ---------------------------------------------------------------------------
// Test runner
// ---------------------------------------------------------------------------

async function run() {
  console.log('\n[tests] compiling scan-contract modules…');
  compile();
  console.log('[tests] loading compiled modules…');

  const quotaMod = await load('src/quota.js');
  const { computeQuotaState, FREE_DEFAULT_LIMIT } = quotaMod;

  // api.ts may throw on import if @supabase/supabase-js resolution fails in
  // the stub context. A failed import MUST fail the suite: sections B-D hold
  // the save-pipeline regression assertions, and a green CI that never ran
  // them is worse than a red one that did. (Anti-pattern fixed: before, this
  // printed a warning and exited 0.)
  let apiMod = null;
  try {
    apiMod = await load('src/api.js');
  } catch (err) {
    failed += 1;
    console.error(
      '\n[tests] FATAL: api tests could not run because api.ts failed to import (exit 1):',
      err instanceof Error ? err.message : err,
    );
  }

  // ------------------------------------------------------------------
  // A. computeQuotaState — hard-cap integration (save-consume semantics)
  // ------------------------------------------------------------------

  console.log(
    '\n[tests] A. computeQuotaState — hard-cap / save-consume integration\n',
  );

  await test(
    'FREE_DEFAULT_LIMIT is 15 (mirrors edge SCANS_LIMIT)',
    () => {
      assert.equal(FREE_DEFAULT_LIMIT, 15);
    },
  );

  await test(
    'free user at cap (used=15, limit=15) → exhausted + showUpgradeCta',
    () => {
      const s = computeQuotaState(15, 15, false);
      assert.equal(s.exhausted, true, 'must be exhausted at cap');
      assert.equal(s.showUpgradeCta, true, 'must show upgrade CTA');
      assert.equal(s.remaining, 0);
      assert.equal(s.ratio, 1);
    },
  );

  await test(
    'free user one below cap (used=14, limit=15) → NOT exhausted',
    () => {
      const s = computeQuotaState(14, 15, false);
      assert.equal(s.exhausted, false);
      assert.equal(s.showUpgradeCta, false);
      assert.equal(s.remaining, 1);
    },
  );

  await test(
    'free user past cap (used=20, limit=15) → exhausted + ratio clamped',
    () => {
      const s = computeQuotaState(20, 15, false);
      assert.equal(s.exhausted, true);
      assert.equal(s.showUpgradeCta, true);
      assert.equal(s.remaining, 0, 'remaining clamped at 0');
      assert.equal(s.ratio, 1, 'ratio clamped at 1');
    },
  );

  await test(
    'Pro user at cap → NOT exhausted (CRITICAL-2: Pro always wins)',
    () => {
      const s = computeQuotaState(15, 15, true);
      assert.equal(s.exhausted, false);
      assert.equal(s.showUpgradeCta, false);
      assert.equal(s.unlimited, true);
    },
  );

  await test(
    'Pro user past cap → NOT exhausted (CRITICAL-2)',
    () => {
      const s = computeQuotaState(20, 15, true);
      assert.equal(s.exhausted, false);
      assert.equal(s.showUpgradeCta, false);
      assert.equal(s.unlimited, true);
    },
  );

  await test(
    'fresh free user (used=0, limit=15) → not exhausted, full remaining',
    () => {
      const s = computeQuotaState(0, 15, false);
      assert.equal(s.exhausted, false);
      assert.equal(s.showUpgradeCta, false);
      assert.equal(s.remaining, 15);
      assert.equal(s.ratio, 0);
    },
  );

  // ------------------------------------------------------------------
  // B. QuotaExceededError + QUOTA_ERROR_MESSAGE
  // ------------------------------------------------------------------

  if (apiMod) {
    console.log('\n[tests] B. QuotaExceededError + QUOTA_ERROR_MESSAGE\n');

    const { QuotaExceededError, QUOTA_ERROR_MESSAGE } = apiMod;

    await test(
      'QUOTA_ERROR_MESSAGE is a non-empty string mentioning Pro / limit',
      () => {
        assert.equal(typeof QUOTA_ERROR_MESSAGE, 'string');
        assert.ok(
          QUOTA_ERROR_MESSAGE.length > 0,
          'QUOTA_ERROR_MESSAGE must not be empty',
        );
        // The copy must mention the 15-scan cap and Pro upgrade
        assert.ok(
          QUOTA_ERROR_MESSAGE.includes('15'),
          'message must reference the 15-scan cap',
        );
        assert.ok(
          QUOTA_ERROR_MESSAGE.toLowerCase().includes('pro'),
          'message must mention Pro upgrade',
        );
      },
    );

    await test(
      'QuotaExceededError is an Error subclass',
      () => {
        const err = new QuotaExceededError();
        assert.ok(err instanceof Error, 'must be instanceof Error');
      },
    );

    await test(
      'QuotaExceededError.name is "QuotaExceededError"',
      () => {
        const err = new QuotaExceededError();
        assert.equal(err.name, 'QuotaExceededError');
      },
    );

    await test(
      'QuotaExceededError.message matches QUOTA_ERROR_MESSAGE',
      () => {
        const err = new QuotaExceededError();
        assert.equal(err.message, QUOTA_ERROR_MESSAGE);
      },
    );

    await test(
      'QUOTA_ERROR_MESSAGE is exported from src/features/tickets/index.ts',
      () => {
        // Re-verify by reading the index source (not compiling the full
        // barrel, which pulls React + Expo deps). The re-export line is
        // a static contract.
        const indexSrc = readFileSync(
          join(root, 'src/features/tickets/index.ts'),
          'utf8',
        );
        assert.ok(
          indexSrc.includes('QUOTA_ERROR_MESSAGE'),
          'index.ts must re-export QUOTA_ERROR_MESSAGE',
        );
        assert.ok(
          indexSrc.includes('QuotaExceededError'),
          'index.ts must re-export QuotaExceededError',
        );
      },
    );

    // ------------------------------------------------------------------
    // C. messageFromEdgeError — rate_limited + regression
    // ------------------------------------------------------------------

    console.log(
      '\n[tests] C. messageFromEdgeError — rate_limited + regression\n',
    );

    // messageFromEdgeError is NOT exported; we test it indirectly via
    // the compiled module's internal reference.  However, the function is
    // only called from describeInvokeError (async, requires a
    // FunctionsHttpError context).  Instead, we verify the *mapping contract*
    // by reading the source and asserting the constant strings.

    const apiSrc = readFileSync(
      join(root, 'src/features/tickets/api.ts'),
      'utf8',
    );

    await test(
      'rate_limited case exists in messageFromEdgeError switch',
      () => {
        assert.ok(
          apiSrc.includes("case 'rate_limited'"),
          'api.ts must handle the rate_limited code',
        );
      },
    );

    await test(
      'rate_limited case returns the localized scan key',
      () => {
        const rateLimitedBlock = apiSrc.slice(
          apiSrc.indexOf("case 'rate_limited'"),
          apiSrc.indexOf('default:', apiSrc.indexOf("case 'rate_limited'")),
        );
        assert.ok(
          rateLimitedBlock.includes("scanErrorMessage('rateLimited')"),
          'rate_limited must resolve errors:scan.rateLimited at call time',
        );
      },
    );

    await test(
      'quota_exceeded case interpolates used/limit through the localized key',
      () => {
        const quotaBlock = apiSrc.slice(
          apiSrc.indexOf("case 'quota_exceeded'"),
          apiSrc.indexOf("case 'unauthenticated'"),
        );
        assert.ok(
          quotaBlock.includes("scanErrorMessage('quotaExceeded'"),
          'quota_exceeded must resolve errors:scan.quotaExceeded',
        );
        assert.ok(
          quotaBlock.includes('used:') && quotaBlock.includes('limit:'),
          'quota_exceeded must interpolate used and limit',
        );
      },
    );

    await test(
      'scan error copy ships in every full locale catalog',
      () => {
        const keys = [
          'readImage',
          'connection',
          'unavailable',
          'generic',
          'imageTooLarge',
          'timeout',
          'quotaExceeded',
          'unauthenticated',
          'badRequest',
          'parseFailed',
          'internal',
          'providerOverloaded',
          'rateLimited',
        ];
        for (const locale of ['en', 'es-419', 'pt-BR']) {
          const errors = JSON.parse(
            readFileSync(
              join(root, 'src/i18n/locales', locale, 'errors.json'),
              'utf8',
            ),
          );
          for (const key of keys) {
            assert.equal(
              typeof errors.scan?.[key],
              'string',
              `${locale} must ship errors.scan.${key}`,
            );
            assert.ok(
              errors.scan[key].length > 0,
              `${locale} errors.scan.${key} must not be empty`,
            );
          }
        }
        const en = JSON.parse(
          readFileSync(join(root, 'src/i18n/locales/en/errors.json'), 'utf8'),
        );
        assert.ok(
          en.scan.providerOverloaded.includes('busy'),
          'English must not ship the Spanish saturation copy',
        );
      },
    );

    await test(
      'all 7 error codes are handled in the switch statement',
      () => {
        const expectedCodes = [
          'quota_exceeded',
          'unauthenticated',
          'bad_request',
          'parse_failed',
          'internal',
          'provider_overloaded',
          'rate_limited',
        ];
        for (const code of expectedCodes) {
          assert.ok(
            apiSrc.includes(`case '${code}'`),
            `switch must handle code '${code}'`,
          );
        }
      },
    );

    // ------------------------------------------------------------------
    // D. Edge function constants (read from source, no compile needed)
    // ------------------------------------------------------------------

    console.log(
      '\n[tests] D. Edge function constants — documented values\n',
    );

    const edge = readEdgeConstants();

    await test(
      'PARSE_RATE_LIMIT is 30 (mirrors SQL cap in 0022)',
      () => {
        assert.equal(edge.PARSE_RATE_LIMIT, 30);
      },
    );

    await test(
      'SCANS_LIMIT is 15 (mirrors SQL coalesce default)',
      () => {
        assert.equal(edge.SCANS_LIMIT, 15);
      },
    );

    await test(
      'FREE_DEFAULT_LIMIT matches SCANS_LIMIT (client ↔ edge symmetry)',
      () => {
        assert.equal(FREE_DEFAULT_LIMIT, edge.SCANS_LIMIT,
          'FREE_DEFAULT_LIMIT must equal SCANS_LIMIT — both mirror the same SQL default',
        );
      },
    );

    await test(
      'ErrorResponse code union includes rate_limited',
      () => {
        // The edge function's ErrorResponse interface defines the legal
        // code values. Verify rate_limited is part of the union.
        const edgeSrc = readFileSync(
          join(root, 'supabase/functions/parse-ticket/index.ts'),
          'utf8',
        );
        assert.ok(
          edgeSrc.includes("'rate_limited'"),
          'rate_limited must be in the ErrorResponse code union',
        );
      },
    );

    await test(
      'edge function returns retryAfterSeconds on rate_limited',
      () => {
        const edgeSrc = readFileSync(
          join(root, 'supabase/functions/parse-ticket/index.ts'),
          'utf8',
        );
        assert.ok(
          edgeSrc.includes('retryAfterSeconds'),
          'edge must include retryAfterSeconds in rate_limited response',
        );
      },
    );

    // ------------------------------------------------------------------
    // E. Boundary semantics — attempts <= cap → allowed
    // ------------------------------------------------------------------

    console.log(
      '\n[tests] E. Rate-limit boundary semantics (documented contract)\n',
    );

    await test(
      'parse_try_take contract: attempts <= cap → allowed (SQL semantics)',
      () => {
        // The SQL function parse_try_take (0022) returns
        // { allowed: boolean, attempts: number, cap: number }.
        // The edge function checks: if (!limit.allowed) → 429.
        // Pure logic: allowed is true when attempts < cap (SQL bumps first,
        // then compares). The PARSE_RATE_LIMIT const defines the cap.
        //
        // We cannot call the SQL function in a pure test, but we CAN assert
        // the documented boundary: PARSE_RATE_LIMIT = 30 means the 30th
        // attempt in an hour is the last allowed one.
        const cap = edge.PARSE_RATE_LIMIT;
        assert.equal(cap, 30);
        // Boundary: attempt 30 (the 30th) → allowed, 31 → denied
        assert.ok(30 <= cap, 'attempt 30 must be allowed (30 <= 30)');
        assert.ok(31 > cap, 'attempt 31 must be denied (31 > 30)');
      },
    );

    await test(
      'save_receipt contract: ok=false when at cap',
      () => {
        // saveReceipt calls supabase.rpc('save_receipt') — a single
        // transactional RPC that atomically checks the cap, inserts the
        // purchase + items, and increments the scan slot. If any step fails,
        // PL/pgSQL rolls back everything (including the slot increment).
        //
        // The RPC returns { ok: boolean, purchase_id: uuid,
        // scans_used: number, scans_limit: number }.
        // When ok=false → QuotaExceededError is thrown (hard cap).
        const saveBlock = apiSrc.slice(apiSrc.indexOf('async function saveReceipt'));
        assert.ok(
          saveBlock.includes(".rpc('save_receipt'"),
          'saveReceipt must call the save_receipt RPC (single transactional save)',
        );
        assert.ok(
          saveBlock.includes('.single()'),
          'save_receipt (RETURNS TABLE) must be unwrapped with .single() so ok/purchase_id are read from the single row',
        );
        assert.ok(
          saveBlock.includes('data.ok === false'),
          'saveReceipt must check ok === false from save_receipt RPC',
        );
        assert.ok(
          saveBlock.includes('QuotaExceededError'),
          'saveReceipt must throw QuotaExceededError on ok=false',
        );
      },
    );

    await test(
      'saveReceipt no longer calls consume_scan_on_save (atomic RPC replaces two-step)',
      () => {
        const saveBlock = apiSrc.slice(apiSrc.indexOf('async function saveReceipt'));
        assert.ok(
          !saveBlock.includes("rpc('consume_scan_on_save')"),
          'saveReceipt must NOT call consume_scan_on_save (replaced by save_receipt)',
        );
      },
    );
    // ------------------------------------------------------------------
    // saveReceipt — RUNTIME behavior (not source inspection). These exercise
    // the real saveReceipt with an injected .rpc(...).single() result to
    // prove the cap rejection and happy path actually work at runtime.
    // Without them, a regression like accessing rpc.data.foo when PostgREST
    // returns an array would go unnoticed (the default stub returns data:null
    // so saveReceipt throws SAVE_ERROR before reading ok).
    // ------------------------------------------------------------------

    // saveReceipt only — QuotaExceededError is already destructured earlier
    // in this same apiMod scope (section B).
    const { saveReceipt, buildSaveReceiptArgs } = apiMod;

    const minDraft = {
      store_name: '', // empty → no resolveStoreId call
      purchase_date: '2026-08-31',
      total: 20,
      payment_method: 'cash',
      image_url: '', // falsy → no uploadToStorage call
      items: [
        {
          temp_id: 't1',
          name: 'Café',
          quantity: 1,
          unit_price: 20,
          total_price: 20,
          category_id: null,
          is_impulse: false,
          ai_suggested_category_id: null,
        },
      ],
    };

    await test(
      'saveReceipt runtime: ok=false (at cap) → throws QuotaExceededError',
      async () => {
        // .single() unwraps the single RETURNS TABLE row into a flat object.
        globalThis.__rpcResult = {
          data: { ok: false, purchase_id: null, scans_used: 15, scans_limit: 15 },
          error: null,
        };
        let threw = false;
        try {
          await saveReceipt('user-uuid', minDraft);
        } catch (err) {
          threw = true;
          assert.ok(
            err instanceof QuotaExceededError,
            'must throw QuotaExceededError, got: ' + String(err),
          );
        }
        assert.ok(threw, 'saveReceipt must throw when ok=false (hard cap)');
      },
    );

    await test(
      'saveReceipt runtime: ok=true → returns the purchase_id',
      async () => {
        globalThis.__rpcResult = {
          data: { ok: true, purchase_id: 'purchase-123', scans_used: 1, scans_limit: 15 },
          error: null,
        };
        const res = await saveReceipt('user-uuid', minDraft);
        assert.deepEqual(res, { id: 'purchase-123' });
      },
    );

    await test(
      'saveReceipt (household member) invalidates the household chart series cache',
      async () => {
        const { useHouseholdStore } = await load('lib-stubs/use-household-store.js');
        globalThis.__rpcResult = {
          data: { ok: true, purchase_id: 'purchase-household', scans_used: 1, scans_limit: 15 },
          error: null,
        };
        globalThis.__invalidateCalls = [];
        useHouseholdStore.setHousehold({ id: 'h-1' });
        try {
          await saveReceipt('user-uuid', minDraft);
        } finally {
          useHouseholdStore.setHousehold(null);
        }
        assert.ok(
          globalThis.__invalidateCalls.some(
            (key) => key[0] === 'household-chart-series' && key[1] === 'h-1',
          ),
          'a household scan save must invalidate its household-scoped chart series',
        );
      },
    );

    await test(
      'scan flow persists origin false: seam emits p_is_manual=false for a scanned draft',
      async () => {
        // The scanned draft NEVER sets is_manual (migration 0029, D4) — the
        // shared seam must emit p_is_manual=false so the RPC persists the
        // ticket as scanned. Manual entries only reach the RPC via
        // buildManualDraft (is_manual: true), asserted in test-manual-receipt.
        const res = await buildSaveReceiptArgs('user-uuid', minDraft);
        assert.equal(res.args.p_is_manual, false);
        // The arg is emitted even when the draft omits the field (the
        // overload resolves by explicit named arg — 7-key payload, matching
        // the 7-param f7 whenever the draft carries no unit).
        assert.ok('p_is_manual' in res.args);
      },
    );

    await test(
      'scan flow carries the detected unit: seam emits p_currency when draft.currency is set',
      async () => {
        // A scan CAN detect a unit (REQ-LIST-2 / REQ-8): the edge returns
        // `currency`, the draft seeds it, and the seam must forward it so
        // save_receipt persists the receipt's own denomination (8-arg route,
        // shape A — see migration 0042's header).
        const res = await buildSaveReceiptArgs('user-uuid', {
          ...minDraft,
          currency: 'USD',
        });
        assert.equal(
          res.args.p_currency,
          'USD',
          'a detected unit must reach the RPC args as p_currency',
        );
      },
    );

    await test(
      'scan flow without a detected unit keeps the 7-key payload (p_currency omitted)',
      async () => {
        // The common path (no unit on the receipt): the key must be ABSENT,
        // not null — an explicit null would be an 8-key call (f8), while the
        // deployed contract for unit-less drafts is 7-key (f7 -> column
        // default NULL). REQ-8 #2: no unit detected -> nothing persisted.
        const res = await buildSaveReceiptArgs('user-uuid', minDraft);
        assert.ok(
          !('p_currency' in res.args),
          'no detected unit -> p_currency must be absent from the payload',
        );
        assert.equal(
          Object.keys(res.args).length,
          7,
          'the unit-less wire payload stays exactly 7 keys',
        );
      },
    );

    await test(
      'scan flow seeds draft.currency from the parsed receipt (prompt -> ReceiptDraft)',
      async () => {
        // useScanTicket is a React hook (unrunnable in node) — pinned at the
        // source level like the other wiring pins: the parsed unit must be
        // written into the draft in the SAME single updateDraft that seeds
        // the rest, otherwise a detected CLP dies at the review screen and
        // the save falls back to the viewer currency (breaking REQ-8 #1).
        const hookSrc = readFileSync(
          join(root, 'src/features/tickets/hooks/useScanTicket.ts'),
          'utf8',
        );
        assert.ok(
          hookSrc.includes('currency: parsed.currency'),
          'useScanTicket must seed draft.currency from the parsed receipt',
        );
      },
    );

    await test(
      'scan save seam fetches categories scoped to global + caller (or-filter, PR1)',
      async () => {
        // The scan flow shares the save seam, so its categories read must
        // carry the same user-scoped or-filter as the manual flow (migration
        // 0032): another user's custom slug can never collide into the map.
        globalThis.__fromCalls = [];
        await buildSaveReceiptArgs('user-uuid', minDraft);
        const catCalls = globalThis.__fromCalls.filter((c) => c.table === 'categories');
        const orCall = catCalls.find((c) => c.method === 'or');
        assert.ok(orCall, 'categories fetch must use .or(...) to scope global + own rows');
        assert.equal(
          orCall.args[0],
          'user_id.is.null,user_id.eq.user-uuid',
          'or-filter must be user_id.is.null,user_id.eq.<userId>',
        );
      },
    );

    await test(
      'scan save seams map item categories user-pick → AI → otros (round-trip, PR 5)',
      async () => {
        // The scan review flow saves through buildSaveReceiptArgs (fresh
        // scan) AND updateReceipt (edit). Both resolve the draft's SLUG-level
        // category to a uuid FK with the same preference order: the user's
        // pick first, then the AI suggestion, then the canonical 'otros'
        // (NULLs never persist — null default → otros; canonical unchanged).
        // The from-path stub resolves category rows to null on purpose, so
        // this contract is pinned at the source level.
        const apiSrc = readFileSync(
          join(root, 'src/features/tickets/api.ts'),
          'utf8',
        );
        assert.ok(
          apiSrc.includes("categoryIds[item.category_id ?? '']"),
          'the save seam must prefer the user-picked category slug',
        );
        assert.ok(
          apiSrc.includes("categoryIds[item.ai_suggested_category_id ?? '']"),
          'the save seam must fall back to the AI suggestion',
        );
        assert.equal(
          (apiSrc.match(/categoryIds\['otros'\]/g) ?? []).length,
          2,
          'BOTH buildSaveReceiptArgs AND updateReceipt must end on the canonical otros fallback (null default -> otros, canonical unchanged)',
        );
      },
    );
  } else {
    console.log(
      '\n[tests] B-D SKIPPED: api.ts failed to import (see FATAL warning above)\n',
    );
  }

  // ------------------------------------------------------------------
  // Summary
  // ------------------------------------------------------------------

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
