#!/usr/bin/env node
/**
 * Node harness for the `pro` namespace i18n key set
 * (revenuecat-trial-migration slice C).
 *
 * Asserts three contracts on the pro namespace catalogs read from disk
 * (`src/i18n/locales/<locale>/pro.json`) and RESOLVED through each
 * locale's fallback chain:
 *
 *   1. PARITY — all shipped locales expose an IDENTICAL key set (REQ-1: locale
 *      parity across the i18n catalogs).
 *   2. PRESENCE — the slice C ADDED keys (intro caption, trial pill,
 *      benefit labels) exist in every locale as non-empty strings.
 *   3. ABSENCE — the slice C REMOVED keys don't linger in any locale
 *      (defensive: the trial CTA / countdown / error keys are gone
 *      forever — slice A's R1-2 + slice C keep them out).
 *
 * The settings namespace gets a parallel ABSENCE check for the
 * slice-C-removed 5-branch-source keys (`trialActive`, `trialExpired`,
 * `startFreeTrial`). The settings parity primitive lives in
 * `scripts/test-legal-links.mjs` (asserts `keySet(en) === keySet(es-AR)`
 * for `settings`); the absence check below complements it by ensuring
 * the obsolete keys don't sneak back into any locale individually.
 *
 * Usage: pnpm test:i18n-pro-keys
 */
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
// Resolution, not the file. `es-AR`, `es-ES`, and `pt-PT` are SPARSE regional
// overrides (pt-PT inherits from pt-BR), so raw reads can miss inherited keys.
// Assertions below are about what a reader SEES, so every read resolves through
// the locale fallback chain (e.g. pt-PT expectations are resolved values, often
// pt-BR fallbacks, not necessarily explicit pt-PT leaves).
import { LOCALES, resolveNamespace } from './lib/i18n-chain.mjs';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok    ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(String((err && err.stack) || err));
  }
}

/** RESOLVED namespace — base merged under the locale's own overrides. */
function readCatalog(locale, namespace) {
  return resolveNamespace(locale, namespace);
}

function keySet(obj) {
  return Object.keys(obj).sort().join(',');
}

const ADDED_PRO_KEYS = [
  // Slice C REQ-PRO-INTRO-CAPTION — paywall intro-offer caption.
  'planIntroCaption',
  // Slice C REQ-PRO-TRIAL-PILL — profile trial-pill badge.
  'trialPill',
  // Slice C — paywall benefits card (legal-compliance rewrite WIP
  // that got partially lost during Slice A's R1-2 stash dance; this
  // re-adds the keys so the paywall can i18n the benefits).
  'benefitUnlimitedScans',
  'benefitAdvancedStats',
  'benefitExportTickets',
  'benefitPriceAlerts',
  // Slice E — kinetic-finance paywall rewrite. New i18n keys for the
  // hero block, the 5th benefit, plan-card chip/caption strings, the
  // dynamic CTA, the trust strip, and the legal footer a11y labels.
  // The legacy titles above stay — the description siblings are new.
  'paywallProTitle',
  'closePaywallA11y',
  'heroEyebrow',
  'heroHeadline',
  'heroSubtitle',
  'heroMockAiSync',
  'heroMockTotalLabel',
  'heroMockTotalValue',
  'heroMockUnlimited',
  'heroMockSavingLabel',
  'heroMockSavingValue',
  'benefitHousehold5',
  'benefitUnlimitedScansDescription',
  'benefitAdvancedStatsDescription',
  'benefitExportTicketsDescription',
  'benefitPriceAlertsDescription',
  'benefitHousehold5Description',
  'planBadgeSavings',
  // Paywall polish v2 (hardcoded day counts): the per-plan chip keys
  // are RESTORED to the reference look — "14 DÍAS GRATIS" / "7 DÍAS
  // GRATIS" verbatim from the i18n catalog (annual 14 / monthly 7,
  // matching the Play config). The equivalent-monthly line + the CTA
  // stay dynamic (still reflect the real RC price / intro offer).
  'planAnnualTrialChip',
  'planMonthlyTrialChip',
  'planAnnualBillCaption',
  'planAnnualEquivalentMonthly',
  'planMonthlyTrialCaption',
  'planMonthlyCancellationNote',
  'ctaStartTrialWithDays',
  'ctaContinuePro',
  'cancelOrFreeTier',
  'trustSecurePayment',
  'trustCancelAnytime',
  'trustSupport247',
  'planSelectedA11y',
  // Slice E follow-up: the legal footer interpolates {{period}} into
  // autoRenewalNotice — the period word is locale-dependent
  // (año / year / ano) so it gets its own keys rather than being
  // hardcoded inside the renewal template.
  'autoRenewalPeriodAnnual',
  'autoRenewalPeriodMonthly',
  // Post-purchase redirect feedback shown after a successful purchase
  // while the app navigates back to the home screen.
  'redirecting',
];

