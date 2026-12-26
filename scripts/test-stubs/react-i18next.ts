/**
 * Test double for `react-i18next` used by the household-category-items
 * harness. The screen migrated to `useTranslation(['analytics', 'common'])`
 * in PR 3 (`app-i18n`) — without an i18next runtime in the test, `t()`
 * would return its key and the literal-string assertions would fail. The
 * stub maps the keys the screen calls back to their es-419 base catalog
 * values so the harness keeps its existing byte-identical contract.
 *
 * Only the keys the screen actually consumes are mapped. Adding a new
 * `t(...)` call on the screen without updating this stub will surface as
 * a missing translation in the test output.
 */

type TFunction = (
  key: string,
  options?: Record<string, unknown>,
) => string;

const TRANSLATIONS: Record<string, string> = {
  // analytics — category drill-down
  'analytics:totalKicker': 'TOTAL DEL MES',
  'analytics:loadingHousehold': 'Cargando datos del hogar…',
  'analytics:noCategories': 'Sin categorías este mes.',
  'analytics:noCategoriesHousehold': 'Sin categorías este mes en el hogar.',
  'analytics:drillDownItemEmpty': 'Sin gastos en esta categoría este mes.',
  // analytics — InsightHeroCard header (charts render guard). Byte-identical
  // to the es-419 base catalog: a divergence here would hide a shipped
  // translation regression behind a passing render pin.
  'analytics:heroKicker': 'Gastado este mes',
  'analytics:overviewBadge': 'vs {{month}}',
  'analytics:heroMostExpensiveDay':
    'Tu día más caro fue el {{weekday}} {{day}} ({{amount}} · {{multiple}}x tu promedio)',
  'analytics:heroEmpty': 'Sin gastos este mes',
  // analytics — store rows (executed StoreBars render pin). Byte-identical to
  // the es-419 catalog, which the harness also reads from disk for assertions.
  'analytics:storeBarsEmpty': 'Sin compras en este mes',
  'analytics:storeBarRowA11y': '{{storeName}}, {{amount}}',
  // analytics — InsightBanner copy. Unprefixed keys because the component
  // calls `useTranslation('analytics')` then `t('insightSame' | ... )`.
  // Byte-identical to the es-419 base catalog; the charts render pin compares
  // the mounted text against the catalog read from disk, so drift fails here.
  'analytics:insightSame': 'Gastaste lo mismo que en {{month}}.',
  insightSame: 'Gastaste lo mismo que en {{month}}.',
  // analytics — amount-bearing comparison sentences (absolute delta + %).
  // Byte-identical to the es-419 base catalog; the charts render pin compares
  // the mounted text against the catalog read from disk, so drift fails there.
  'analytics:insightMoreWithAmount': 'Gastaste {{amount}} más que en {{month}} (+{{pct}}%).',
  insightMoreWithAmount: 'Gastaste {{amount}} más que en {{month}} (+{{pct}}%).',
  'analytics:insightLessWithAmount': 'Gastaste {{amount}} menos que en {{month}} (-{{pct}}%).',
  insightLessWithAmount: 'Gastaste {{amount}} menos que en {{month}} (-{{pct}}%).',
  // analytics — ongoing-month comparison sentences (current month still live).
  // Byte-identical to the es-419 base catalog; the render pins for the overview
  // and household cards assert "Llevas gastado…" here.
  insightCurrentSame: 'Llevas gastado lo mismo que en {{month}}.',
  insightCurrentMoreWithAmount: 'Llevas gastado {{amount}} más que en {{month}} (+{{pct}}%).',
  insightCurrentLessWithAmount: 'Llevas gastado {{amount}} menos que en {{month}} (-{{pct}}%).',
  'analytics:insightCurrentSame': 'Llevas gastado lo mismo que en {{month}}.',
  'analytics:insightCurrentMoreWithAmount': 'Llevas gastado {{amount}} más que en {{month}} (+{{pct}}%).',
  'analytics:insightCurrentLessWithAmount': 'Llevas gastado {{amount}} menos que en {{month}} (-{{pct}}%).',
  runRateFallbackMoreAmount: 'Gastaste {{amount}} más que tu promedio (+{{pct}}%).',
  runRateFallbackLessAmount: 'Gastaste {{amount}} menos que tu promedio (-{{pct}}%).',
  runRateFallbackSameAmount: 'Gastaste lo mismo que tu promedio.',
  // analytics — RunRateCard. Unprefixed because the component calls
  // `useTranslation(['analytics', 'a11y'])` then `t('runRateA11y' | ...)`.
  // Byte-identical to the es-419 base catalog so the render pin can compare
  // the mounted label against the copy read from disk.
  runRateKicker: 'RITMO DEL MES',
  runRateProjection: 'Si seguís como estos últimos 14 días, cerrarías el mes en ~{{projection}}',
  runRateSourceMom: 'mes anterior',
  runRateSourceFallback: 'tu promedio',
  runRateA11y:
    'Ritmo de gasto de {{monthLabel}}: {{mtd}} este mes, {{deltaPrefix}}{{deltaPct}}% ({{deltaAmount}}) vs {{source}}; al ritmo actual cerrarás en ~{{projection}}',
  runRateA11yNoDelta:
    'Ritmo de gasto de {{monthLabel}}: {{mtd}} este mes; si seguís como estos últimos 14 días, cerrarías el mes en ~{{projection}}',
  // a11y — parents pass the prefixed key; keep the canonical es-419 value.
  'a11y:openAnalytics': 'Abrir Analytics',
  // analytics — price-alert receipt-detail reference section. Unprefixed
  // because the section/card call `useTranslation('analytics')` then `t(...)`
  // with the bare leaf name (same pattern as the insight copy above).
  // Byte-identical to the es-419 base catalog.
  priceAlertReferenceTitle: 'Tickets de referencia',
  priceAlertReferenceMissing: 'Ticket no disponible',
  priceAlertReferenceTotal: 'Total de un ticket',
  // The detail section calls `useTranslation(['analytics', 'common'])` and
  // uses prefixed keys; keep both spellings so either call site resolves to
  // the es-419 value instead of leaking the raw key into the render tree.
  'analytics:priceAlertReferenceTitle': 'Tickets de referencia',
  'analytics:priceAlertReferenceMissing': 'Ticket no disponible',
  'analytics:priceAlertPreviousMonth': 'MES ANTERIOR',
  'analytics:priceAlertCurrentMonth': 'ESTE MES',
  // common
  'common:back': 'Volver',
  'common:retry': 'Reintentar',
};

