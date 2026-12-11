#!/usr/bin/env node
/**
 * Node harness for the device-locale detector (`src/i18n/detector.ts`,
 * PR 1, REQ-2 / NFR-4). The detector is a pure function exported from
 * a module that pulls in ZERO runtime dependencies — only the type
 * `SupportedLocale` from the module's barrel. We compile the file
 * directly with `tsc` and assert the core-language mapping cases from
 * the spec / design.md AD-1.
 *
 * FIVE locales, not three. This file owns the LANGUAGE half of the
 * table (`en` / `pt-BR` / bare Spanish and the default); the regional
 * half — `es-AR`, `es-419`, `es-ES`, the `regionCode` argument and the
 * viability thresholds — lives in `test-detector-regional.mjs`, which
 * shares this compile step.
 *
 * The three most important expectations changed when the neutral Spanish
 * base was introduced, and all three were WRONG before:
 *
 *   • `es-MX` → `es-419`, not `es-AR`. The old table routed every Latin
 *     American reader to Argentine voseo because voseo was the only
 *     Spanish catalog that existed.
 *   • unknown tags → `en`, not `es-AR`. The default is the locale every
 *     fallback chain terminates in; a French or Japanese reader must not
 *     be handed Argentine copy.
 *   • `DEFAULT_LOCALE` is `en`, mirroring `fallbackLng` in `config.ts`.
 *
 * Determinism: no clock, no `Intl`, no environment — every case is a
 * fixed input → fixed output pair. The module imports the empty
 * `localeSecureStore` chain only via its public type surface; the
 * runtime graph is the detector file alone.
 *
 * Usage: pnpm test:i18n-detector
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const tscBin = require.resolve('typescript/bin/tsc');
const harnessConfig = join(__dirname, 'tsconfig.i18n-detector-test.json');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'i18n-detector-test-'));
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

async function run() {
  console.log('\n[tests] compiling detector module…');
  compile();
  console.log('[tests] loading compiled module…');
  const mod = await import(
    pathToFileURL(join(outDir, 'src/i18n/detector.js')).href
  );

  console.log('\n[tests] REQ-2 mapping cases\n');

  await test('pt-BR → pt-BR', () => {
    assert.equal(mod.detectLocale('pt-BR'), 'pt-BR');
  });

  await test('pt-PT → pt-PT (European Portuguese override)', () => {
    assert.equal(mod.detectLocale('pt-PT'), 'pt-PT');
  });

  await test('pt_PT (underscore) → pt-PT', () => {
    assert.equal(mod.detectLocale('pt_PT'), 'pt-PT');
  });

  await test('bare pt → pt-BR (Portuguese base)', () => {
    assert.equal(mod.detectLocale('pt'), 'pt-BR');
  });

  await test('pt-AO → pt-BR (non-PT Portuguese region falls to base)', () => {
    assert.equal(mod.detectLocale('pt-AO'), 'pt-BR');
  });

  await test('explicit regionCode PT wins for bare pt tag', () => {
    assert.equal(mod.detectLocale('pt', 'PT'), 'pt-PT');
  });

  await test('explicit regionCode BR keeps bare pt on pt-BR base', () => {
    assert.equal(mod.detectLocale('pt', 'BR'), 'pt-BR');
  });

  await test('en-US → en (any English tag maps to en)', () => {
    assert.equal(mod.detectLocale('en-US'), 'en');
  });

  await test('en-GB → en', () => {
    assert.equal(mod.detectLocale('en-GB'), 'en');
  });

  await test('es-AR → es-AR', () => {
    assert.equal(mod.detectLocale('es-AR'), 'es-AR');
  });

  await test('es-MX → es-419 (Latin America gets the NEUTRAL base, never voseo)', () => {
    assert.equal(mod.detectLocale('es-MX'), 'es-419');
  });

  // French and Italian route at the LANGUAGE level: every `fr-*` / `it-*` tag
  // collapses to the single shipped variant (`fr-FR` / `it-IT`) — the same
  // shape as `pt`/`en`. Region variants (`fr-CA`, `it-CH`) and a bare tag MUST
  // NOT fall through to `en`; that would hand a French or Italian reader
  // English copy. An unsupported language (`de-DE`) still falls back to `en`.
  await test('fr-FR → fr-FR', () => {
    assert.equal(mod.detectLocale('fr-FR'), 'fr-FR');
  });

  await test('fr-CA → fr-FR (region variant collapses to the shipped French locale)', () => {
    assert.equal(mod.detectLocale('fr-CA'), 'fr-FR');
  });

  await test('fr-BE → fr-FR', () => {
    assert.equal(mod.detectLocale('fr-BE'), 'fr-FR');
  });

  await test('bare fr → fr-FR', () => {
    assert.equal(mod.detectLocale('fr'), 'fr-FR');
  });

  await test('it-IT → it-IT', () => {
    assert.equal(mod.detectLocale('it-IT'), 'it-IT');
  });

  await test('it-CH → it-IT (region variant collapses to the shipped Italian locale)', () => {
    assert.equal(mod.detectLocale('it-CH'), 'it-IT');
  });

  await test('bare it → it-IT', () => {
    assert.equal(mod.detectLocale('it'), 'it-IT');
  });

  await test('de-DE → en (unsupported language still falls back to default)', () => {
    assert.equal(mod.detectLocale('de-DE'), 'en');
  });

  await test('undefined → en (default — no device locale available)', () => {
    assert.equal(mod.detectLocale(undefined), 'en');
  });

  await test('"" → en (default — empty string)', () => {
    assert.equal(mod.detectLocale(''), 'en');
  });

  await test('xx-XX → en (unknown tag falls through to default)', () => {
    assert.equal(mod.detectLocale('xx-XX'), 'en');
  });

  console.log('\n[tests] detector surface\n');

  await test('DEFAULT_LOCALE export is en (mirrors fallbackLng in config.ts)', () => {
    assert.equal(mod.DEFAULT_LOCALE, 'en');
  });

  await test('PORTUGUESE_BASE export is pt-BR', () => {
    assert.equal(mod.PORTUGUESE_BASE, 'pt-BR');
  });

  await test('PORTUGUESE_LOCALES export is exactly [pt-BR, pt-PT]', () => {
    assert.deepEqual([...mod.PORTUGUESE_LOCALES], ['pt-BR', 'pt-PT']);
    assert.equal(mod.PORTUGUESE_LOCALES.length, 2);
    assert.ok(mod.PORTUGUESE_LOCALES.includes('pt-BR'), 'must include the base pt-BR');
    assert.ok(mod.PORTUGUESE_LOCALES.includes('pt-PT'), 'must include the pt-PT override');
  });

  console.log(`\n[tests] ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
  rmSync(workdir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});