const REMOVED_SETTINGS_KEYS = [
  // Slice C — 5-branch source keys for the pre-cutover trial/error
  // surfaces. The trial + frozen lifecycle is gone (migration 0039);
  // the post-cutover paywall never references these.
  'trialActive',
  'trialExpired',
  'startFreeTrial',
];

// Pre-cutover pro namespace keys that were removed during slices A and
// B (the trial CTA, the trial countdown, the trial-expired surfaces).
// Slice D adds an orphan-regression check to prevent these keys from
// silently creeping back into any locale (e.g. via a stray revert or
// a partial re-merge). The keys are gone from the production code
// AND from every locale's pro.json; this check makes "gone" explicit.
const REMOVED_PRO_KEYS = [
  'trialBannerDays_one',
  'trialBannerDays_other',
  'trialStartCTA',
  'trialStartSubtitle',
  'trialStartBillingNote',
  'trialExpiredTitle',
  'trialExpiredSubtitle',
  'errorTrialAlreadyUsed',
  'errorTrialStartFailed',
  'trialActiveDays_one',
  'trialActiveDays_other',
  // Paywall polish v2: the unified day-template chip and the
  // day-less fallback captions are gone (replaced by per-plan
  // hardcoded chips + literal day counts). The header's account
  // a11y label is gone (the redundant person.fill icon was removed
  // — only the close button remains).
  'planTrialChipDays',
  'planAnnualBillCaptionPlain',
  'planMonthlyTrialCaptionPlain',
  'accountA11y',
];

console.log('\n[tests] section 1 — pro.json catalog parity (REQ-1)\n');

test('pro.json key sets are identical across all shipped locales', () => {
  const catalogs = Object.fromEntries(
    LOCALES.map((l) => [l, readCatalog(l, 'pro')]),
  );
  const expected = keySet(catalogs.en);
  for (const locale of LOCALES) {
    assert.equal(
      keySet(catalogs[locale]),
      expected,
      `pro parity: en vs ${locale}`,
    );
  }
});

console.log('\n[tests] section 2 — slice-C ADDED pro keys present in all locales\n');

test('every added pro key exists as a non-empty string in all shipped locales', () => {
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    for (const key of ADDED_PRO_KEYS) {
      const where = `${locale}/pro.json:${key}`;
      assert.ok(key in catalog, `missing ${where}`);
      assert.equal(
        typeof catalog[key],
        'string',
        `${where} must be a string`,
      );
      assert.ok(
        catalog[key].length > 0,
        `${where} must be a non-empty string`,
      );
    }
  }
});

test('planIntroCaption contains both {{trialDays}} and {{priceAfterTrial}} interpolation tokens (all locales)', () => {
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    const caption = catalog.planIntroCaption;
    assert.ok(
      caption.includes('{{trialDays}}'),
      `${locale}/pro.json:planIntroCaption must include {{trialDays}} token`,
    );
    assert.ok(
      caption.includes('{{priceAfterTrial}}'),
      `${locale}/pro.json:planIntroCaption must include {{priceAfterTrial}} token`,
    );
  }
});

test('trialPill contains the {{date}} interpolation token (all locales)', () => {
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    const pill = catalog.trialPill;
    assert.ok(
      pill.includes('{{date}}'),
      `${locale}/pro.json:trialPill must include {{date}} token`,
    );
  }
});

console.log('\n[tests] section 2b — paywall-polish templates (hardcoded day counts + US$ convention)\n');

test('planAnnualTrialChip is the literal "14 DÍAS GRATIS" shape per locale (no interpolation)', () => {
  const expected = {
    'es-419': '14 DÍAS GRATIS',
    'es-ES': '14 DÍAS GRATIS',
    'es-AR': '14 DÍAS GRATIS',
    en: '14 DAYS FREE',
    'pt-BR': '14 DIAS GRÁTIS',
    'fr-FR': '14 JOURS GRATUITS',
    'it-IT': '14 GIORNI GRATUITI',
    'pt-PT': '14 DIAS GRÁTIS',
    'de-DE': '14 TAGE KOSTENLOS',
  };
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    assert.equal(
      catalog.planAnnualTrialChip,
      expected[locale],
      `${locale}/pro.json:planAnnualTrialChip must be the hardcoded "${expected[locale]}"`,
    );
    assert.ok(
      !catalog.planAnnualTrialChip.includes('{{'),
      `${locale}/pro.json:planAnnualTrialChip must NOT contain interpolation tokens (day count is hardcoded)`,
    );
  }
});

