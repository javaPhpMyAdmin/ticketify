#!/usr/bin/env node
/**
 * i18n catalog parity harness — locale hierarchy + catalog contract.
 *
 * Pins the supported locale family and parity contract:
 *   full locales (18 namespaces): en/es-419/pt-BR (975) + draft fr-FR/it-IT/de-DE (977)
 *   sparse overrides: es-AR (75, es-419), es-ES (130, es-419), pt-PT (360, pt-BR)
 *   fallback root: en
 *
 * Coverage includes: full completeness/key-set parity, sparse override subset
 * rules, pinned es-ES/es-AR divergence, pt-PT divergence, settingsLanguage
 * label resolution across all shipped locales, draft legal deck structure, and
 * a shared-chain contract guard (scripts/lib/i18n-chain.mjs).
 *
 * Usage: pnpm test:i18n-catalog-parity
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALES as CHAIN_LOCALES, FALLBACK_CHAIN as CHAIN_FALLBACK } from './lib/i18n-chain.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const localesDir = join(root, 'src', 'i18n', 'locales');
const detectorPath = join(root, 'src', 'i18n', 'detector.ts');

// de-DE is a full locale shipped in Slice B (this slice).
const ALL_LOCALES = ['en', 'es-419', 'es-AR', 'es-ES', 'pt-BR', 'fr-FR', 'it-IT', 'de-DE'];
const FULL_LOCALES = ['en', 'es-419', 'pt-BR', 'fr-FR', 'it-IT', 'de-DE'];
/** Every shipped locale, including sparse/override locales. */
const SHIPPED_LOCALES = ['en', 'es-419', 'es-AR', 'es-ES', 'pt-BR', 'pt-PT', 'fr-FR', 'it-IT', 'de-DE'];

/**
 * Per-locale fallback chain for the `settingsLanguage` label, kept local to
 * this harness so the resolved-label assertion does not depend on the runtime
 * config import. Mirrors `FALLBACK_CHAIN` in `src/i18n/detector.ts` /
 * `FALLBACK_LNG` in `config.ts` for this one namespace.
 */
const SETTINGS_LANGUAGE_FALLBACK = {
  en: [],
  'es-419': ['en'],
  'es-AR': ['es-419', 'en'],
  'es-ES': ['es-419', 'en'],
  'pt-BR': ['en'],
  'pt-PT': ['pt-BR', 'en'],
  'fr-FR': ['en'],
  'it-IT': ['en'],
  'de-DE': ['en'],
};

/**
 * The `settingsLanguage:pt-PT` label each active locale must RESOLVE to,
 * honouring the sparse-override inheritance (es-AR/es-ES via es-419,
 * pt-PT via pt-BR first but pt-PT ships its own label).
 */
const PT_PT_LABEL_BY_LOCALE = {
  en: 'Portuguese (Portugal)',
  'es-419': 'Portugués (Portugal)',
  'es-AR': 'Portugués (Portugal)',
  'es-ES': 'Portugués (Portugal)',
  'pt-BR': 'Português (Portugal)',
  'pt-PT': 'Português (Portugal)',
  'fr-FR': 'Portugais (Portugal)',
  'it-IT': 'Portoghese (Portogallo)',
  'de-DE': 'Portugiesisch (Portugal)',
};

/**
 * The `settingsLanguage:fr-FR` label each active locale must RESOLVE to.
 * es-AR inherits via es-419; pt-PT carries its own label.
 */
const FR_FR_LABEL_BY_LOCALE = {
  en: 'French (France)',
  'es-419': 'Francés (Francia)',
  'es-AR': 'Francés (Francia)',
  'es-ES': 'Francés (Francia)',
  'pt-BR': 'Francês (França)',
  'pt-PT': 'Francês (França)',
  'fr-FR': 'Français (France)',
  'it-IT': 'Francese (Francia)',
  'de-DE': 'Französisch (Frankreich)',
};

/**
 * The `settingsLanguage:it-IT` label each active locale must RESOLVE to.
 * es-AR inherits via es-419; pt-PT carries its own label.
 */
const IT_IT_LABEL_BY_LOCALE = {
  en: 'Italian (Italy)',
  'es-419': 'Italiano (Italia)',
  'es-AR': 'Italiano (Italia)',
  'es-ES': 'Italiano (Italia)',
  'pt-BR': 'Italiano (Itália)',
  'pt-PT': 'Italiano (Itália)',
  'fr-FR': 'Italien (Italie)',
  'it-IT': 'Italiano (Italia)',
  'de-DE': 'Italienisch (Italien)',
};

/**
 * The `settingsLanguage:de-DE` label each active locale must RESOLVE to.
 * de-DE is a full locale shipped in Slice B, but the label key is added in
 * Slice A across existing catalogs so the picker/type surface stays coherent.
 */