/**
 * Per-render catalog leaves injected by the charts harness. Lets a test mount
 * the REAL component against resolved en / es-419 / pt-BR copy without
 * booting i18next; empty by default, so every existing es-419 pin keeps the
 * byte-identical TRANSLATIONS table above.
 */
let stubAnalyticsLeaves: Record<string, string> = {};
let stubLanguage = 'es-AR';

export function setStubAnalyticsLeaves(leaves: Record<string, string>) {
  stubAnalyticsLeaves = leaves;
}

/** Active `i18n.language` seen by components under test (default es-AR). */
export function setStubLanguage(locale: string) {
  stubLanguage = locale;
}

export function clearStubAnalyticsLeaves() {
  stubAnalyticsLeaves = {};
  stubLanguage = 'es-AR';
}

// The harness runners call this hook before every test, so a locale-injected
// leaf can never leak into the next test's byte-identical es-419 pin.
const harnessGlobal = globalThis as typeof globalThis & {
  __ticketifyResetStubAnalyticsLeaves?: () => void;
};
harnessGlobal.__ticketifyResetStubAnalyticsLeaves = clearStubAnalyticsLeaves;

const t: TFunction = (key, options) => {
  const raw = stubAnalyticsLeaves[key] ?? TRANSLATIONS[key];
  if (raw) {
    if (!options) return raw;
    // Interpolate every supplied option, not a hardcoded allowlist: the hero
    // template uses {{weekday}}/{{day}}/{{amount}}/{{multiple}} as well.
    return Object.entries(options).reduce(
      (text, [name, value]) =>
        value == null ? text : text.split(`{{${name}}}`).join(String(value)),
      raw,
    );
  }
  return key;
};

export function useTranslation(namespaces: string[] | string) {
  void namespaces;
  return { t, i18n: { language: stubLanguage } };
}

export function useScreenTitle(key: string): string {
  return TRANSLATIONS[key] ?? key;
}

export const I18nextProvider = ({ children }: { children: unknown }) => children;

export const initReactI18next = {
  type: '3rdParty',
  init: () => undefined,
} as const;