test('planMonthlyTrialChip is the literal "7 DÍAS GRATIS" shape per locale (no interpolation)', () => {
  const expected = {
    'es-419': '7 DÍAS GRATIS',
    'es-ES': '7 DÍAS GRATIS',
    'es-AR': '7 DÍAS GRATIS',
    en: '7 DAYS FREE',
    'pt-BR': '7 DIAS GRÁTIS',
    'fr-FR': '7 JOURS GRATUITS',
    'it-IT': '7 GIORNI GRATUITI',
    'pt-PT': '7 DIAS GRÁTIS',
    'de-DE': '7 TAGE KOSTENLOS',
  };
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    assert.equal(
      catalog.planMonthlyTrialChip,
      expected[locale],
      `${locale}/pro.json:planMonthlyTrialChip must be the hardcoded "${expected[locale]}"`,
    );
    assert.ok(
      !catalog.planMonthlyTrialChip.includes('{{'),
      `${locale}/pro.json:planMonthlyTrialChip must NOT contain interpolation tokens (day count is hardcoded)`,
    );
  }
});

test('planAnnualBillCaption is a literal with the hardcoded 14-day count (NO {{trialDays}}) in all locales', () => {
  const dayMarker = {
    'es-419': '14 días de prueba gratis',
    'es-ES': '14 días de prueba gratis',
    'es-AR': '14 días de prueba gratis',
    en: '14-day free trial',
    'pt-BR': '14 dias de teste grátis',
    'fr-FR': "14 jours d'essai gratuit",
    'it-IT': '14 giorni di prova gratuita',
    'pt-PT': '14 dias de teste gratuito',
    'de-DE': '14-tägige kostenlose Testversion',
  };
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    const caption = catalog.planAnnualBillCaption;
    assert.ok(
      !caption.includes('{{trialDays}}'),
      `${locale}/pro.json:planAnnualBillCaption must NOT include {{trialDays}} token — the day count is hardcoded`,
    );
    assert.ok(
      caption.includes(dayMarker[locale]),
      `${locale}/pro.json:planAnnualBillCaption must contain the literal "${dayMarker[locale]}"`,
    );
  }
});

test('planMonthlyTrialCaption keeps {{price}} interpolation, hardcodes "7 días", and drops {{trialDays}} in all locales', () => {
  const dayMarker = {
    'es-419': '7 días',
    'es-ES': '7 días',
    'es-AR': '7 días',
    en: '7-day',
    'pt-BR': '7 dias',
    'fr-FR': '7 jours',
    'it-IT': '7 giorni',
    'pt-PT': '7 dias',
    'de-DE': '7-tägige',
  };
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    const caption = catalog.planMonthlyTrialCaption;
    assert.ok(
      caption.includes('{{price}}'),
      `${locale}/pro.json:planMonthlyTrialCaption must include {{price}} token`,
    );
    assert.ok(
      !caption.includes('{{trialDays}}'),
      `${locale}/pro.json:planMonthlyTrialCaption must NOT include {{trialDays}} — the day count is hardcoded`,
    );
    assert.ok(
      caption.includes(dayMarker[locale]),
      `${locale}/pro.json:planMonthlyTrialCaption must contain the literal "${dayMarker[locale]}"`,
    );
  }
});

test('planAnnualEquivalentMonthly interpolates {{price}} (US$ arrives via toUsdLabel) in all locales', () => {
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    assert.ok(
      catalog.planAnnualEquivalentMonthly.includes('{{price}}'),
      `${locale}/pro.json:planAnnualEquivalentMonthly must include {{price}} token (toUsdLabel supplies the "US$ " prefix)`,
    );
  }
});

console.log('\n[tests] section 3 — settings obsolete keys ABSENT in all locales\n');

test('the 5-branch-source keys are absent in every locale (slice C cleanup)', () => {
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'settings');
    for (const key of REMOVED_SETTINGS_KEYS) {
      const where = `${locale}/settings.json:${key}`;
      assert.ok(
        !(key in catalog),
        `${where} should be removed (post-cutover the trial lifecycle is gone)`,
      );
    }
  }
});

console.log('\n[tests] section 4 — pro orphan regression (slice D)\n');

test('pre-cutover pro trial keys never leak back into any locale', () => {
  // Defensive: the slice A R1-2 + slice B collateral removed every
  // pre-cutover trial surface from production code. If a future revert
  // or partial merge accidentally re-introduces one of these keys,
  // this test catches it before the paywall renders a dead label.
  // 11 keys covers the full pre-cutover trial lifecycle surface
  // (trialBannerDays_one/_other, trialStartCTA / trialStartSubtitle /
  // trialStartBillingNote, trialExpiredTitle / trialExpiredSubtitle,
  // errorTrialAlreadyUsed / errorTrialStartFailed,
  // trialActiveDays_one/_other).
  for (const locale of LOCALES) {
    const catalog = readCatalog(locale, 'pro');
    for (const key of REMOVED_PRO_KEYS) {
      const where = `${locale}/pro.json:${key}`;
      assert.ok(
        !(key in catalog),
        `${where} should be absent (post-cutover the trial lifecycle is gone)`,
      );
    }
  }
});

console.log(`\n[tests] ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
