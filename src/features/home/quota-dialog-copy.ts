import {
  formatQuotaRenewalLabel,
  quotaRenewalMonthIndex,
} from '@/lib/format';

/** Minimal i18next surface used by the quota dialog. */
export type QuotaDialogTranslator = (
  key: string,
  options?: Record<string, string | number>,
) => string;

export interface QuotaDialogCopy {
  title: string;
  message: string;
  primaryLabel: string;
  secondaryLabel: string;
}

/** `date:monthFull.<n>` keys are flat leaves; keep the list typed. */
const MONTH_FULL_KEYS = [
  'date:monthFull.0',
  'date:monthFull.1',
  'date:monthFull.2',
  'date:monthFull.3',
  'date:monthFull.4',
  'date:monthFull.5',
  'date:monthFull.6',
  'date:monthFull.7',
  'date:monthFull.8',
  'date:monthFull.9',
  'date:monthFull.10',
  'date:monthFull.11',
] as const;

/**
 * Locale-aware renewal date for the free scan bucket. Only the UTC month
 * arithmetic lives in `format.ts`; the month name always comes from the
 * active catalog, so English never sees a Spanish month and vice versa.
 */
export function getQuotaRenewalDate(
  t: QuotaDialogTranslator,
  now: Date = new Date(),
): string {
  const monthIndex = quotaRenewalMonthIndex(now);
  const monthName = t(MONTH_FULL_KEYS[monthIndex]);
  return formatQuotaRenewalLabel(
    t('settings:quotaRenewalDate'),
    monthName,
    now,
  );
}

/**
 * All four dialog strings resolved from catalogs. The hook passes this
 * straight to the dialog store: `DialogHost` lives outside `I18nProvider`,
 * so resolving here is what makes the dialog follow the active language.
 */
export function buildQuotaDialogCopy(
  t: QuotaDialogTranslator,
  effectiveLimit: number,
  now: Date = new Date(),
): QuotaDialogCopy {
  return {
    title: t('settings:quotaDialogTitle'),
    message: t('settings:quotaDialogBody', {
      scans: effectiveLimit,
      date: getQuotaRenewalDate(t, now),
    }),
    primaryLabel: t('settings:usageCtaLabel'),
    secondaryLabel: t('settings:quotaDialogSecondaryAction'),
  };
}
