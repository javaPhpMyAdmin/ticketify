#!/usr/bin/env node
/**
 * Node harness for the pure Spanish formatters (`src/lib/format.ts`).
 *
 * Compiles the module into a temp directory with an isolated tsconfig (same
 * mechanism as test-auth/test-features) and asserts the formatting contract
 * with FIXED inputs — no `Intl`, no real clock:
 *
 *   - formatCurrency: UYU renders with the $ symbol, negatives prefixed,
 *     unknown codes fall back to "CODE ",
 *   - formatShortDate: day-first "12 ago" (Spanish convention), date-only
 *     strings parsed in LOCAL time (a UTC parse of '2026-08-01' renders
 *     "31 jul" under UTC-x zones — the regression this pins),
 *   - formatTime: 12-hour "02:30 p. m." / "12:00 a. m.",
 *   - formatRelativeDay: Hoy / Ayer / short date against an explicit `now`,
 *   - formatYearMonth: locale-first — "ago 2026" (es-AR/PT-BR) /
 *     "Aug 2026" (en) short; "Agosto de 2026" full + capitalize
 *     (es-AR/pt-BR connector " de ", en plain space).
 *   - formatDayMonth: day + full month per locale — "3 de agosto"
 *     (es-AR/pt-BR), "August 3" (en),
 *   - formatMonthYear: short month + year from the LOCAL calendar month
 *     (a UTC string slice of a full timestamptz would render the wrong
 *     month); the es-AR September pin "sep 2026" documents the deliberate
 *     sep-vs-Intl-"sept" choice,
 *   - todayLocalISO: today's local calendar date (compared against a
 *     locally-constructed date, never a UTC slice).
 *
 * The module has no imports, so no `@/` remap hook is needed. The TZ is
 * pinned to America/Montevideo (UTC-3) so the date-only assertions are
 * deterministic regardless of the runner's zone.
 *
 * Usage: pnpm test:format
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import Module from 'node:module';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const tscBin = require.resolve('typescript/bin/tsc');
const harnessConfig = join(__dirname, 'tsconfig.format-test.json');
const i18next = require(require.resolve('i18next'));

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'format-test-'));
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

function compile() {
  execFileSync(
    process.execPath,
    [tscBin, '-p', harnessConfig, '--outDir', outDir],
    { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] },
  );
}

/** `quota-dialog-copy.ts` imports `@/lib/format` — remap to compiled output. */
function installRequireHook() {
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function rewrittenResolve(request, ...rest) {
    if (request.startsWith('@/')) {
      request = join(outDir, 'src', `${request.slice(2)}.js`);
    }
    return originalResolve.call(this, request, ...rest);
  };
}

const FULL_LOCALES = ['en', 'es-419', 'pt-BR'];
/** Full locales plus the sparse pt-PT override loaded for the format tests. */
const RESOURCE_LOCALES = [...FULL_LOCALES, 'pt-PT'];

function loadCatalogs() {
  const resources = {};
  for (const lng of RESOURCE_LOCALES) {
    resources[lng] = {};
    const dir = join(root, 'src', 'i18n', 'locales', lng);
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      resources[lng][file.replace(/\.json$/, '')] = JSON.parse(
        readFileSync(join(dir, file), 'utf8'),
      );
    }
  }
  return resources;
}

async function translatorFor(lng) {
  const instance = i18next.createInstance();
  await instance.init({
    lng,
    resources: loadCatalogs(),
    fallbackLng: {
      en: ['en'],
      'es-419': ['en'],
      'pt-BR': ['en'],
      'pt-PT': ['pt-BR', 'en'],
    },
    interpolation: { escapeValue: false },
    initImmediate: false,
  });
  return (key, options) => instance.t(key, options);
}

