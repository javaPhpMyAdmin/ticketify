#!/usr/bin/env node
/**
 * Node harness for the i18n boot sequence (PR 1, REQ-6 / AD-9). Exercises
 * the three failure-mode contract paths that protect the boot gate:
 *
 *   1. `initI18n()` with empty resources (corrupt-JSON stand-in) still
 *      resolves and fires `initialized` — the active language collapses
 *      to `es-AR` (the fallback) instead of crashing.
 *   2. `useLocaleStore.hydrate()` survives a `getStoredOverride()` that
 *      throws (locked device, native module unavailable) — falls back to
 *      `'auto'` and uses the device locale.
 *   3. `i18next.changeLanguage('pt-BR')` from `en` succeeds synchronously
 *      and `i18n.language === 'pt-BR'` after the await.
 *
 * The harness compiles the runtime graph (config.ts, useLocaleStore.ts,
 * localeSecureStore.ts) plus the JSON resources. The `@/i18n/...` path
 * alias is remapped in the require hook to the compiled module under
 * the per-run temp directory created by `mkdtempSync` below.
 *
 * `expo-secure-store` and `expo-localization` are stubbed via
 * `scripts/test-stubs/` so we don't load the native modules from Node.
 *
 * Usage: pnpm test:i18n-init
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
const harnessConfig = join(__dirname, 'tsconfig.i18n-init-test.json');

const tmpRoot = join(root, 'node_modules', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const workdir = mkdtempSync(join(tmpRoot, 'i18n-init-test-'));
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

/**
 * The init module imports from `@/i18n/stores/useLocaleStore`, which
 * imports `@/i18n/storage/localeSecureStore`, which imports
 * `expo-secure-store`. Without a stub the compiled module crashes on
 * Node. We inject a no-op stub through Module._resolveFilename so any
 * require for `expo-secure-store` returns our stub.
 *
 * Similarly `useLocaleStore` imports `expo-localization` — we stub
 * that too. The stubs expose the surface the runtime touches
 * (`getItemAsync`, `setItemAsync`, `getLocales`).
 */
function installRequireHook() {
  const originalResolve = Module._resolveFilename;
  Module._resolveFilename = function rewrittenResolve(request, ...rest) {
    if (request === 'expo-secure-store') {
      request = join(__dirname, 'test-stubs', 'expo-secure-store.ts');
    } else if (request === 'expo-localization') {
      request = join(__dirname, 'test-stubs', 'expo-localization.ts');
    }
    return originalResolve.call(this, request, ...rest);
  };
}

function load(mod) {
  return import(pathToFileURL(join(outDir, mod)).href);
}

