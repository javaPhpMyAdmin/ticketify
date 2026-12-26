#!/usr/bin/env node
/**
 * Node harness for the pure month-to-date run-rate aggregation
 * (`src/features/home/lib/runRate.ts`, spec `monthly-run-rate`).
 *
 * Contract (recent 14-day median, no baseline/delta):
 *  - projection = MTD + median(last 14 calendar days of current month, zero-filled) * daysRemaining
 *  - window clamped to current month start (no previous-month mix)
 *  - missing days in window count as 0
 *  - pure median (no trimming); all-zero window => projection == MTD (valid when gate passes)
 *  - gates: current-month row exists, >=3 spend days on/before referenceDate
 *  - no previous-month baseline rows required
 *
 * Deterministic: no clock, fixed `YYYY-MM-DD` referenceDate fixtures.
 *
 * Usage: pnpm test:run-rate
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const tscBin = require.resolve('typescript/bin/tsc');
const harnessConfig = join(__dirname, 'tsconfig.run-rate-test.json');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'run-rate-test-'));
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

function installRequireHook() {
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function rewrittenResolve(request, ...rest) {
    if (request === '@/lib/supabase') {
      request = join(outDir, 'scripts', 'test-stubs', 'supabase.js');
    } else if (request === '@/lib/supabase/storage-adapter') {
      request = join(outDir, 'scripts', 'test-stubs', 'storage-adapter.js');
    } else if (request === 'expo-localization') {
      request = join(outDir, 'scripts', 'test-stubs', 'expo-localization.js');
    } else if (request === 'react-native') {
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

/** One `monthly_user_totals` cache row (migration 0015 shape). */
function makeCacheRow(overrides) {
  return {
    user_id: 'test-user-id',
    year_month: '2026-09',
    total: 0,
    category_totals: {},
    store_totals: {},
    daily_totals: {},
    items_count: 0,
    updated_at: '2026-09-30T00:00:00Z',
    ...overrides,
  };
}

/**
 * `daily_totals` with the same value on days 1..N of a month key —
 * `dailyRange('2026-09', 8, 900)` → `{ '2026-09-01': 900, …, '2026-09-08': 900 }`.
 */
function dailyRange(monthKey, days, value) {
  const totals = {};
  for (let day = 1; day <= days; day += 1) {
    totals[`${monthKey}-${String(day).padStart(2, '0')}`] = value;
  }
  return totals;
}