const DE_DE_LABEL_BY_LOCALE = {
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
const EMPTY_FILES = new Set(['a11y', 'bootSplash', 'categories', 'common', 'currency', 'date', 'tabs']);

/**
 * `pt-PT` is a SPARSE override of the full `pt-BR` base — it is NOT a full
 * catalog. For the 17 non-legal namespaces it carries only the leaves whose
 * European-Portuguese wording genuinely diverges (the 7 namespaces below
 * carry zero divergent leaves and ship `{}`). The 18th namespace, `legal`,
 * is the documented exception: it is a complete, fully translated
 * Portugal / EU-GDPR document, not a sparse diff of `pt-BR/legal.json`.
 *
 * `settingsLanguage` is a forward-declared label: the `pt-PT` row label
 * lives physically in `pt-PT/settingsLanguage.json` while the base catalogs
 * gain the same key in the picker/labels slice. It is therefore exempt from
 * the strict `pt-BR` orphan check and pinned by value instead.
 */
const PT_PT_LOCALE = 'pt-PT';
const PT_BASE_LOCALE = 'pt-BR';
const PT_PT_EMPTY_NAMESPACES = new Set([
  'a11y',
  'bootSplash',
  'categories',
  'common',
  'currency',
  'date',
  'tabs',
]);

/**
 * The 9 non-legal pt-PT namespaces that DO carry European-Portuguese
 * divergence. They are `localeFiles('pt-PT')` minus `legal`, minus
 * `settingsLanguage`, minus the pinned empty set — pinned BY NAME so an
 * accidentally-emptied namespace fails a non-empty assertion instead of
 * passing the orphan/subset loop vacuously (a sparse override that carries
 * zero leaves is not a real override).
 */
const PT_PT_DIVERGENT_NAMESPACES = [
  'analytics',
  'auth',
  'errors',
  'household',
  'onboarding',
  'pro',
  'receipts',
  'settings',
  'tickets',
];
const PT_PT_LABEL = 'Português (Portugal)';

/**
 * The 7 namespaces es-ES deliberately leaves empty. Each is pinned BY NAME
 * with the reason it carries no genuine Peninsular divergence; removing one
 * from this list (or adding a namespace to it without a reason) fails.
 */
const PENINSULAR_EMPTY_NAMESPACES = {
  a11y: 'Accessibility labels describe UI roles, not regional register.',
  bootSplash: 'Splash/brand copy is locale-neutral and shipped identically.',
  categories: 'The 13 system category labels read identically in Spain.',
  common: 'Shared verbs and nouns carry no regional form.',
  currency:
    'Currency names are region-neutral catalog copy; the CODE owns formatting ' +
    '(`src/lib/format.ts`), so no Peninsular override exists.',
  date:
    'Month/weekday arrays are shared; src/lib/format.ts maps es-ES to the ' +
    'es-419 MONTHS_FULL_ES arrays on purpose (no genuine Peninsular divergence).',
  tabs: 'Tab labels are region-neutral.',
};

/**
 * The 9 Peninsular override namespaces and their divergent-leaf counts.
 * 48 = 33 present-perfect compounds + 7 Peninsular lexicon + 6 second/first
 * person compounds (`hemos podido` / `has ocultado` / `te has unido`) + 2
 * run-rate 14-day projection/a11y overrides (month-run-rate-recent-median).
 */
const PENINSULAR_NAMESPACES = {
  analytics: 11,
  auth: 6,
  errors: 4,
  household: 5,
  onboarding: 3,
  pro: 3,
  receipts: 3, // note: base leaves changed with itemUnitPrice added to full catalogs; es-ES still has 3 divergent leaves
  settings: 6,
  tickets: 7,
};

/**
 * SHA-256 of every divergent es-ES leaf value, keyed by
 * `{namespace}.{dotted.path}`. 48 entries — the T-8.1 divergence set plus
 * the 2 run-rate 14-day projection/a11y overrides (month-run-rate-recent-median).
 */
const PENINSULAR_LEAF_VALUE_SHA256 = {
  'analytics.insightMoreWithAmount': '8a878f97e7e98ef392e687a34da7bd6d831a19dd94e5a3daa5e0d16dfa0190cf',
  'analytics.insightLessWithAmount': '77601a1af97367ef3ad722db99f8286b1f17aa10dc54483c5b90a932e7b8cb89',
  'analytics.insightSame': '9cc08088a53f838816bc224a0a2e274bae6295b3affe01bd5249a6871a7490eb',
  'analytics.runRateSourceFallback': '7202ba66c3b1b43457dc28a400d841045c0e4c1b201020261b31031ce30b73db',
  'analytics.budgetProgressA11y': 'e59b549cc7965df601229b42c7bf886d97f56acdc4a9af8cb795f3a343d236da',
  'analytics.heroMostExpensiveDay': '7e25be3479a5bd088fd9adcf37ac6650b4e03828bcaa9d716d7749aa3dc7cb74',
  'analytics.runRateFallbackMoreAmount':
    'afc6a1164a376a6371df1e2412fde92e1f1f6763c0075eb03bbee937bef67d35',
  'analytics.runRateFallbackLessAmount':
    '0147bfa480a3c7ec13bbc6f6c0dff1d5021ac48754fbb5eb248cb3df72acb44d',
  'analytics.runRateFallbackSameAmount':
    '9a6c8a694615b02d27eff74ffbb30ffee26ef1aec622a409c85452add3ff028b',
  'analytics.runRateProjection': '72d55202cfc140941329f61bd5721e351e1ba966048ffac8c743882296b5ecc5',
  'analytics.runRateA11yNoDelta': '0045b5a242afd162201f7fc691a327b356ee40af4ba8a1e1d64f7c6afbbd9ad1',
  'auth.verifyResetHelp': '925b75d022bed74da27ad4cfa95760976f553c5b333ac5b243b2f7291f7db37d',
  'auth.couldNotStartSession': 'd17724e5ad34c60eaee9f3e0a75d9473ed8fec4efeb362e5b9f157da95904798',
  'auth.couldNotCreateAccount': 'eb0101f074ba75bbe4a640434c60fec6aadbcda38b90eda0e3778f9a2cb4cae7',
  'auth.couldNotSendReset': 'e3e08a22712a7ec71597340b7f532ef917ca41ac17cdbc8634c1ffb69d12f824',
  'auth.couldNotUpdatePassword': 'e936e829d572c1c329e76d2d45f82670e69295f9525a74ab643f7b2a88a87877',
  'auth.couldNotDeleteAccount': '73dfba6237fe4155a1679a550f441a4d717ba2d714c02dec97924a694f7c7c2e',
  'errors.featureAccess.generic': 'c174f37082f75f889397e82e2e4bad554f9893abcfc109b258fc56cf807c846a',
  'errors.featureAccess.createHouseholdFallback':
    'fc0c62ee9f5efb4a330783b8d3b177854ed775099443623e3bb23e27aaf82f7e',
  'errors.featureAccess.joinInvalidCode':
    'ff776b9b9bee24928db9d7a8e2aceed5e5d5372e16e2818294a6f50f19ac58b1',
  'errors.manualForm.items_required': '4f1a17a8ebf067e65b2fec8911414af6fb776140a6d821fe87aabeebf4cd84d8',
  'household.youSuffix': 'f6bc3bab719302e72d21c9036d9cdf6cdc00a671b1e438c8d5df51802596f7d1',
  'household.searchAllHidden': 'f5a59f383c1ae8383b42dd763ddc6f5ae2b26f324f21140f0d8f0e245a3d53fd',
  'household.householdJoinedSuccess': 'b3c26be0b3a340127f15478cbcd3426fdb98cafba5848162349aaaf20f7f9210',
  'household.householdJoinFallback': '8ac7eaecab1da5ff7ed12952bc62b6073cfd09c2b8002d718b25c6af4ebd3a1c',
  'household.inviteGenerateFallback': 'b072bd8a92c659721dcdc42350a792753d91b0a5c4f24ba8a81e18932f57bd49',
  'onboarding.step1.body': '09fde4655b29ae2e519f7ec2edf372caf70dbc773b027c7b670864896373e781',
  'onboarding.step3.body': 'b51e31866bbf38aedd93288a14d85534837f7d0b04874d942435a79f94ba4b30',
  'onboarding.step3.milestone': 'f5a5a20d3187ddb0750fb52a61347ce38cdbd0724b44ae3db82bd73db8ffaff1',
  'pro.errorPurchaseFailed': '69343766bd1b23fa75df529fdc4f5d79cd32312d2efedca148ad02ad78f24521',
  'pro.errorRestoreFailed': 'ad5734654c75b916033b916428a96b0dacca1883740529fe1f99f7e1db6aa5f0',
  'pro.errorGeneric': 'bdb7f0ab61dda1223180dacaddede36c061ea2d7cd2091c159a6786abe5c7408',
  'receipts.loadFailed': 'd67886a23af3dce27c329081f8c0f18a998a560c3be16481de87c4dac4105181',
  'receipts.deleteFailedTitle': '4600ffcbca567a7ed48f88485d56363c0450a60161391725f2339335b3eebf24',
  'receipts.editFailedTitle': 'c517fc64d9bb203552c8ed90008162c56d20bf47fc63793810266f2d1438b499',
  'settings.nameUpdated': '8bcfea3d489516e25e35034189665eaa9495048237400ff606189e5ee398253f',
  'settings.exportStaleData': '1c551e32cedfd3c1a8bcd8127ef9307dac87cfea6f284de74666fc753f3e3e2a',
  'settings.categoryBudgetSaveError':
    'fc089aac5a13e9ddd8503847f64bdc9b3d4c069f0c76006d9ede1cc06a8d0291',
  'settings.deleteAccountErrorTitle':
    '1799e89a9d3a094f6f73420e6159df38a3d1901ecc60eae2e987ef76d9f1d268',
  'settings.deleteAccountErrorRevokeBody':
    'fceebd2b86006107a02834d3a78db5c3c366f63380125e9fffc16aab03a10a23',
  'settings.deleteAccountErrorInternalBody':
    '0fa54fa1b1499fb499e5d24ce6e68ed35f0df69b6fac78d6e90bb149f3741541',
  'tickets.reviewFailedTitle': '2a0de74f913d49d538ea4d10bf11f7aed008418a810dc4ef9089bfd0569fbb03',
  'tickets.reviewFailedDialogTitle':
    '7a74b70a06664bacc1f50853b3bdbf4ccadab001168022ce25bd3f29e2a2d71e',
  'tickets.reviewCantProcess': 'c0441047c0e521f186bafa1360937280e8557fe303984a8e8c3d7b36fc73a050',
  'tickets.categoryCreateError': 'a8e0e4c6f7c3e8e2b2e0c47c87fa77c0135b57c83900adb670f530350dae83b5',
  'tickets.categoryDeleteError': '71d6cbfa52f1e197c8e6eac2c784b28665604d00bd0e9f26acdff1f6972c26ed',
  'tickets.categoryReassignError': '17540dbb6662839400d9942785b5c20537f5b23c095fc0fc5259d8b27622f975',
  'tickets.manualAddItem': '5782f0217a8b89979776db57864568b4f5a832cde6e4e99ef748fd8809dfcbe1',
};

/** The two legal leaves T-8.2 corrected, pinned by value hash. */
const LEGAL_REGISTER_SHA256 = {
  'legal.privacy.sections[0].body':
    '409d42a2b743e6420e6dbcbcd7efff50825519f46d7c5e04e90dacab013b390a',
  'legal.terms.sections[5].body':
    '9dcde43c98afbfe70dd4c31fb7e57d883ba1fc4996f4b72db431c4b4684aef46',
};

/**
 * English fragments that must never appear in a Peninsular legal deck.
 * `faced interrupciones` was the pasted fragment T-8.2 removed; the others
 * are belt-and-braces scans for the same defect class.
 */
const PASTED_ENGLISH_FRAGMENTS = [
  'faced',
  'privacy policy',
  'terms and conditions',
  'we use',
  'you can',
];

/**
 * Curated Rioplatense-voseo markers. Deliberately explicit: a fuzzy
 * `-ás/-és/-ís` heuristic would false-positive on `café`, `país`, `además`,
 * so the harness matches whole-word voseo forms only.
 */
const VOSEO_REGEX =
  /\b(vos|sos|acá|tenés|tenes|podés|podes|querés|queres|sabés|sabes|venís|vivís|cerrás|gastás|ahorrás|Ingresá|Aceptá|Tomá|Digitalizá|Clasificá|Visualizá|Exportá|Escribí|Elegí|Agregá|Probá|Reintentá|Volvé|Creá|Activá|Unite|uníte|Compartí|Pegá|Movela|Movelas|Cancelala|Cancelá|Desbloqueá|Suscribite|suscribite|confirmá|recordá|revisá|seguí|enviá|buscá|hacé|poné|andá|mirá|fijate|escribime|decime|pedime|probá|usá|dejá|pasá|mandá|salí|vení)\b/iu;

/**
 * Formal `Sie` register guard for the de-DE catalog.
 *
 * Matches only the unambiguous informal second-person forms (singular du/dein,
 * plural euch/euer). Case-insensitive with word boundaries so sentence-initial
 * "Du" is caught but substrings like "Duett"/"direkt" are not.
 *
 * "ihr/Ihr" is intentionally NOT matched: capitalized forms are the required
 * formal possessive (Ihr/Ihre/Ihren/...), and lowercase forms can be a
 * third-person plural possessive used in legal text.
 */
const DE_INFORMAL_PRONOUN_RE =
  /\b(du|dich|dir|dein|deine|deinen|deinem|deiner|deines|euch|euer|eure|euren|eurem|eurer|eures)\b/iu;

/** First informal pronoun in a string, or `null` for formal register. */
function findInformalGermanPronoun(value) {
  const match = DE_INFORMAL_PRONOUN_RE.exec(value);
  if (!match) return null;
  return { label: 'informal second-person pronoun', token: match[0] };
}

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

function readJson(locale, ns) {
  return JSON.parse(readFileSync(join(localesDir, locale, `${ns}.json`), 'utf8'));
}

function localeFiles(locale) {
  return readdirSync(join(localesDir, locale))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.replace('.json', ''))
    .sort();
}