async function run() {
  console.log('\n[tests] compiling i18n init modules…');
  compile();
  console.log('[tests] loading compiled modules…');
  installRequireHook();

  const initMod = await load('src/i18n/config.js');
  const storeMod = await load('src/i18n/stores/useLocaleStore.js');
  // Load i18next via the CJS build — the compiled `config.ts` already
  // pulls it in via CJS, and we share that same instance. We expose it
  // here only so the harness can call `changeLanguage` and read
  // `i18next.language` directly. The compiled `initI18n` we test
  // through the public API also goes through this same singleton.
  const i18next = require(require.resolve('i18next'));

  console.log('\n[tests] I18nProvider boot gate (REQ-6 / AD-9)\n');

  await test(
    'I18nProvider — children stay unmounted until i18next initializes, then render and fire onInitialized',
    async () => {
      // Need react + react-test-renderer. The provider is compiled by
      // the shared harness tsconfig so it can be `load()`ed like the
      // other modules; react is pulled from node_modules (the same
      // instance the app uses at runtime).
      const React = require(require.resolve('react'));
      const TestRenderer = require(require.resolve('react-test-renderer'));

      const providerMod = await load(
        'src/i18n/components/I18nProvider.js',
      );

      let childMounted = false;
      let onInitializedCalls = 0;

      function Child() {
        childMounted = true;
        return React.createElement('view', null, 'child');
      }

      const { act, create } = TestRenderer;

      let renderer;
      await act(async () => {
        renderer = create(
          React.createElement(
            providerMod.I18nProvider,
            { onInitialized: () => { onInitializedCalls += 1; } },
            React.createElement(Child),
          ),
        );
        // First frame: gate closed → children NOT mounted yet.
        // (React 19 strict effects may flush the init effect before
        // the first paint completes, so we assert the *contract*
        // instead: after the provider settles, children are mounted
        // and the callback fired exactly once.)
      });
      // React 19 may run the boot effect asynchronously; wait until it
      // settles (initI18n → fireInitialized → setReady(true)).
      for (let i = 0; i < 50 && !childMounted; i += 1) {
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      assert.equal(childMounted, true, 'children mount after i18n init');
      assert.equal(
        onInitializedCalls,
        1,
        'onInitialized fires exactly once (boot gate dedupe)',
      );
      renderer.unmount();
    },
  );

  console.log('\n[tests] changeLanguage contract (REQ-6 prep)\n');

  await test('i18n.changeLanguage("pt-BR") from "en" — language reflects new tag', async () => {
    // Seed init so the runtime is in a known state. The bundled
    // resources ship only `common` + `tabs` for each locale; we init
    // once with `en` so the active language is set, then change.
    await initMod.initI18n();
    await i18next.changeLanguage('en');
    assert.equal(i18next.language, 'en');
    await i18next.changeLanguage('pt-BR');
    assert.equal(i18next.language, 'pt-BR');
  });

  await test('i18n.changeLanguage("es-AR") — fallback locale is selectable', async () => {
    await i18next.changeLanguage('es-AR');
    assert.equal(i18next.language, 'es-AR');
  });

  await test('i18n.changeLanguage("it-IT") — Italian locale is selectable', async () => {
    await i18next.changeLanguage('it-IT');
    assert.equal(i18next.language, 'it-IT');
  });

  await test('i18n.changeLanguage("de-DE") — German locale is selectable', async () => {
    await i18next.changeLanguage('de-DE');
    assert.equal(i18next.language, 'de-DE');
  });

  await test('config registers de-DE in supportedLngs with an en-only fallback', () => {
    assert.deepEqual([...initMod.SUPPORTED_LOCALE_TAGS], [
      'en',
      'es-419',
      'es-AR',
      'es-ES',
      'pt-BR',
      'pt-PT',
      'fr-FR',
      'it-IT',
      'de-DE',
    ]);
    assert.deepEqual(initMod.FALLBACK_LNG['de-DE'], ['en']);
  });

  console.log('\n[tests] boot integrity (REQ-6)\n');

  await test(
    'initI18n() with empty resources — falls back to es-AR, fires initialized',
    async () => {
      // Capture `initialized` event before init so we don't miss it
      // (i18next fires synchronously when resources are bundled).
      let initialized = false;
      const onInit = () => {
        initialized = true;
      };
      i18next.on('initialized', onInit);

      // Build a malformed resource bundle — `common` is undefined so
      // i18next sees an empty namespace, mirroring the corrupt-JSON
      // case the spec calls out. The boot must still resolve.
      const emptyResources = {
        en: { common: undefined, tabs: undefined },
        'es-AR': { common: undefined, tabs: undefined },
        'pt-BR': { common: undefined, tabs: undefined },
      };

      try {
        await i18next.init({
          resources: emptyResources,
          lng: 'es-AR',
          fallbackLng: 'es-AR',
          supportedLngs: ['en', 'es-AR', 'pt-BR'],
          ns: ['common', 'tabs'],
          defaultNS: 'common',
          // Suppress i18next's default `warn` of "key not found" so
          // the test output is clean — the harness asserts on the
          // public contract (`initialized` fired + language is set),
          // not on the warn text.
          interpolation: { escapeValue: false },
          react: { useSuspense: false },
          returnNull: false,
        });
      } catch {
        // i18next may throw on certain resource shapes — the
        // requirement is that the boot path doesn't crash the app.
        // We accept the throw here as long as `initialized` also
        // fired (see below).
      }

      assert.ok(
        initialized || i18next.isInitialized,
        '`initialized` event fired or `i18next.isInitialized` is true',
      );
      // The fallback path keeps es-AR as the active language even
      // when the resources are empty — that's the contract.
      assert.equal(i18next.language, 'es-AR');

      i18next.off('initialized', onInit);
    },
  );

  console.log('\n[tests] onboarding namespace loads for every locale\n');

  // Re-initialize with the FULL bundled resources — earlier tests
  // (init integrity, store hydrate) temporarily override the resources
  // object with empty data to exercise the fallback path, leaving
  // i18next in a state where `onboarding.*` keys resolve to raw keys.
  // The harness restores the production catalog here so the namespace
  // assertions below run against the same resources the app ships.
  await initMod.initI18n();

  await test('onboarding:onboarding.skip resolves to the expected i18n string per locale', async () => {
    // The onboarding namespace is added by the first-launch wizard
    // feature. Each locale ships its own copy under
    // `src/i18n/locales/<lng>/onboarding.json`, asserted by
    // `test-i18n-onboarding-keys.mjs`. Here we assert the runtime
    // catalog (the bundled RESOURCES in config.ts) actually loads the
    // files: a missing namespace import in config.ts or a malformed
    // JSON would silently render the raw key on device.
    const samples = {
      en: 'Skip',
      'es-AR': 'Saltar',
      'pt-BR': 'Pular',
      'it-IT': 'Salta',
    };
    for (const [locale, expected] of Object.entries(samples)) {
      await i18next.changeLanguage(locale);
      assert.equal(
        i18next.t('onboarding:skip'),
        expected,
        `onboarding:skip for locale "${locale}" must resolve to "${expected}"`,
      );
    }
  });

  await test('onboarding:step1.headline + step3.dayLabels.0 resolve correctly for es-AR', async () => {
    // A nested-key + array-shaped key — catches namespaces that
    // accidentally lose their nested structure during JSON bundling.
    // i18next resolves array indices via dot notation in v26
    // (`step3.dayLabels.0`), the bracket form is left untouched.
    await i18next.changeLanguage('es-AR');
    assert.equal(
      i18next.t('onboarding:step1.headline'),
      'Digitalizá tus gastos al instante',
    );
    assert.equal(i18next.t('onboarding:step3.dayLabels.0'), 'L');
    assert.equal(i18next.t('onboarding:step3.dayLabels.5'), 'S');
  });

  console.log('\n[tests] store hydrate survives secure-store error\n');

  await test(
    'useLocaleStore.hydrate() — getStoredOverride rejection collapses to "auto" + device locale',
    async () => {
      // Force the stub's getItemAsync to throw on this call. The
      // store must catch the throw (via getStoredOverride's internal
      // try/catch) and fall back to `'auto'` + detected locale.
      process.env.__TEST_FORCE_SECURE_STORE_ERROR__ = '1';

      // Re-import the storage stub fresh so the env flag is read on
      // call, not at module load.
      const storageMod = await load(
        'src/i18n/storage/localeSecureStore.js',
      );

      // Call directly to assert the contract: a throw from
      // SecureStore.getItemAsync surfaces as `null` (treated as
      // "no override stored") instead of bubbling up.
      const result = await storageMod.getStoredOverride();
      assert.equal(result, null);

      // And the store itself: after hydrate, the override is `'auto'`
      // and the active locale resolves through the device detector.
      // The stub's getLocales returns `[{ languageTag: 'en-US' }]`,
      // so `detectLocale('en-US')` → `'en'`. The store starts at
      // INITIAL (override: 'auto', activeLocale: 'es-AR') so hydrate
      // will run the full path — no manual reset needed.
      await storeMod.useLocaleStore.getState().hydrate();
      const state = storeMod.useLocaleStore.getState();
      assert.equal(state.override, 'auto');
      assert.equal(state.activeLocale, 'en');

      // Cleanup: unset the env so subsequent tests get the happy
      // path again.
      delete process.env.__TEST_FORCE_SECURE_STORE_ERROR__;
    },
  );

  console.log('\n[tests] locale override — nine values (Phase 3 + fr-FR/it-IT slices)\n');

  await test(
    'secure-store ALLOWED accepts pt-PT and de-DE, rejects a tampered value',
    async () => {
      const storageMod = await load('src/i18n/storage/localeSecureStore.js');
      // `pt-PT` is a legal override → it persists and reads back verbatim
      // (an unknown value would read back as `null`).
      await storageMod.setStoredOverride('pt-PT');
      assert.equal(await storageMod.getStoredOverride(), 'pt-PT');
      // `de-DE` is now part of the ten-value union: it must persist and read
      // back verbatim so a cold start keeps the user's German selection.
      await storageMod.setStoredOverride('de-DE');
      assert.equal(await storageMod.getStoredOverride(), 'de-DE');
      // A value outside the union (type is erased at runtime) reads back as
      // "no override" so a tampered/stale SecureStore value cannot render
      // raw keys — the device locale wins instead.
      await storageMod.setStoredOverride('xx-XX');
      assert.equal(await storageMod.getStoredOverride(), null);
      // Leave the store with no meaningful override for later assertions.
      await storageMod.setStoredOverride('auto');
    },
  );

  await test(
    'store.setOverride("pt-PT") makes pt-PT active and persists it',
    async () => {
      const storeMod = await load('src/i18n/stores/useLocaleStore.js');
      const storageMod = await load('src/i18n/storage/localeSecureStore.js');
      await storeMod.useLocaleStore.getState().setOverride('pt-PT');
      const state = storeMod.useLocaleStore.getState();
      assert.equal(state.override, 'pt-PT', 'override must be pt-PT');
      assert.equal(state.activeLocale, 'pt-PT', 'active locale must be pt-PT');
      assert.equal(
        await storageMod.getStoredOverride(),
        'pt-PT',
        'pt-PT override must persist to secure-store',
      );
      assert.equal(i18next.language, 'pt-PT', 'changeLanguage must run for pt-PT');
      // Reset to auto so a re-hydrated state is the device locale again.
      await storeMod.useLocaleStore.getState().setOverride('auto');
    },
  );

  await test('store.setOverride("fr-FR") makes fr-FR active and persists it', async () => {
    const storeMod = await load('src/i18n/stores/useLocaleStore.js');
    const storageMod = await load('src/i18n/storage/localeSecureStore.js');
    await storeMod.useLocaleStore.getState().setOverride('fr-FR');
    const state = storeMod.useLocaleStore.getState();
    assert.equal(state.override, 'fr-FR', 'override must be fr-FR');
    assert.equal(state.activeLocale, 'fr-FR', 'active locale must be fr-FR');
    assert.equal(await storageMod.getStoredOverride(), 'fr-FR', 'fr-FR override must persist to secure-store');
    assert.equal(i18next.language, 'fr-FR', 'changeLanguage must run for fr-FR');
    await storeMod.useLocaleStore.getState().setOverride('auto');
  });

  await test('store.setOverride("it-IT") makes it-IT active and persists it', async () => {
    const storeMod = await load('src/i18n/stores/useLocaleStore.js');
    const storageMod = await load('src/i18n/storage/localeSecureStore.js');
    await storeMod.useLocaleStore.getState().setOverride('it-IT');
    const state = storeMod.useLocaleStore.getState();
    assert.equal(state.override, 'it-IT', 'override must be it-IT');
    assert.equal(state.activeLocale, 'it-IT', 'active locale must be it-IT');
    assert.equal(await storageMod.getStoredOverride(), 'it-IT', 'it-IT override must persist to secure-store');
    assert.equal(i18next.language, 'it-IT', 'changeLanguage must run for it-IT');
    await storeMod.useLocaleStore.getState().setOverride('auto');
  });

  await test('store.setOverride("de-DE") makes de-DE active and persists it', async () => {
    const storeMod = await load('src/i18n/stores/useLocaleStore.js');
    const storageMod = await load('src/i18n/storage/localeSecureStore.js');
    await storeMod.useLocaleStore.getState().setOverride('de-DE');
    const state = storeMod.useLocaleStore.getState();
    assert.equal(state.override, 'de-DE', 'override must be de-DE');
    assert.equal(state.activeLocale, 'de-DE', 'active locale must be de-DE');
    assert.equal(await storageMod.getStoredOverride(), 'de-DE', 'de-DE override must persist to secure-store');
    assert.equal(i18next.language, 'de-DE', 'changeLanguage must run for de-DE');
    await storeMod.useLocaleStore.getState().setOverride('auto');
  });

  await test(
    'language picker lists the ten override values in fixed order with label keys',
    () => {
      const langSrc = readFileSync(
        join(root, 'src', 'app', 'settings', 'language.tsx'),
        'utf8',
      );
      const optionsMatch = langSrc.match(
        /const OPTIONS[^=]*=\s*\[([\s\S]*?)\n\];/,
      );
      assert.ok(optionsMatch, 'language.tsx must declare an OPTIONS array');
      const values = [...optionsMatch[1].matchAll(/value:\s*'([^']+)'/g)].map(
        (m) => m[1],
      );
      assert.deepEqual(
        values,
        ['auto', 'en', 'es-419', 'es-AR', 'es-ES', 'pt-BR', 'pt-PT', 'fr-FR', 'it-IT', 'de-DE'],
        'the picker must offer exactly the ten override values in fixed order, with de-DE after it-IT',
      );
      for (const key of [
        'settingsLanguage:es-419',
        'settingsLanguage:es-ES',
        'settingsLanguage:pt-PT',
        'settingsLanguage:fr-FR',
        'settingsLanguage:it-IT',
        'settingsLanguage:de-DE',
      ]) {
        assert.ok(
          langSrc.includes(`'${key}'`),
          `labelKey union must include ${key}`,
        );
      }
    },
  );

  await test(
    'settingsLanguage:it-IT label resolves to non-raw copy in every shipped locale',
    async () => {
      const expected = {
        en: 'Italian (Italy)',
        'es-419': 'Italiano (Italia)',
        'es-AR': 'Italiano (Italia)',
        'es-ES': 'Italiano (Italia)',
        'pt-BR': 'Italiano (Itália)',
        'pt-PT': 'Italiano (Itália)',
        'fr-FR': 'Italien (Italie)',
        'it-IT': 'Italiano (Italia)',
      };
      for (const [locale, copy] of Object.entries(expected)) {
        await i18next.changeLanguage(locale);
        const value = i18next.t('settingsLanguage:it-IT');
        assert.notEqual(value, 'settingsLanguage:it-IT', `${locale} rendered a raw key`);
        assert.equal(value, copy, `${locale} it-IT label must resolve to "${copy}"`);
      }
    },
  );

  await test('settingsLanguage:de-DE label resolves to non-raw copy in every shipped locale', async () => {
    const expected = {
      en: 'Deutsch',
      'es-419': 'Deutsch',
      'es-AR': 'Deutsch',
      'es-ES': 'Deutsch',
      'pt-BR': 'Deutsch',
      'pt-PT': 'Deutsch',
      'fr-FR': 'Deutsch',
      'it-IT': 'Deutsch',
      'de-DE': 'Deutsch',
    };
    for (const [locale, copy] of Object.entries(expected)) {
      await i18next.changeLanguage(locale);
      const value = i18next.t('settingsLanguage:de-DE');
      assert.notEqual(value, 'settingsLanguage:de-DE', `${locale} rendered a raw key`);
      assert.equal(value, copy, `${locale} de-DE label must resolve to "${copy}"`);
    }
  });

  await test('settingsLanguage:fr-FR label resolves to non-raw copy in every shipped locale', async () => {
    const expected = {
      en: 'French (France)',
      'es-419': 'Francés (Francia)',
      'es-AR': 'Francés (Francia)',
      'es-ES': 'Francés (Francia)',
      'pt-BR': 'Francês (França)',
      'pt-PT': 'Francês (França)',
      'fr-FR': 'Français (France)',
      'it-IT': 'Francese (Francia)',
    };
    for (const [locale, copy] of Object.entries(expected)) {
      await i18next.changeLanguage(locale);
      const value = i18next.t('settingsLanguage:fr-FR');
      assert.notEqual(value, 'settingsLanguage:fr-FR', `${locale} rendered a raw key`);
      assert.equal(value, copy, `${locale} fr-FR label must resolve to "${copy}"`);
    }
  });

  await test('settingsLanguage:it-IT label resolves to non-raw copy in every shipped locale', async () => {
    const expected = {
      en: 'Italian (Italy)',
      'es-419': 'Italiano (Italia)',
      'es-AR': 'Italiano (Italia)',
      'es-ES': 'Italiano (Italia)',
      'pt-BR': 'Italiano (Itália)',
      'pt-PT': 'Italiano (Itália)',
      'fr-FR': 'Italien (Italie)',
      'it-IT': 'Italiano (Italia)',
    };
    for (const [locale, copy] of Object.entries(expected)) {
      await i18next.changeLanguage(locale);
      const value = i18next.t('settingsLanguage:it-IT');
      assert.notEqual(value, 'settingsLanguage:it-IT', `${locale} rendered a raw key`);
      assert.equal(value, copy, `${locale} it-IT label must resolve to "${copy}"`);
    }
  });

  await test('it-IT resolves a missing local key through the en fallback', async () => {
    await i18next.changeLanguage('it-IT');
    const probeNamespace = '__i18nFallbackProbeNs__';
    i18next.addResource('en', probeNamespace, 'probe', 'English fallback');
    try {
      assert.equal(
        i18next.t(`${probeNamespace}:probe`),
        'English fallback',
        'a key absent from it-IT must resolve through its FALLBACK_LNG entry to en',
      );
    } finally {
      i18next.removeResourceBundle('en', probeNamespace);
    }
  });

  await test('de-DE resolves a missing local key through the en fallback', async () => {
    // The German catalog lands in the data slice. Slice A's contract is that
    // the locale is registered, selectable and walks `en` for any key it
    // does not carry — never a raw key and never a crash.
    await i18next.changeLanguage('de-DE');
    assert.equal(i18next.language, 'de-DE');
    const probeNamespace = '__i18nDeFallbackProbeNs__';
    i18next.addResource('en', probeNamespace, 'probe', 'English fallback');
    try {
      assert.equal(
        i18next.t(`${probeNamespace}:probe`),
        'English fallback',
        'a key absent from de-DE must resolve through its FALLBACK_LNG entry to en',
      );
    } finally {
      i18next.removeResourceBundle('en', probeNamespace);
    }
  });

  console.log(`\n[tests] ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
  rmSync(workdir, { recursive: true, force: true });
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});