async function run() {
  console.log('\n[tests] compiling run-rate modules…');
  await compile();
  globalThis.__DEV__ = false;
  installRequireHook();
  console.log('[tests] loading compiled modules…');

  const runRateMod = await load('src/features/home/lib/runRate.js');
  const aggregate = (rows, referenceDate) =>
    runRateMod.aggregateRunRate(rows, referenceDate);

  console.log('\n[tests] recent 14-day median projection\n');

  await test('1. front-loaded month projects by recent median, not month-to-date average', () => {
    // Spec example shape: MTD 41963, day 23 of 30-day month, last-14 median 200 => 43363.
    // Front-loaded early days + 200/day for the last 14 days (10..23).
    const daily = {
      '2026-09-01': 20000,
      '2026-09-02': 15000,
      '2026-09-03': 4163,
    };
    for (let d = 10; d <= 23; d += 1) daily[`2026-09-${String(d).padStart(2, '0')}`] = 200;
    // MTD = 20000 + 15000 + 4163 + (14 * 200) = 41963
    const row = makeCacheRow({ year_month: '2026-09', daily_totals: daily });

    const result = aggregate([row], '2026-09-23');
    assert.deepEqual(result, { mtd: 41963, projection: 43363 });
    // Must NOT equal linear full-average projection (41963/23)*30.
    assert.notEqual(result.projection, (41963 / 23) * 30);
  });

  await test('2. window clamps to current month start on early month (no previous-month days)', () => {
    // Reference 2026-09-05 => window is 2026-09-01..2026-09-05 only (5 days).
    // August data must be ignored. Missing days inside range count as 0.
    const sep = makeCacheRow({
      year_month: '2026-09',
      daily_totals: {
        '2026-09-01': 100,
        '2026-09-02': 100,
        '2026-09-05': 100,
        // 03,04 missing => 0
      },
    });
    const aug = makeCacheRow({
      year_month: '2026-08',
      daily_totals: dailyRange('2026-08', 31, 9999),
    });
    const result = aggregate([sep, aug], '2026-09-05');
    // MTD = 300. Window [100,100,0,0,100] sorted [0,0,100,100,100], median = 100.
    // daysRemaining = 30-5 = 25. projection = 300 + 100*25 = 2800.
    assert.deepEqual(result, { mtd: 300, projection: 2800 });
  });

  await test('3. missing calendar days inside the last-14 window count as zero', () => {
    // Reference 2026-09-20, window 2026-09-07..2026-09-20 (14 days).
    // Only 09-18=300 and 09-20=900 present; rest 0 => [0,0,0,0,0,0,0,0,0,0,0,0,300,900], median=(0+0)/2=0.
    const row = makeCacheRow({
      year_month: '2026-09',
      daily_totals: {
        '2026-09-18': 300,
        '2026-09-20': 900,
        // add a third spend day outside window so >=3 gate passes
        '2026-09-01': 100,
      },
    });
    const result = aggregate([row], '2026-09-20');
    // MTD = 100 + 300 + 900 = 1300. Median over 12 zeros + 300 + 900 = 0.
    // daysRemaining = 10. projection = 1300 + 0*10 = 1300.
    assert.deepEqual(result, { mtd: 1300, projection: 1300 });
  });

  await test('4. pure median uses no outlier trimming (even window)', () => {
    // Reference 2026-09-15 (15th day), window 09-02..09-15 (14 days).
    // Values: 10,10,10,10,10,10,10,1000,10,10,10,10,10,10 => sorted has 1000 at end, median is avg of 7th/8th (10,10)=10.
    const totals = {};
    for (let d = 2; d <= 15; d += 1) totals[`2026-09-${String(d).padStart(2, '0')}`] = 10;
    totals['2026-09-09'] = 1000; // outlier stays in window
    // ensure >=3 spend days total (all are spend days)
    const row = makeCacheRow({ year_month: '2026-09', daily_totals: totals });
    const result = aggregate([row], '2026-09-15');
    const mtd = Object.values(totals).reduce((s, v) => s + v, 0); // 13*10 + 1000 = 1130
    // sorted: [10,10,10,10,10,10,10,10,10,10,10,10,10,1000], median=(10+10)/2=10
    assert.deepEqual(result, { mtd, projection: mtd + 10 * (30 - 15) });
  });

  await test('4b. pure median averages middle two values for even-sized window', () => {
    // Early month: reference 2026-09-04, window 01..04 (4 values) => [10,20,30,40], median=25.
    const row = makeCacheRow({
      year_month: '2026-09',
      daily_totals: {
        '2026-09-01': 10,
        '2026-09-02': 40,
        '2026-09-03': 20,
        '2026-09-04': 30,
      },
    });
    const result = aggregate([row], '2026-09-04');
    assert.deepEqual(result, { mtd: 100, projection: 100 + 25 * (30 - 4) });
  });

  await test('5. all-zero recent window yields projection == MTD when >=3 spend-days gate passes', () => {
    // Spend days happened earlier (01-03), recent 14-day window (07-20) is all zeros.
    const row = makeCacheRow({
      year_month: '2026-09',
      daily_totals: {
        '2026-09-01': 500,
        '2026-09-02': 500,
        '2026-09-03': 500,
      },
    });
    const result = aggregate([row], '2026-09-20');
    assert.deepEqual(result, { mtd: 1500, projection: 1500 });
  });

  await test('6. visibility gate hides when fewer than 3 spend days', () => {
    const twoDays = makeCacheRow({
      year_month: '2026-09',
      daily_totals: { '2026-09-01': 1000, '2026-09-02': 900 },
    });
    assert.equal(aggregate([twoDays], '2026-09-02'), null);

    const threeDays = makeCacheRow({
      year_month: '2026-09',
      daily_totals: { '2026-09-01': 1000, '2026-09-02': 900, '2026-09-03': 800 },
    });
    assert.deepEqual(aggregate([threeDays], '2026-09-03'), {
      mtd: 2700,
      projection: 2700 + 900 * (30 - 3), // window [1000,900,800] median 900
    });
  });

  await test('7. visibility gate hides when current-month row is missing or daily_totals empty', () => {
    assert.equal(aggregate([], '2026-09-08'), null);
    const empty = makeCacheRow({ year_month: '2026-09', total: 0, daily_totals: {} });
    assert.equal(aggregate([empty], '2026-09-08'), null);
  });

  await test('8. no previous-month baseline rows required', () => {
    const row = makeCacheRow({
      year_month: '2026-09',
      daily_totals: { '2026-09-01': 100, '2026-09-02': 100, '2026-09-03': 100 },
    });
    const result = aggregate([row], '2026-09-03');
    assert.deepEqual(result, { mtd: 300, projection: 300 + 100 * (30 - 3) });
  });

  await test('9. future-day entries and foreign-month keys are ignored for spend-day count/MTD/window', () => {
    const row = makeCacheRow({
      year_month: '2026-09',
      daily_totals: {
        '2026-09-01': 100,
        '2026-09-02': 100,
        '2026-09-03': 100,
        '2026-09-12': 9999, // future relative to reference
        '2026-08-03': 5000, // foreign month
        '2026-10-01': 5000, // foreign month
      },
    });
    const result = aggregate([row], '2026-09-03');
    assert.deepEqual(result, { mtd: 300, projection: 300 + 100 * (30 - 3) });
  });

  await test('10. projection rounds nothing implicitly except median even-average; result is deterministic', () => {
    // even window median can be fractional: [0,0,0,1] => 0, [0,0,1,2] => 0.5
    const row = makeCacheRow({
      year_month: '2026-09',
      daily_totals: {
        '2026-09-01': 2,
        '2026-09-02': 1,
        '2026-09-03': 0, // explicit zero still counts as day entry but not spend-day; missing is also 0
      },
    });
    // spend days on/before ref are 01 and 02 only (value>0) => 2 spend days => hidden
    assert.equal(aggregate([row], '2026-09-03'), null);

    const row2 = makeCacheRow({
      year_month: '2026-09',
      daily_totals: {
        '2026-09-01': 2,
        '2026-09-02': 1,
        '2026-09-04': 1,
      },
    });
    // ref 04, window 01..04 values [2,1,0,1] sorted [0,1,1,2] median 1. MTD=4. daysRemaining=26.
    const result = aggregate([row2], '2026-09-04');
    assert.deepEqual(result, { mtd: 4, projection: 4 + 1 * 26 });
  });

  console.log(`\n[tests] ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
  rmSync(workdir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