/** Deep flatten: arrays expand per element, objects recurse, scalars are leaves. */
function flatten(node, prefix = '') {
  const out = [];
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) {
      value.forEach((el, i) => {
        if (el && typeof el === 'object') out.push(...flatten(el, `${path}[${i}]`));
        else out.push([`${path}[${i}]`, el]);
      });
    } else if (value && typeof value === 'object') {
      out.push(...flatten(value, path));
    } else {
      out.push([path, value]);
    }
  }
  return out;
}

function leafMap(locale, ns) {
  return new Map(flatten(readJson(locale, ns)));
}

/** Every leaf across every namespace, keyed `namespace.path`. */
function fullLeafMap(locale) {
  const map = new Map();
  for (const ns of localeFiles(locale)) {
    for (const [path, value] of flatten(readJson(locale, ns))) {
      map.set(`${ns}.${path}`, value);
    }
  }
  return map;
}

/**
 * Resolve one `settingsLanguage` leaf for a locale, walking its sparse-override
 * fallback chain (self, then inherited bases). Returns `undefined` if no locale
 * in the chain carries the leaf — i.e. the key would render raw.
 */
function resolveSettingsLanguageLabel(locale, key) {
  for (const step of [locale, ...SETTINGS_LANGUAGE_FALLBACK[locale]]) {
    const value = leafMap(step, 'settingsLanguage').get(key);
    if (typeof value === 'string') return value;
  }
  return undefined;
}