async function run() {
  console.log('\n[tests] compiling format module…');
  compile();
  installRequireHook();
  // Pin the zone so the date-only local-parse assertions are deterministic
  // on any machine (Node honors mid-process TZ changes on POSIX).
  process.env.TZ = 'America/Montevideo';
  console.log('[tests] loading compiled module…');
  const fmt = await import(pathToFileURL(join(outDir, 'src', 'lib', 'format.js')).href);
  const quota = await import(
    pathToFileURL(
      join(outDir, 'src', 'features', 'home', 'quota-dialog-copy.js'),
    ).href
  );

  await test('formatShortDate → day-first "12 Ago." (capitalized month + period)', () => {
    const iso = new Date(2026, 7, 12, 14, 30).toISOString();
    assert.equal(fmt.formatShortDate(iso), '12 Ago. ');
  });

  await test('formatShortDate returns input on invalid date', () => {
    assert.equal(fmt.formatShortDate('not-a-date'), 'not-a-date');
  });

  await test('formatShortDate parses date-only strings in LOCAL time, not UTC', () => {
    // Under TZ=America/Montevideo (UTC-3) `new Date('2026-08-01')` is UTC
    // midnight → Jul 31 21:00 local → "31 jul". The local parse must stay
    // on the right calendar day: "1 Ago. ".
    assert.equal(fmt.formatShortDate('2026-08-01'), '1 Ago. ');
  });

  await test('formatTime → "02:30 p. m."', () => {
    const iso = new Date(2026, 7, 12, 14, 30).toISOString();
    assert.equal(fmt.formatTime(iso), '02:30 p. m.');
  });

  await test('formatTime → "12:00 a. m." for midnight', () => {
    const iso = new Date(2026, 7, 12, 0, 0).toISOString();
    assert.equal(fmt.formatTime(iso), '12:00 a. m.');
  });

  await test('formatRelativeDay → "Hoy" for the same day', () => {
    const now = new Date(2026, 7, 12, 9, 0);
    const iso = new Date(2026, 7, 12, 14, 30).toISOString();
    assert.equal(fmt.formatRelativeDay(iso, now), 'Hoy');
  });

  await test('formatRelativeDay → "Ayer" for the previous day', () => {
    const now = new Date(2026, 7, 12, 9, 0);
    const iso = new Date(2026, 7, 11, 14, 30).toISOString();
    assert.equal(fmt.formatRelativeDay(iso, now), 'Ayer');
  });

  await test('formatRelativeDay → short date for older days', () => {
    const now = new Date(2026, 7, 12, 9, 0);
    const iso = new Date(2026, 7, 10, 14, 30).toISOString();
    assert.equal(fmt.formatRelativeDay(iso, now), '10 Ago. ');
  });

  await test('formatRelativeDay treats a date-only string as a local day', () => {
    const now = new Date(2026, 7, 1, 12, 0);
    // A UTC parse of '2026-08-01' lands on Jul 31 in UTC-3 → "31 jul";
    // the local parse keeps "Hoy".
    assert.equal(fmt.formatRelativeDay('2026-08-01', now), 'Hoy');
  });

  await test('todayLocalISO returns today in local calendar time, not UTC', () => {
    const local = new Date();
    const expected = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
    assert.equal(fmt.todayLocalISO(), expected);
  });

  await test('formatYearMonth short es-AR → "ago 2026"', () => {
    assert.equal(fmt.formatYearMonth('es-AR', '2026-08'), 'ago 2026');
  });

  await test('formatYearMonth short en + capitalize → "Aug 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('en', '2026-08', { capitalize: true }),
      'Aug 2026',
    );
  });

  await test('formatYearMonth short pt-BR → "ago 2026"', () => {
    assert.equal(fmt.formatYearMonth('pt-BR', '2026-08'), 'ago 2026');
  });

  await test('formatYearMonth full + capitalize es-AR → "Agosto de 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('es-AR', '2026-08', { full: true, capitalize: true }),
      'Agosto de 2026',
    );
  });

  await test('formatYearMonth full + capitalize en → "August 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('en', '2026-08', { full: true, capitalize: true }),
      'August 2026',
    );
  });

  await test('formatYearMonth full + capitalize pt-BR → "Agosto de 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('pt-BR', '2026-08', { full: true, capitalize: true }),
      'Agosto de 2026',
    );
  });

  await test('formatYearMonth full lowercase en → "august 2026"', () => {
    assert.equal(fmt.formatYearMonth('en', '2026-08', { full: true }), 'august 2026');
  });

  // Array-edge coverage: month names index `date.getMonth()` (0-based), so
  // January (index 0) and December (index 11) are the off-by-one corners.
  // Pins both edges for all three locales, short and full + capitalize.

  await test('formatYearMonth short es-AR January → "ene 2026"', () => {
    assert.equal(fmt.formatYearMonth('es-AR', '2026-01'), 'ene 2026');
  });

  await test('formatYearMonth short es-AR December → "dic 2026"', () => {
    assert.equal(fmt.formatYearMonth('es-AR', '2026-12'), 'dic 2026');
  });

  await test('formatYearMonth full + capitalize es-AR January → "Enero de 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('es-AR', '2026-01', { full: true, capitalize: true }),
      'Enero de 2026',
    );
  });

  await test('formatYearMonth full + capitalize es-AR December → "Diciembre de 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('es-AR', '2026-12', { full: true, capitalize: true }),
      'Diciembre de 2026',
    );
  });

  await test('formatYearMonth short + capitalize en January → "Jan 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('en', '2026-01', { capitalize: true }),
      'Jan 2026',
    );
  });

  await test('formatYearMonth short + capitalize en December → "Dec 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('en', '2026-12', { capitalize: true }),
      'Dec 2026',
    );
  });

  await test('formatYearMonth full + capitalize en January → "January 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('en', '2026-01', { full: true, capitalize: true }),
      'January 2026',
    );
  });

  await test('formatYearMonth full + capitalize en December → "December 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('en', '2026-12', { full: true, capitalize: true }),
      'December 2026',
    );
  });

  await test('formatQuotaRenewalLabel mid-year → "the 1st of July 2026"', () => {
    assert.equal(
      fmt.formatQuotaRenewalLabel(
        'the 1st of {{month}} {{year}}',
        'July',
        new Date('2026-06-15T12:00:00Z'),
      ),
      'the 1st of July 2026',
    );
  });

  await test('formatQuotaRenewalLabel January → "the 1st of February 2026"', () => {
    assert.equal(
      fmt.formatQuotaRenewalLabel(
        'the 1st of {{month}} {{year}}',
        'February',
        new Date('2026-01-01T00:00:00Z'),
      ),
      'the 1st of February 2026',
    );
  });

  await test('formatQuotaRenewalLabel December rolls to "the 1st of January 2027"', () => {
    assert.equal(
      fmt.formatQuotaRenewalLabel(
        'the 1st of {{month}} {{year}}',
        'January',
        new Date('2026-12-31T23:00:00Z'),
      ),
      'the 1st of January 2027',
    );
  });

  await test('quota renewal date arithmetic is single-sourced in format.ts', () => {
    const source = readFileSync(join(root, 'src', 'lib', 'format.ts'), 'utf8');
    const arithmetic =
      source.match(
        /Date\.UTC\(\s*now\.getUTCFullYear\(\),\s*now\.getUTCMonth\(\) \+ 1,\s*1\s*\)/g,
      ) ?? [];
    assert.equal(
      arithmetic.length,
      1,
      'the first-of-next-month UTC expression must appear exactly once',
    );
  });

  await test('both renewal helpers derive month and year from the shared date', () => {
    const source = readFileSync(join(root, 'src', 'lib', 'format.ts'), 'utf8');
    assert.match(source, /function nextQuotaRenewalUtcDate\(/);
    assert.equal(
      (source.match(/nextQuotaRenewalUtcDate\(now\)/g) ?? []).length,
      2,
      'month index and year must both come from the shared renewal date',
    );
  });

  await test('formatYearMonth short pt-BR January → "jan 2026"', () => {
    assert.equal(fmt.formatYearMonth('pt-BR', '2026-01'), 'jan 2026');
  });

  await test('formatYearMonth short pt-BR December → "dez 2026"', () => {
    assert.equal(fmt.formatYearMonth('pt-BR', '2026-12'), 'dez 2026');
  });

  await test('formatYearMonth full + capitalize pt-BR January → "Janeiro de 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('pt-BR', '2026-01', { full: true, capitalize: true }),
      'Janeiro de 2026',
    );
  });

  await test('formatYearMonth full + capitalize pt-BR December → "Dezembro de 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('pt-BR', '2026-12', { full: true, capitalize: true }),
      'Dezembro de 2026',
    );
  });

  await test('formatYearMonth returns input on malformed year-month', () => {
    assert.equal(fmt.formatYearMonth('es-AR', '2026-13'), '2026-13');
  });

  // formatDayMonth — day + full month, locale tables only (no Intl).

  await test('formatDayMonth es-AR → "3 de agosto" (day-first, lowercase month)', () => {
    assert.equal(fmt.formatDayMonth('es-AR', '2026-08-03'), '3 de agosto');
  });

  await test('formatDayMonth en → "August 3" (month-first, title-cased)', () => {
    assert.equal(fmt.formatDayMonth('en', '2026-08-03'), 'August 3');
  });

  await test('formatDayMonth pt-BR → "3 de agosto" (day-first, lowercase month)', () => {
    assert.equal(fmt.formatDayMonth('pt-BR', '2026-08-03'), '3 de agosto');
  });

  // formatMonthYear — short month + year derived from LOCAL calendar fields.

  await test('formatMonthYear es-AR date-only → "ago 2026"', () => {
    assert.equal(fmt.formatMonthYear('es-AR', '2026-08-01'), 'ago 2026');
  });

  await test('formatMonthYear en date-only → "Aug 2026"', () => {
    assert.equal(fmt.formatMonthYear('en', '2026-08-01'), 'Aug 2026');
  });

  await test('formatMonthYear pt-BR date-only → "ago 2026"', () => {
    assert.equal(fmt.formatMonthYear('pt-BR', '2026-08-01'), 'ago 2026');
  });

  // pt-PT reuses the pt-BR month/weekday tables and connectors — these pin the
  // European-Portuguese locale onto the SAME code path (no format engine split).
  await test('formatYearMonth short pt-PT → "ago 2026" (reuses pt-BR tables)', () => {
    assert.equal(fmt.formatYearMonth('pt-PT', '2026-08'), 'ago 2026');
  });

  await test('formatYearMonth full + capitalize pt-PT → "Agosto de 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('pt-PT', '2026-08', { full: true, capitalize: true }),
      'Agosto de 2026',
    );
  });

  await test('formatDayMonth pt-PT → "3 de agosto" (day-first, lowercase month)', () => {
    assert.equal(fmt.formatDayMonth('pt-PT', '2026-08-03'), '3 de agosto');
  });

  await test('formatMonthYear pt-PT date-only → "ago 2026"', () => {
    assert.equal(fmt.formatMonthYear('pt-PT', '2026-08-01'), 'ago 2026');
  });

  await test('formatTime is locale-implicit: pt-PT active language yields the pt-BR time string "02:30 p. m."', async () => {
    // formatTime has no locale parameter; switching the harness i18n to pt-PT
    // proves the shared 12-hour clock the pt-BR cases pin holds for pt-PT too.
    await translatorFor('pt-PT');
    const iso = new Date(2026, 7, 12, 14, 30).toISOString();
    assert.equal(fmt.formatTime(iso), '02:30 p. m.');
  });

  await test('formatMonthYear renders the LOCAL month of a full timestamptz, never the UTC month', () => {
    // TZ=America/Montevideo (UTC-3): 2026-08-01T01:30:00Z is Jul 31 22:30
    // local. A raw `iso.slice(0, 7)` regression read the ISO month and
    // rendered "ago 2026"; the local parse must keep "jul 2026" (same
    // calendar fields the old `toLocaleDateString` call read).
    assert.equal(
      fmt.formatMonthYear('es-AR', '2026-08-01T01:30:00Z'),
      'jul 2026',
    );
  });

  await test('formatMonthYear es-AR September → "sep 2026" (deliberate sep vs Intl sept)', () => {
    // Pins the sept→sep normalization: MONTHS_SHORT_ES[8] = 'sep' is
    // shorter than Intl's 'sept' and matches the `date:monthShort`
    // catalog convention — deliberate, not a drift.
    assert.equal(fmt.formatMonthYear('es-AR', '2026-09-11'), 'sep 2026');
  });

  await test('formatDayMonth returns input on malformed iso', () => {
    assert.equal(fmt.formatDayMonth('es-AR', 'not-a-date'), 'not-a-date');
  });

  await test('formatMonthYear returns input on malformed iso', () => {
    assert.equal(fmt.formatMonthYear('es-AR', 'not-a-date'), 'not-a-date');
  });

  // de-DE (German) locale contract — Slice A type-complete adapters.
  // `SupportedLocale` now carries 'de-DE', so the formatter records must
  // answer for it too. These pin the German values of the month/weekday/
  // connector/relative-day tables WITHOUT changing format logic.
  console.log('\n[tests] de-DE locale records (Slice A)\n');

  await test('formatYearMonth short de-DE → "aug 2026"', () => {
    assert.equal(fmt.formatYearMonth('de-DE', '2026-08'), 'aug 2026');
  });

  await test('formatYearMonth full + capitalize de-DE → "August 2026" (space connector)', () => {
    assert.equal(
      fmt.formatYearMonth('de-DE', '2026-08', { full: true, capitalize: true }),
      'August 2026',
    );
  });

  await test('formatYearMonth full + capitalize de-DE January → "Januar 2026"', () => {
    assert.equal(
      fmt.formatYearMonth('de-DE', '2026-01', { full: true, capitalize: true }),
      'Januar 2026',
    );
  });

  await test('formatYearMonth short de-DE December → "dez 2026"', () => {
    assert.equal(fmt.formatYearMonth('de-DE', '2026-12'), 'dez 2026');
  });

  await test('shortMonthForLocale/fullMonthForLocale de-DE → German month names', () => {
    assert.equal(fmt.shortMonthForLocale('de-DE', 8), 'aug');
    assert.equal(fmt.fullMonthForLocale('de-DE', 8), 'august');
    assert.equal(fmt.shortMonthForLocale('de-DE', 3), 'mär');
    assert.equal(fmt.fullMonthForLocale('de-DE', 3), 'märz');
  });

  await test('weekday helpers de-DE → German weekday names/initials/short labels', () => {
    assert.equal(fmt.fullWeekdayForLocale('de-DE', 1), 'Montag');
    assert.equal(fmt.fullWeekdayForLocale('de-DE', 0), 'Sonntag');
    assert.equal(fmt.weekdayShortForLocale('de-DE', 1), 'Mo');
    assert.equal(fmt.weekdayInitialForLocale('de-DE', 1), 'M');
  });

  await test('formatDate de-DE → "Heute" for the same day', () => {
    const todayISO = '2026-08-12';
    const iso = new Date(2026, 7, 12, 14, 30).toISOString();
    assert.equal(fmt.formatDate('de-DE', iso, { todayISO }), 'Heute');
  });

  await test('formatDate de-DE → "Gestern" for the previous day', () => {
    const todayISO = '2026-08-12';
    const iso = new Date(2026, 7, 11, 14, 30).toISOString();
    assert.equal(fmt.formatDate('de-DE', iso, { todayISO }), 'Gestern');
  });

  await test('formatDate de-DE → "03 aug 2026" for an older day', () => {
    const todayISO = '2026-08-12';
    const iso = new Date(2026, 7, 3, 14, 30).toISOString();
    assert.equal(fmt.formatDate('de-DE', iso, { todayISO }), '03 aug 2026');
  });

  await test('formatMonthYear de-DE date-only → "aug 2026"', () => {
    assert.equal(fmt.formatMonthYear('de-DE', '2026-08-01'), 'aug 2026');
  });

  console.log('\n[tests] localized scan-quota dialog\n');

  const QUOTA_COPY = {
    en: {
      title: 'Free scan limit reached',
      body: 'Your free plan includes 5 scans per month. It renews the 1st of December 2026.',
      primaryLabel: 'Upgrade to Pro',
      secondaryLabel: 'Not now',
      renewal: 'the 1st of December 2026',
      rolloverRenewal: 'the 1st of January 2027',
    },
    'es-419': {
      title: 'Alcanzaste el límite gratuito',
      body: 'Tu plan gratuito incluye 5 escaneos por mes. Se renueva el 1 de Diciembre de 2026.',
      primaryLabel: 'Mejorar a Pro',
      secondaryLabel: 'Ahora no',
      renewal: 'el 1 de Diciembre de 2026',
      rolloverRenewal: 'el 1 de Enero de 2027',
    },
    'pt-BR': {
      title: 'Você atingiu o limite gratuito',
      body: 'Seu plano gratuito inclui 5 escaneamentos por mês. Renova em 1º de Dezembro de 2026.',
      primaryLabel: 'Fazer upgrade para o Pro',
      secondaryLabel: 'Agora não',
      renewal: '1º de Dezembro de 2026',
      rolloverRenewal: '1º de Janeiro de 2027',
    },
  };

  await test('catalogs ship quota dialog keys in en / es-419 / pt-BR', () => {
    for (const lng of FULL_LOCALES) {
      const settings = loadCatalogs()[lng].settings;
      for (const key of [
        'quotaDialogTitle',
        'quotaDialogBody',
        'quotaDialogSecondaryAction',
        'quotaRenewalDate',
        'usageCtaLabel',
      ]) {
        assert.equal(typeof settings[key], 'string', `${lng}.settings.${key}`);
      }
    }
  });

  for (const lng of FULL_LOCALES) {
    await test(`${lng} quota dialog title/body/buttons come from catalogs`, async () => {
      const t = await translatorFor(lng);
      assert.deepEqual(
        quota.buildQuotaDialogCopy(t, 5, new Date('2026-11-15T12:00:00Z')),
        {
          title: QUOTA_COPY[lng].title,
          message: QUOTA_COPY[lng].body,
          primaryLabel: QUOTA_COPY[lng].primaryLabel,
          secondaryLabel: QUOTA_COPY[lng].secondaryLabel,
        },
      );
    });
  }

  for (const lng of FULL_LOCALES) {
    await test(`${lng} renewal month follows locale, including December rollover`, async () => {
      const t = await translatorFor(lng);
      assert.equal(
        quota.getQuotaRenewalDate(t, new Date('2026-11-15T12:00:00Z')),
        QUOTA_COPY[lng].renewal,
      );
      assert.equal(
        quota.getQuotaRenewalDate(t, new Date('2026-12-31T23:00:00Z')),
        QUOTA_COPY[lng].rolloverRenewal,
      );
    });
  }

  await test('renewal math uses UTC, not device local time', async () => {
    const t = await translatorFor('en');
    // 2026-11-30T23:30:00-03:00 is 2026-12-01T02:30:00Z → renews January 2027.
    assert.equal(
      quota.getQuotaRenewalDate(t, new Date('2026-11-30T23:30:00-03:00')),
      'the 1st of January 2027',
    );
  });

  await test('quota gate delegates to localized copy builder', () => {
    const gate = readFileSync(
      join(root, 'src', 'features', 'home', 'hooks', 'useScanQuotaGate.ts'),
      'utf8',
    );
    assert.match(gate, /useTranslation\(\['settings',\s*'date'\]\)/);
    assert.doesNotMatch(gate, /as unknown as QuotaDialogTranslator/);
    assert.match(gate, /const translate = useCallback<QuotaDialogTranslator>\(/);
    assert.match(gate, /buildQuotaDialogCopy\(translate,/);
    assert.doesNotMatch(
      gate,
      /Alcanzaste el límite gratuito|Mejorar a Pro|Ahora no|formatQuotaRenewalLabel\(\)/,
    );
    assert.match(gate, /\}, \[usage, isPro, userId, translate\]\)/);
  });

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