const sha256 = (value) => createHash('sha256').update(value, 'utf8').digest('hex');

async function run() {
  console.log('\n[i18n-parity] locale catalog hierarchy\n');

  await test('shared i18n chain exposes every shipped locale (locale-chain guard)', () => {
    assert.deepEqual([...CHAIN_LOCALES].sort(), [...SHIPPED_LOCALES].sort());
    assert.deepEqual(Object.keys(CHAIN_FALLBACK).sort(), [...SHIPPED_LOCALES].sort());
    for (const locale of SHIPPED_LOCALES) {
      const chain = CHAIN_FALLBACK[locale];
      assert.ok(Array.isArray(chain), `${locale} fallback chain must be an array`);
      assert.ok(chain.includes('en'), `${locale} fallback chain must terminate at en`);
    }
    // Contract: removing a shipped locale from the shared chain must fail this harness.
    assert.ok(CHAIN_LOCALES.includes('de-DE'), 'de-DE must be present in shared locale chain');
  });

  // ── R-1: full completeness ────────────────────────────────────────────
  await test('R-1 full completeness: full locales ship 18 files and pinned expanded-flatten totals', () => {
    for (const locale of FULL_LOCALES) {
      const files = localeFiles(locale);
      assert.equal(files.length, 18, `${locale} must ship 18 namespace files`);
      const leaves = fullLeafMap(locale);
      // fr-FR/it-IT/de-DE are draft decks: +2 draftNotice leaves (privacy/terms).
      // +1 for settingsLanguage.de-DE label key (only new leaf in existing catalogs).
      const expected = (locale === 'fr-FR' || locale === 'it-IT' || locale === 'de-DE') ? 977 : 975;
      assert.equal(leaves.size, expected, `${locale} must ship exactly ${expected} leaves`);
    }
  });

  await test('R-1 identical key sets across full locales', () => {
    const maps = FULL_LOCALES.map((l) => [l, fullLeafMap(l)]);
    const baseKeys = [...maps.find(([l]) => l === 'es-419')[1].keys()].sort();
    for (const [locale, m] of maps) {
      const keys = [...m.keys()].sort();
      if (locale === 'fr-FR' || locale === 'it-IT' || locale === 'de-DE') {
        // fr-FR/it-IT/de-DE are draft decks: they carry the full base key set
        // plus two draftNotice leaves (privacy/terms). Those keys are removed
        // when legal review clears each draft (same as other locales' final state).
        for (const k of baseKeys) assert.ok(m.has(k), `${locale} missing base key ${k}`);
        const extras = keys.filter((k) => !baseKeys.includes(k));
        assert.deepEqual(extras, ['legal.privacy.draftNotice', 'legal.terms.draftNotice'], `${locale} may only add draftNotice keys over base`);
      } else {
        assert.deepEqual(keys, baseKeys, `${locale} key set must equal es-419`);
      }
    }
  });

  await test('store comparison status ships localized copy in all full locales', () => {
    const expected = {
      en: {
        comparisonLoading: 'Loading comparison…',
        comparisonUnavailable: 'Comparison unavailable',
      },
      'es-419': {
        comparisonLoading: 'Cargando comparación…',
        comparisonUnavailable: 'Comparación no disponible',
      },
      'pt-BR': {
        comparisonLoading: 'Carregando comparação…',
        comparisonUnavailable: 'Comparação indisponível',
      },
      'fr-FR': {
        comparisonLoading: 'Chargement de la comparaison…',
        comparisonUnavailable: 'Comparaison indisponible',
      },
      'it-IT': {
        comparisonLoading: 'Caricamento del confronto…',
        comparisonUnavailable: 'Confronto non disponibile',
      },
      'de-DE': {
        comparisonLoading: 'Vergleich wird geladen…',
        comparisonUnavailable: 'Vergleich nicht verfügbar',
      },
    };
    for (const locale of FULL_LOCALES) {
      const analytics = leafMap(locale, 'analytics');
      for (const [key, copy] of Object.entries(expected[locale])) {
        assert.equal(
          analytics.get(key),
          copy,
          `${locale}.analytics.${key} must carry locale copy`,
        );
      }
    }
  });

  await test('settings.signOutError ships localized copy in all full locales', () => {
    const expected = {
      en: 'Could not sign out. Try again.',
      'es-419': 'No se pudo cerrar la sesión. Inténtalo de nuevo.',
      'pt-BR': 'Não foi possível encerrar a sessão. Tente novamente.',
      'fr-FR': 'Impossible de te déconnecter. Réessaie.',
      'it-IT': 'Non è stato possibile disconnetterti. Riprova.',
      'de-DE': 'Abmeldung fehlgeschlagen. Bitte versuchen Sie es erneut.',
    };
    for (const locale of FULL_LOCALES) {
      assert.equal(
        leafMap(locale, 'settings').get('signOutError'),
        expected[locale],
        `${locale}.settings.signOutError must carry locale copy`,
      );
    }
  });

  await test('profile sign-out failure resolves settings:signOutError, not a Spanish literal', () => {
    const source = readFileSync(join(root, 'src', 'app', '(tabs)', 'profile.tsx'), 'utf8');
    assert.match(source, /setSignOutError\(t\('settings:signOutError'\)\)/);
    assert.doesNotMatch(source, /No se pudo cerrar la sesión/);
  });

  // ── R-4: sparse overrides define no invented key ──────────────────────
  await test('R-4 es-ES and es-AR define no key absent from the es-419 base', () => {
    const baseKeys = new Set(fullLeafMap('es-419').keys());
    for (const locale of ['es-ES', 'es-AR']) {
      for (const key of fullLeafMap(locale).keys()) {
        assert.ok(baseKeys.has(key), `${locale} invented key not in es-419: ${key}`);
      }
    }
  });

  // ── Sparse-override interpolation contract ────────────────────────────
  // A regional override is a SURGICAL restatement of a base leaf: it may
  // change wording/register, but it must never drop an interpolation
  // variable the base sentence carries. Dropping one silently erases that
  // datum on screen (e.g. the accessible run-rate label losing the absolute
  // `{{deltaAmount}}`). These two tests pin the contract for es-AR and es-ES.
  const interpolationTokens = (value) =>
    new Set([...value.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]));

  await test('sparse overrides keep every interpolation variable of the es-419 base', () => {
    const base = fullLeafMap('es-419');
    for (const locale of ['es-AR', 'es-ES']) {
      for (const [key, value] of fullLeafMap(locale)) {
        if (typeof value !== 'string') continue;
        const baseValue = base.get(key);
        if (typeof baseValue !== 'string') continue;
        const baseTokens = interpolationTokens(baseValue);
        const overrideTokens = interpolationTokens(value);
        for (const token of baseTokens) {
          assert.ok(
            overrideTokens.has(token),
            `${locale} override ${key} drops {{${token}}} from the es-419 base`,
          );
        }
      }
    }
  });

  await test('es-AR accessible run-rate label keeps the 14-day framing and projection', () => {
    const value = leafMap('es-AR', 'analytics').get('runRateA11yNoDelta');
    assert.ok(value, 'es-AR must override runRateA11yNoDelta (voseo)');
    assert.ok(
      interpolationTokens(value).has('projection'),
      'es-AR runRateA11yNoDelta must interpolate {{projection}}',
    );
    assert.ok(
      value.includes('últimos 14 días') || value.includes('ultimos 14 días'),
      'es-AR runRateA11yNoDelta must use explicit 14-day framing',
    );
  });

  await test('es-ES overrides the amount-bearing banner keys, matching its Peninsular tone', () => {
    const esES = leafMap('es-ES', 'analytics');
    const base = leafMap('es-419', 'analytics');
    for (const key of ['insightMoreWithAmount', 'insightLessWithAmount']) {
      assert.ok(esES.has(key), `es-ES must override ${key} or the banner mixes Peninsular + neutral tone`);
      const value = esES.get(key);
      assert.notEqual(value, base.get(key), `${key} must carry a Peninsular variant, not the neutral base`);
      assert.ok(interpolationTokens(value).has('amount'), `${key} must keep {{amount}}`);
      assert.ok(interpolationTokens(value).has('month'), `${key} must keep {{month}}`);
      assert.ok(interpolationTokens(value).has('pct'), `${key} must keep {{pct}}`);
    }
  });

  await test('legacy percentage-only comparison keys are gone from every catalog', () => {
    for (const locale of ALL_LOCALES) {
      const leaves = fullLeafMap(locale);
      assert.equal(
        leaves.has('analytics.insightMore'),
        false,
        `${locale} still ships the unused percentage-only analytics.insightMore`,
      );
      assert.equal(
        leaves.has('analytics.insightLess'),
        false,
        `${locale} still ships the unused percentage-only analytics.insightLess`,
      );
    }
  });

  // ── T3-1: sparse shape + empty namespaces pinned BY NAME ──────────────
  await test('sparse shape: es-ES diverges in exactly the 9 Peninsular namespaces', () => {
    const emptyNames = Object.keys(PENINSULAR_EMPTY_NAMESPACES).sort();
    assert.deepEqual(emptyNames, [...EMPTY_FILES].sort(), 'empty-namespace list drifted');
    assert.equal(emptyNames.length, 7, 'exactly 7 namespaces must be empty');

    let divergent = 0;
    for (const [ns, expected] of Object.entries(PENINSULAR_NAMESPACES)) {
      const base = leafMap('es-419', ns);
      const es = leafMap('es-ES', ns);
      let nsDivergent = 0;
      for (const [path, value] of es) if (base.get(path) !== value) nsDivergent += 1;
      assert.equal(nsDivergent, expected, `${ns} must carry ${expected} divergent leaves`);
      divergent += nsDivergent;
      assert.ok(!EMPTY_FILES.has(ns), `${ns} must not be in the empty list`);
    }
    assert.equal(divergent, 48, 'es-ES must carry exactly 48 divergent leaves');

    for (const ns of EMPTY_FILES) {
      const node = readJson('es-ES', ns);
      assert.deepEqual(node, {}, `es-ES/${ns}.json must be {} (${PENINSULAR_EMPTY_NAMESPACES[ns]})`);
    }
    // settingsLanguage is a full 11-leaf copy on es-ES that carries the pt-PT,
    // fr-FR, it-IT and de-DE labels PHYSICALLY. These equal the es-419 base values, so they
    // are NOT divergent leaves — the 46 divergence-key/SHA pins for es-ES stay
    // untouched while the full-leaf count grows by exactly these label keys.
    assert.equal(leafMap('es-ES', 'settingsLanguage').size, 11, 'settingsLanguage must ship 11 leaves');
  });

  // ── T3-2: 48 value pins, one test each ────────────────────────────────
  const pinnedKeys = Object.keys(PENINSULAR_LEAF_VALUE_SHA256);
  assert.equal(pinnedKeys.length, 48, 'there must be exactly 48 value pins');
  for (const key of pinnedKeys) {
    await test(`pin ${key}`, () => {
      const dot = key.indexOf('.');
      const ns = key.slice(0, dot);
      const path = key.slice(dot + 1);
      const value = leafMap('es-ES', ns).get(path);
      assert.notEqual(value, undefined, `${key} missing from es-ES`);
      assert.equal(sha256(value), PENINSULAR_LEAF_VALUE_SHA256[key], `${key} value hash drifted`);
    });
  }

  // ── T3-3: vosotros slot + zero voseo ──────────────────────────────────
  await test('vosotros: PLURAL_SECOND_PERSON es-ES is " (vosotros)" and es-ES has ZERO voseo', () => {
    const detector = readFileSync(detectorPath, 'utf8');
    assert.match(
      detector,
      /'es-ES':\s*' \(vosotros\)'/,
      'detector.ts must declare PLURAL_SECOND_PERSON es-ES = " (vosotros)"',
    );
    const esLeaves = fullLeafMap('es-ES');
    assert.equal(esLeaves.size, 132, 'es-ES must ship exactly 132 leaves (131 + settingsLanguage.de-DE label)');
    const voseo = [];
    for (const [key, value] of esLeaves) {
      if (typeof value === 'string' && VOSEO_REGEX.test(value)) voseo.push(`${key} = ${value}`);
    }
    assert.deepEqual(voseo, [], `voseo leaked into es-ES: ${voseo.join(' | ')}`);
    assert.equal(leafMap('es-ES', 'household').get('youSuffix'), ' (vosotros)');
  });

  // ── T3-4: es-AR anti-leak direction ───────────────────────────────────
  await test('es-AR keeps voseo, omits returnObjects containers, and leaks no Peninsular form', () => {
    const esAR = fullLeafMap('es-AR');
    // 1. voseo retained (a representative, falsifiable sample)
    const retained = [
      ['household.youSuffix', ' (vos)'],
      ['errors.manualForm.items_required', 'Agregá al menos un artículo'],
      ['errors.manualForm.store_required', 'Ingresá el nombre de la tienda'],
      ['onboarding.step1.body', 'Tomá una foto'],
      ['settings.monthlyBudgetHelper', 'querés gastar'],
    ];
    for (const [key, fragment] of retained) {
      const value = esAR.get(key);
      assert.ok(
        typeof value === 'string' && value.includes(fragment),
        `es-AR must retain voseo: ${key} should contain "${fragment}"`,
      );
    }
    // 2. no Peninsular-only form leaked into es-AR
    const peninsulaOnly = [
      'No se ha podido',
      'No se han podido',
      'No hemos podido',
      'Has gastado',
      'Has ocultado',
      'Te has unido',
      'Añadir',
      'añadir',
      'ha expirado',
      'importes',
      'informes',
    ];
    for (const [key, value] of esAR) {
      if (typeof value !== 'string') continue;
      for (const marker of peninsulaOnly) {
        assert.ok(
          !value.includes(marker),
          `Peninsular form "${marker}" leaked into es-AR ${key} = ${value}`,
        );
      }
    }
    // 3. returnObjects containers are absent, never partially copied
    assert.equal(leafMap('es-AR', 'date').size, 0, 'es-AR/date.json must be {} (omit containers)');
    assert.equal(
      Object.prototype.hasOwnProperty.call(readJson('es-AR', 'legal'), 'sections'),
      false,
      'es-AR/legal.json must not carry partial sections arrays',
    );
    assert.equal(
      leafMap('es-AR', 'onboarding').has('step3.dayLabels[0]'),
      false,
      'es-AR/onboarding.json must omit step3.dayLabels',
    );
  });

  // ── T3-5: legal register pins + pasted-fragment scan ──────────────────
  await test('legal: register pins hold and no pasted English fragment survives', () => {
    const legal = new Map(flatten(readJson('es-ES', 'legal')));
    assert.equal(legal.size, 73, 'es-ES/legal.json must ship all 73 leaves');
    for (const [key, hash] of Object.entries(LEGAL_REGISTER_SHA256)) {
      const path = key.replace(/^legal\./, '');
      const value = legal.get(path);
      assert.notEqual(value, undefined, `${key} missing from es-ES/legal.json`);
      assert.equal(sha256(value), hash, `${key} register value drifted`);
    }
    for (const [path, value] of legal) {
      if (typeof value !== 'string') continue;
      for (const fragment of PASTED_ENGLISH_FRAGMENTS) {
        assert.ok(
          !value.toLowerCase().includes(fragment),
          `pasted English fragment "${fragment}" found in es-ES/legal.json ${path}`,
        );
      }
    }
  });

  // ── pt-PT: sparse override of pt-BR + full legal + label ──────────────
  await test('pt-PT ships exactly 18 namespace files', () => {
    const files = localeFiles(PT_PT_LOCALE);
    assert.equal(files.length, 18, 'pt-PT must ship 18 namespace files');
  });

  await test('pt-PT non-legal namespaces are orphan-free subsets of pt-BR', () => {
    const namespaces = localeFiles(PT_PT_LOCALE).filter(
      (ns) => ns !== 'legal' && ns !== 'settingsLanguage',
    );
    assert.equal(
      namespaces.length,
      16,
      'pt-PT must expose 16 strict-subset non-legal namespaces (legal + settingsLanguage handled separately)',
    );
    for (const ns of namespaces) {
      const base = leafMap(PT_BASE_LOCALE, ns);
      for (const [path, value] of leafMap(PT_PT_LOCALE, ns)) {
        assert.ok(
          base.has(path),
          `${PT_PT_LOCALE}.${ns}.${path} is an orphan key absent from ${PT_BASE_LOCALE}`,
        );
        assert.notEqual(
          value,
          base.get(path),
          `${PT_PT_LOCALE}.${ns}.${path} duplicates the ${PT_BASE_LOCALE} leaf byte-for-byte; a sparse override must only carry divergent leaves`,
        );
      }
    }
  });

  await test('pt-PT divergent namespaces are non-empty and pinned by name', () => {
    // Non-vacuity guard: the orphan/subset loop above is satisfied by an EMPTY
    // namespace, so a divergent namespace accidentally emptied to `{}` would
    // pass silently. Derive the 9 from disk and require each to match the
    // pinned list AND carry at least one leaf.
    const derived = localeFiles(PT_PT_LOCALE)
      .filter((ns) => ns !== 'legal' && ns !== 'settingsLanguage')
      .filter((ns) => !PT_PT_EMPTY_NAMESPACES.has(ns))
      .sort();
    assert.deepEqual(
      derived,
      [...PT_PT_DIVERGENT_NAMESPACES].sort(),
      'the divergent pt-PT namespace set drifted from the pinned 9',
    );
    assert.equal(PT_PT_DIVERGENT_NAMESPACES.length, 9, 'exactly 9 divergent pt-PT namespaces');
    for (const ns of PT_PT_DIVERGENT_NAMESPACES) {
      assert.ok(
        leafMap(PT_PT_LOCALE, ns).size > 0,
        `${PT_PT_LOCALE}/${ns}.json must carry at least one divergent leaf (an empty file passes the subset loop vacuously)`,
      );
    }
  });

  await test('pt-PT pinned empty namespaces are {}', () => {
    for (const ns of PT_PT_EMPTY_NAMESPACES) {
      const node = readJson(PT_PT_LOCALE, ns);
      assert.deepEqual(
        node,
        {},
        `${PT_PT_LOCALE}/${ns}.json must be {} (no genuine European-Portuguese divergence)`,
      );
    }
  });

  await test('pt-PT settingsLanguage carries the pt-PT, fr-FR, it-IT and de-DE labels', () => {
    const ptPT = leafMap(PT_PT_LOCALE, 'settingsLanguage');
    assert.equal(ptPT.get('pt-PT'), PT_PT_LABEL, `pt-PT/settingsLanguage.json must carry the "${PT_PT_LABEL}" label`);
    assert.equal(ptPT.get('fr-FR'), FR_FR_LABEL_BY_LOCALE['pt-PT'], 'pt-PT/settingsLanguage.json must carry the fr-FR label');
    assert.equal(ptPT.get('it-IT'), IT_IT_LABEL_BY_LOCALE['pt-PT'], 'pt-PT/settingsLanguage.json must carry the it-IT label');
    assert.equal(ptPT.get('de-DE'), DE_DE_LABEL_BY_LOCALE['pt-PT'], 'pt-PT/settingsLanguage.json must carry the de-DE label');
  });

  await test('resolved settingsLanguage:pt-PT label is non-raw for all shipped locales', () => {
    for (const locale of SHIPPED_LOCALES) {
      const value = resolveSettingsLanguageLabel(locale, 'pt-PT');
      assert.notEqual(value, undefined, `${locale} resolves no settingsLanguage:pt-PT label (would render a raw key)`);
      assert.notEqual(value, 'pt-PT', `${locale} renders the raw pt-PT key`);
      assert.equal(value, PT_PT_LABEL_BY_LOCALE[locale], `${locale} settingsLanguage:pt-PT resolved label drifted`);
    }
  });

  await test('resolved settingsLanguage:fr-FR label is non-raw for all shipped locales', () => {
    for (const locale of SHIPPED_LOCALES) {
      const value = resolveSettingsLanguageLabel(locale, 'fr-FR');
      assert.notEqual(value, undefined, `${locale} resolves no settingsLanguage:fr-FR label (would render a raw key)`);
      assert.notEqual(value, 'fr-FR', `${locale} renders the raw fr-FR key`);
      assert.equal(value, FR_FR_LABEL_BY_LOCALE[locale], `${locale} settingsLanguage:fr-FR resolved label drifted`);
    }
  });

  await test('resolved settingsLanguage:it-IT label is non-raw for all shipped locales', () => {
    for (const locale of SHIPPED_LOCALES) {
      const value = resolveSettingsLanguageLabel(locale, 'it-IT');
      assert.notEqual(value, undefined, `${locale} resolves no settingsLanguage:it-IT label (would render a raw key)`);
      assert.notEqual(value, 'it-IT', `${locale} renders the raw it-IT key`);
      assert.equal(value, IT_IT_LABEL_BY_LOCALE[locale], `${locale} settingsLanguage:it-IT resolved label drifted`);
    }
  });

  await test('resolved settingsLanguage:de-DE label is non-raw for all shipped locales', () => {
    for (const locale of SHIPPED_LOCALES) {
      const value = resolveSettingsLanguageLabel(locale, 'de-DE');
      assert.notEqual(value, undefined, `${locale} resolves no settingsLanguage:de-DE label (would render a raw key)`);
      assert.notEqual(value, 'de-DE', `${locale} renders the raw de-DE key`);
      assert.equal(value, DE_DE_LABEL_BY_LOCALE[locale], `${locale} settingsLanguage:de-DE resolved label drifted`);
    }
  });

  await test('fr-FR legal is a complete, fully translated 73-leaf document (draft)', () => {
    const base = leafMap('en', 'legal');
    const fr = leafMap('fr-FR', 'legal');
    const frJson = readJson('fr-FR', 'legal');
    // Draft deck: 73 content leaves (same as en) + draftNotice on privacy and terms.
    assert.equal(fr.size, 75, 'fr-FR/legal.json must ship 73 content leaves + 2 draftNotice leaves');
    for (const key of base.keys()) {
      assert.ok(fr.has(key), `fr-FR/legal.json missing key ${key}`);
    }
    assert.equal(typeof frJson.privacy?.draftNotice, 'string', 'fr-FR legal must carry a privacy draftNotice (draft deck)');
    assert.ok(frJson.privacy.draftNotice.trim().length > 0, 'fr-FR privacy.draftNotice must be non-empty');
    assert.equal(typeof frJson.terms?.draftNotice, 'string', 'fr-FR legal must carry a terms draftNotice (draft deck)');
    assert.ok(frJson.terms.draftNotice.trim().length > 0, 'fr-FR terms.draftNotice must be non-empty');
    for (const [path, value] of fr) {
      assert.equal(typeof value, 'string', `fr-FR/legal.json ${path} must be a string leaf`);
      assert.ok(value.trim().length > 0, `fr-FR/legal.json ${path} must be a non-empty translation`);
    }
  });


  await test('it-IT legal is a complete, fully translated 73-leaf document (draft)', () => {
    const base = leafMap('en', 'legal');
    const it = leafMap('it-IT', 'legal');
    const itJson = readJson('it-IT', 'legal');
    // Draft deck: 73 content leaves (same as en) + draftNotice on privacy and terms.
    assert.equal(it.size, 75, 'it-IT/legal.json must ship 73 content leaves + 2 draftNotice leaves');
    for (const key of base.keys()) {
      assert.ok(it.has(key), `it-IT/legal.json missing key ${key}`);
    }
    assert.equal(typeof itJson.privacy?.draftNotice, 'string', 'it-IT legal must carry a privacy draftNotice (draft deck)');
    assert.ok(itJson.privacy.draftNotice.trim().length > 0, 'it-IT privacy.draftNotice must be non-empty');
    assert.equal(typeof itJson.terms?.draftNotice, 'string', 'it-IT legal must carry a terms draftNotice (draft deck)');
    assert.ok(itJson.terms.draftNotice.trim().length > 0, 'it-IT terms.draftNotice must be non-empty');
    for (const [path, value] of it) {
      assert.equal(typeof value, 'string', `it-IT/legal.json ${path} must be a string leaf`);
      assert.ok(value.trim().length > 0, `it-IT/legal.json ${path} must be a non-empty translation`);
    }
  });

  await test('de-DE legal is a complete, fully translated 73-leaf document (draft)', () => {
    const base = leafMap('en', 'legal');
    const de = leafMap('de-DE', 'legal');
    const deJson = readJson('de-DE', 'legal');
    // Draft deck: 73 content leaves (same as en) + draftNotice on privacy and terms.
    assert.equal(de.size, 75, 'de-DE/legal.json must ship 73 content leaves + 2 draftNotice leaves');
    for (const key of base.keys()) {
      assert.ok(de.has(key), `de-DE/legal.json missing key ${key}`);
    }
    assert.equal(typeof deJson.privacy?.draftNotice, 'string', 'de-DE legal must carry a privacy draftNotice (draft deck)');
    assert.ok(deJson.privacy.draftNotice.trim().length > 0, 'de-DE privacy.draftNotice must be non-empty');
    assert.equal(typeof deJson.terms?.draftNotice, 'string', 'de-DE legal must carry a terms draftNotice (draft deck)');
    assert.ok(deJson.terms.draftNotice.trim().length > 0, 'de-DE terms.draftNotice must be non-empty');
    for (const [path, value] of de) {
      assert.equal(typeof value, 'string', `de-DE/legal.json ${path} must be a string leaf`);
      assert.ok(value.trim().length > 0, `de-DE/legal.json ${path} must be a non-empty translation`);
    }
  });


  await test('formal-register detector self-check: formal Ihr stays valid, informal forms are caught', () => {
    assert.equal(
      findInformalGermanPronoun('Bitte melden Sie sich bei Ihrem Konto an.'),
      null,
      'formal Sie/Ihrem must not trip the de-DE guard',
    );
    assert.equal(
      findInformalGermanPronoun('Ihre Rechnung steht bereit.'),
      null,
      'formal Ihre must not trip the de-DE guard',
    );
    assert.equal(
      findInformalGermanPronoun('Das Duett-Verfahren läuft direkt.'),
      null,
      'substrings/brand-like words must not trip the guard',
    );
    assert.equal(
      findInformalGermanPronoun('gemäß ihren eigenen Datenschutzbedingungen oder ihre Inhalte'),
      null,
      'third-person plural possessive ihre/ihren in shipped legal copy must not trip the guard',
    );
    assert.equal(
      findInformalGermanPronoun('ihr Bericht ist bereit.'),
      null,
      'ambiguous ihr/Ihr must not be flagged (formal possessive / third-person plural)',
    );
    assert.deepEqual(
      findInformalGermanPronoun('Bitte melde dich bei deinem Konto an.'),
      { label: 'informal second-person pronoun', token: 'dich' },
      'informal dich must be detected',
    );
    assert.deepEqual(
      findInformalGermanPronoun('Du kannst das nicht nutzen.'),
      { label: 'informal second-person pronoun', token: 'Du' },
      'sentence-initial Du must be detected case-insensitively',
    );
    assert.deepEqual(
      findInformalGermanPronoun('Wir senden euch eine E-Mail.'),
      { label: 'informal second-person pronoun', token: 'euch' },
      'informal plural euch must be detected',
    );
  });

  await test('de-DE uses the formal Sie register in EVERY string value of every namespace', () => {
    const findings = [];
    for (const ns of localeFiles('de-DE')) {
      for (const [path, value] of flatten(readJson('de-DE', ns))) {
        if (typeof value !== 'string') continue;
        const hit = findInformalGermanPronoun(value);
        if (hit) {
          findings.push(
            `src/i18n/locales/de-DE/${ns}.json:${path} — ${hit.label} "${hit.token}" in ${JSON.stringify(value)}`,
          );
        }
      }
    }
    assert.deepEqual(
      findings,
      [],
      `informal German pronoun leaked into the formal de-DE catalog:\n${findings.join('\n')}`,
    );
  });

  await test('interpolation-token extractor pins multi-token and literal-brace cases', () => {
    assert.deepEqual(
      [...interpolationTokens('{{amount}} und {{month}}')].sort(),
      ['amount', 'month'],
    );
    assert.deepEqual(
      [...interpolationTokens('Hallo {amount}, {{ name }} ist leer')].sort(),
      ['name'],
    );
  });

  await test('de-DE interpolation tokens match en for every shared key path', () => {
    const drifts = [];
    for (const ns of localeFiles('de-DE')) {
      const base = leafMap('en', ns);
      for (const [path, value] of leafMap('de-DE', ns)) {
        if (typeof value !== 'string') continue;
        const baseValue = base.get(path);
        // Draft-only leaves (draftNotice) have no en counterpart by design.
        if (typeof baseValue !== 'string') continue;
        const expected = [...interpolationTokens(baseValue)].sort();
        const actual = [...interpolationTokens(value)].sort();
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          drifts.push(
            `src/i18n/locales/de-DE/${ns}.json:${path} has {${actual.join(', ')}} but en has {${expected.join(', ')}}`,
          );
        }
      }
    }
    assert.deepEqual(
      drifts,
      [],
      `de-DE interpolation-token drift vs en:\n${drifts.join('\n')}`,
    );
  });

  await test('sparse locale totals remain pinned (pt-PT=362, es-ES=132, es-AR=75) and es-AR settingsLanguage stays {}', () => {
    assert.equal(fullLeafMap('pt-PT').size, 362, 'pt-PT must ship exactly 362 expanded-flatten leaves');
    assert.equal(fullLeafMap('es-ES').size, 132, 'es-ES must ship exactly 132 expanded-flatten leaves');
    assert.equal(fullLeafMap('es-AR').size, 75, 'es-AR must ship exactly 75 expanded-flatten leaves');
    assert.deepEqual(readJson('es-AR', 'settingsLanguage'), {}, 'es-AR/settingsLanguage.json must remain {} (inherits via es-419)');
  });

  await test('pt-PT legal is a complete, fully translated 73-leaf document', () => {
    const base = leafMap(PT_BASE_LOCALE, 'legal');
    const pt = leafMap(PT_PT_LOCALE, 'legal');
    assert.equal(pt.size, 73, 'pt-PT/legal.json must ship all 73 leaves');
    assert.deepEqual(
      [...pt.keys()].sort(),
      [...base.keys()].sort(),
      'pt-PT/legal.json must mirror the pt-BR legal key tree exactly (no missing / invented leaves)',
    );
    for (const [path, value] of pt) {
      assert.equal(
        typeof value,
        'string',
        `pt-PT/legal.json ${path} must be a string leaf`,
      );
      assert.ok(
        value.trim().length > 0,
        `pt-PT/legal.json ${path} must be a non-empty translation`,
      );
    }
  });

  await test('pt-PT sparse overrides keep every interpolation variable of the pt-BR base', () => {
    const namespaces = localeFiles(PT_PT_LOCALE).filter(
      (ns) => ns !== 'legal' && ns !== 'settingsLanguage',
    );
    for (const ns of namespaces) {
      const base = leafMap(PT_BASE_LOCALE, ns);
      for (const [path, value] of leafMap(PT_PT_LOCALE, ns)) {
        if (typeof value !== 'string') continue;
        const baseValue = base.get(path);
        if (typeof baseValue !== 'string') continue;
        for (const token of interpolationTokens(baseValue)) {
          assert.ok(
            interpolationTokens(value).has(token),
            `${PT_PT_LOCALE}.${ns}.${path} drops {{${token}}} from the pt-BR base`,
          );
        }
      }
    }
  });

  console.log(`\n[i18n-parity] ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
