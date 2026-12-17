/**
 * Lightweight, locale-aware formatters. We intentionally avoid
 * `Intl.NumberFormat` for the currency formatter on Hermes because
 * support is inconsistent across versions — a hand-rolled prefix is
 * cheaper and predictable.
 *
 * PR 2 (`app-i18n`): introduces the canonical `formatDate(locale, iso,
 * opts?)` / `formatRelativeDay(locale, iso, todayISO)` API and the
 * LATAM/INTL currency grouping rules. The old `formatCurrency` keeps
 * its behavior intact here (PR 2 work-unit 2.1) — WU-2.2 then rewrites
 * it to use the new hybrid policy where the **currency code is the
 * authority of format** (AD-6).
 */

/** Locales the catalog ships — matches `SUPPORTED_LOCALE_TAGS` in
 *  `src/i18n/config.ts`. Kept here as a small, dependency-free alias
 *  so the formatters don't have to pull i18next into a module that
 *  otherwise has zero imports. */
export type FormatDateLocale =
  | 'en'
  | 'es-419'
  | 'es-AR'
  | 'es-ES'
  | 'pt-BR'
  | 'pt-PT'
  | 'fr-FR'
  | 'it-IT'
  | 'de-DE';

/** Optional knobs for `formatDate` / `formatRelativeDay`. The
 *  `todayISO` argument is what makes "Hoy" / "Today" / "Hoje" work:
 *  without it the helper falls back to "Yesterday" relative to the
 *  built-in calendar date. */
export interface FormatDateOpts {
  /** Today's date in `YYYY-MM-DD`. Defaults to `todayLocalISO()`. */
  todayISO?: string;
}

// ---------------------------------------------------------------------------
// Currency catalog (AD-1) — currency code is the authority of format
//
// `scripts/generate-currency-catalog.mjs` is the SINGLE SOURCE for the arrays,
// sets and symbol table below: it renders every
// `@generated currency-catalog:begin|end` region from the canonical catalog in
// `scripts/currency-catalog.ts`. Edit that catalog and run
// `node scripts/generate-currency-catalog.mjs` (`--check` fails on drift) —
// never hand-edit a generated region.
//
// The type plumbing AROUND those regions stays hand-authored:
// `SupportedCurrency`, `SUPPORTED_CURRENCIES`, `LATAM_CURRENCIES` and
// `INTL_CURRENCIES` are derived from the generated arrays. This module keeps
// ZERO runtime imports on purpose — `scripts/tsconfig.format-currency-test.json`
// compiles this file as its single root, and `src/i18n/detector.ts` references
// the `SupportedCurrency` type only (`import type`, erased at runtime).
// ---------------------------------------------------------------------------

/**
 * LATAM ISO 4217 codes: thousands `.`, decimals `,` (es-AR / pt-BR / es-MX /
 * es-CL / es-CO / es-PE convention).
 */
// @generated currency-catalog:begin LATAM_CURRENCY_CODES
export const LATAM_CURRENCY_CODES = [
  'ARS', // Argentine peso
  'BOB', // Bolivian boliviano
  'BRL', // Brazilian real
  'CLP', // Chilean peso
  'COP', // Colombian peso
  'CRC', // Costa Rican colón
  'CUP', // Cuban peso
  'DOP', // Dominican peso
  'GTQ', // Guatemalan quetzal
  'HNL', // Honduran lempira
  'MXN', // Mexican peso
  'NIO', // Nicaraguan córdoba
  'PAB', // Panamanian balboa
  'PEN', // Peruvian sol
  'PYG', // Paraguayan guaraní
  'UYU', // Uruguayan peso
  'VES', // Venezuelan bolívar
] as const;
// @generated currency-catalog:end LATAM_CURRENCY_CODES

/**
 * INTL ISO 4217 codes: thousands `,`, decimals `.` (USD / EUR / GBP / JPY /
 * etc.). Anything outside both sets also lands here (the spec rule: unknown
 * code → INTL default).
 */
// @generated currency-catalog:begin INTL_CURRENCY_CODES
export const INTL_CURRENCY_CODES = [
  'AED',
  'AFN',
  'ALL',
  'AMD',
  'AOA',
  'AUD',
  'AZN',
  'BAM',
  'BDT',
  'BGN',
  'BIF',
  'BWP',
  'BYN',
  'CAD',
  'CDF',
  'CHF',
  'CNY',
  'CZK',
  'DKK',
  'DZD',
  'EGP',
  'ERN',
  'ETB',
  'EUR',
  'GBP',
  'GEL',
  'GHS',
  'GMD',
  'GNF',
  'HKD',
  'HTG',
  'HUF',
  'IDR',
  'ILS',
  'INR',
  'IQD',
  'IRR',
  'JMD',
  'JOD',
  'JPY',
  'KES',
  'KGS',
  'KHR',
  'KPW',
  'KRW',
  'KWD',
  'KZT',
  'LAK',
  'LBP',
  'LKR',
  'LRD',
  'LSL',
  'LYD',
  'MAD',
  'MDL',
  'MGA',
  'MKD',
  'MMK',
  'MNT',
  'MRU',
  'MWK',
  'MYR',
  'MZN',
  'NAD',
  'NGN',
  'NOK',
  'NPR',
  'NZD',
  'OMR',
  'PGK',
  'PHP',
  'PKR',
  'PLN',
  'QAR',
  'RON',
  'RSD',
  'RUB',
  'RWF',
  'SAR',
  'SDG',
  'SEK',
  'SGD',
  'SLE',
  'SOS',
  'SSP',
  'SYP',
  'THB',
  'TJS',
  'TMT',
  'TND',
  'TRY',
  'TWD',
  'TZS',
  'UAH',
  'UGX',
  'USD',
  'UZS',
  'VND',
  'XAF',
  'XCD',
  'XOF',
  'XPF',
  'YER',
  'ZAR',
  'ZMW',
  'ZWG',
] as const;
// @generated currency-catalog:end INTL_CURRENCY_CODES

/** Every code the app can speak — the union the catalog, the symbol table and
 *  the currency selector are all typed against. */
export type SupportedCurrency =
  | (typeof LATAM_CURRENCY_CODES)[number]
  | (typeof INTL_CURRENCY_CODES)[number];

/**
 * The supported set, in a FIXED order (LATAM then INTL, by code — never by
 * localized name) so switching the UI language can never reshuffle the
 * selector rows.
 */
export const SUPPORTED_CURRENCIES: readonly SupportedCurrency[] = [
  ...LATAM_CURRENCY_CODES,
  ...INTL_CURRENCY_CODES,
];

/** Grouping lookup `formatCurrency` reads — derived from LATAM_CURRENCY_CODES. */
export const LATAM_CURRENCIES: ReadonlySet<string> = new Set(
  LATAM_CURRENCY_CODES,
);

/** Grouping lookup `formatCurrency` reads — derived from INTL_CURRENCY_CODES. */
export const INTL_CURRENCIES: ReadonlySet<string> = new Set(INTL_CURRENCY_CODES);

/**
 * Currencies with NO minor unit (ISO 4217 minor unit 0): the twelve catalog
 * codes whose smallest circulating unit is the whole one, so `formatCurrency`
 * rounds to the nearest unit and emits no decimal separator — printing
 * `¥ 1,234.56` fabricates a sub-unit that does not exist and misstates the
 * amount.
 *
 * PEN is NO LONGER part of this set: the Peruvian sol is ISO 4217 minor unit
 * 2 and renders its two decimals like the other LATAM currencies.
 *
 * Deliberately NOT included: `COP`, which is factually zero-decimal in
 * circulation but is excluded by the recorded scope decision (widening the
 * set changes what every existing COP balance looks like and is a separate
 * product call, not a catalog cleanup).
 */
// @generated currency-catalog:begin ZERO_DECIMAL_CURRENCIES
export const ZERO_DECIMAL_CURRENCIES: ReadonlySet<string> = new Set([
  'BIF',
  'CLP',
  'GNF',
  'JPY',
  'KRW',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'XAF',
  'XOF',
  'XPF',
]);
// @generated currency-catalog:end ZERO_DECIMAL_CURRENCIES

/**
 * Currencies with three minor digits (ISO 4217 minor unit 3) — the six
 * catalog codes whose smallest unit is 1/1000 of the major unit (the Gulf,
 * Iraqi, Libyan and Tunisian dinars). BHD is deliberately absent from the
 * catalog.
 */
// @generated currency-catalog:begin THREE_DECIMAL_CURRENCIES
export const THREE_DECIMAL_CURRENCIES: ReadonlySet<string> = new Set([
  'IQD',
  'JOD',
  'KWD',
  'LYD',
  'OMR',
  'TND',
]);
// @generated currency-catalog:end THREE_DECIMAL_CURRENCIES

/**
 * ISO 4217 minor-unit precision for a currency code: `0` for the
 * zero-decimal set (CLP, JPY, …), `3` for the three-decimal set (KWD, OMR, …),
 * and `2` for everything else (including unknown codes, which fall back to the
 * INTL default). The code is upper-cased so a lowercase `uyu` resolves the
 * same as `UYU`. This is the SINGLE source of the precision model that
 * `formatCurrency` and the shared spend-delta presenter both read — a caller
 * that rounds money must use it rather than hard-coding 2 decimals.
 */
export function currencyMinorUnit(currencyCode: string): 0 | 2 | 3 {
  const upperCode = currencyCode.toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(upperCode)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(upperCode)) return 3;
  return 2;
}

/**
 * LATAM codes that render with INTL grouping (`1,234.56`, not `1.234,56`) —
 * six codes whose recorded national convention follows the INTL style
 * despite belonging to the LATAM group.
 */
// @generated currency-catalog:begin SEPARATOR_OVERRIDES
export const SEPARATOR_OVERRIDES: ReadonlySet<string> = new Set([
  'DOP',
  'GTQ',
  'HNL',
  'MXN',
  'NIO',
  'PAB',
]);
// @generated currency-catalog:end SEPARATOR_OVERRIDES

/**
 * Symbol lookup keyed by ISO 4217 code. Typed `Record<SupportedCurrency,
 * string>` so a MISSING SYMBOL IS A `tsc` ERROR rather than a runtime
 * `code-as-symbol` surprise (REQ-1.3). Reads with a code outside the catalog
 * still fall back to the code itself (`XYZ 1,234.56`) — that path is a
 * widening at the READ, not a widening of the table.
 */
// @generated currency-catalog:begin CURRENCY_SYMBOL
export const CURRENCY_SYMBOL: Record<SupportedCurrency, string> = {
  AED: 'د.إ',
  AFN: '؋',
  ALL: 'L',
  AMD: '֏',
  AOA: 'Kz',
  ARS: '$',
  AUD: 'A$',
  AZN: '₼',
  BAM: 'KM',
  BDT: '৳',
  BGN: 'лв',
  BIF: 'FBu',
  BOB: 'Bs',
  BRL: 'R$',
  BWP: 'P',
  BYN: 'Br',
  CAD: 'CA$',
  CDF: 'FC',
  CHF: 'CHF',
  CLP: '$',
  CNY: 'CN¥',
  COP: '$',
  CRC: '₡',
  CUP: '$',
  CZK: 'Kč',
  DKK: 'kr',
  DOP: 'RD$',
  DZD: 'د.ج',
  EGP: 'E£',
  ERN: 'Nfk',
  ETB: 'Br',
  EUR: '€',
  GBP: '£',
  GEL: '₾',
  GHS: '₵',
  GMD: 'D',
  GNF: 'FG',
  GTQ: 'Q',
  HKD: 'HK$',
  HNL: 'L',
  HTG: 'G',
  HUF: 'Ft',
  IDR: 'Rp',
  ILS: '₪',
  INR: '₹',
  IQD: 'ع.د',
  IRR: '﷼',
  JMD: 'J$',
  JOD: 'د.ا',
  JPY: '¥',
  KES: 'KSh',
  KGS: '⃀',
  KHR: '៛',
  KPW: '₩',
  KRW: '₩',
  KWD: 'KD',
  KZT: '₸',
  LAK: '₭',
  LBP: 'L£',
  LKR: 'Rs',
  LRD: 'L$',
  LSL: 'L',
  LYD: 'LD',
  MAD: 'DH',
  MDL: 'L',
  MGA: 'Ar',
  MKD: 'ден',
  MMK: 'K',
  MNT: '₮',
  MRU: 'UM',
  MWK: 'MK',
  MXN: '$',
  MYR: 'RM',
  MZN: 'MT',
  NAD: 'N$',
  NGN: '₦',
  NIO: 'C$',
  NOK: 'kr',
  NPR: 'Rs',
  NZD: 'NZ$',
  OMR: 'ر.ع.',
  PAB: 'B/.',
  PEN: 'S/',
  PGK: 'K',
  PHP: '₱',
  PKR: 'Rs',
  PLN: 'zł',
  PYG: '₲',
  QAR: 'QR',
  RON: 'lei',
  RSD: 'дин',
  RUB: '₽',
  RWF: 'RF',
  SAR: 'SR',
  SDG: 'ج.س.',
  SEK: 'kr',
  SGD: 'S$',
  SLE: 'Le',
  SOS: 'Sh',
  SSP: 'SS£',
  SYP: 'S£',
  THB: '฿',
  TJS: 'ЅМ',
  TMT: 'm',
  TND: 'DT',
  TRY: '₺',
  TWD: 'NT$',
  TZS: 'TSh',
  UAH: '₴',
  UGX: 'USh',
  USD: 'US$',
  UYU: '$U',
  UZS: "so'm",
  VES: 'Bs.',
  VND: '₫',
  XAF: 'FCFA',
  XCD: 'EC$',
  XOF: 'CFA',
  XPF: 'CFPF',
  YER: '﷼',
  ZAR: 'R',
  ZMW: 'ZK',
  ZWG: 'ZiG',
};
// @generated currency-catalog:end CURRENCY_SYMBOL

// ---------------------------------------------------------------------------
// Month / weekday arrays (es-AR source of truth)
// ---------------------------------------------------------------------------

/** Spanish short month names (lowercase, the standard for `es`). */
export const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

/** Spanish full month names (lowercase, the standard for `es`). */
export const MONTHS_FULL_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/**
 * English short month names (PR 2 adds the en / pt-BR companion arrays
 * alongside the existing es-AR ones — PR 3 rewrites the
 * `formatDateES`-using call sites to delegate here).
 */
export const MONTHS_SHORT_EN = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

/** English full month names. */
export const MONTHS_FULL_EN = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/** Portuguese (pt-BR) short month names. */
export const MONTHS_SHORT_PT_BR = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

/** Portuguese (pt-BR) full month names. */
export const MONTHS_FULL_PT_BR = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** French (fr-FR) short month names. */
export const MONTHS_SHORT_FR: readonly string[] = [
  'janv',
  'févr',
  'mars',
  'avr',
  'mai',
  'juin',
  'juil',
  'août',
  'sept',
  'oct',
  'nov',
  'déc',
];

/** French (fr-FR) full month names (lowercase, the standard for `fr`). */
export const MONTHS_FULL_FR: readonly string[] = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** Italian (it-IT) short month names. */
export const MONTHS_SHORT_IT: readonly string[] = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
];

/** Italian (it-IT) full month names (lowercase, the standard for `it`). */
export const MONTHS_FULL_IT: readonly string[] = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

/** German (de-DE) short month names. */
export const MONTHS_SHORT_DE: readonly string[] = [
  'jan',
  'feb',
  'mär',
  'apr',
  'mai',
  'jun',
  'jul',
  'aug',
  'sep',
  'okt',
  'nov',
  'dez',
];

/** German (de-DE) full month names (lowercase, the standard for `de`). */
export const MONTHS_FULL_DE: readonly string[] = [
  'januar',
  'februar',
  'märz',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'dezember',
];

/** Localized full-month lookup keyed by locale. */
const MONTHS_FULL_BY_LOCALE: Record<FormatDateLocale, readonly string[]> = {
  en: MONTHS_FULL_EN,
  'es-419': MONTHS_FULL_ES,
  'es-AR': MONTHS_FULL_ES,
  'es-ES': MONTHS_FULL_ES,
  'pt-BR': MONTHS_FULL_PT_BR,
  'pt-PT': MONTHS_FULL_PT_BR,
  'fr-FR': MONTHS_FULL_FR,
  'it-IT': MONTHS_FULL_IT,
  'de-DE': MONTHS_FULL_DE,
};

/** Localized short-month lookup keyed by locale. */
const MONTHS_SHORT_BY_LOCALE: Record<FormatDateLocale, readonly string[]> = {
  en: MONTHS_SHORT_EN,
  'es-419': MONTHS_SHORT_ES,
  'es-AR': MONTHS_SHORT_ES,
  'es-ES': MONTHS_SHORT_ES,
  'pt-BR': MONTHS_SHORT_PT_BR,
  'pt-PT': MONTHS_SHORT_PT_BR,
  'fr-FR': MONTHS_SHORT_FR,
  'it-IT': MONTHS_SHORT_IT,
  'de-DE': MONTHS_SHORT_DE,
};

// ---------------------------------------------------------------------------
// Weekday names / initials / short labels (AD-12 — mirrors the `date`
// catalog: `weekdaySunFirstFull` / `weekdaySunFirst`; the short labels have
// no catalog entry and are the weekly chart's tick forms). Values are kept
// literal here so this module stays dependency-free — exactly like the
// month arrays above.
// ---------------------------------------------------------------------------

/** Full weekday names, Sun-first (`index = Date.prototype.getDay()`, 0 = Sunday). */
export const WEEKDAYS_FULL_ES: readonly string[] = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

/** Full weekday names, Sun-first (`index = Date.prototype.getDay()`, 0 = Sunday). */
export const WEEKDAYS_FULL_EN: readonly string[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Full weekday names, Sun-first (`index = Date.prototype.getDay()`, 0 = Sunday). */
export const WEEKDAYS_FULL_PT_BR: readonly string[] = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
];

/**
 * Single-letter weekday initials, Sun-first (0 = Sunday .. 6 = Saturday).
 * es-AR uses `M` for both Martes and Miércoles — the deliberate product
 * decision (readability over the traditional disambiguating `X`), matching
 * `date:weekdaySunFirst`.
 */
export const WEEKDAYS_INITIAL_ES: readonly string[] = [
  'D', // 0 Sunday
  'L', // 1 Monday
  'M', // 2 Tuesday
  'M', // 3 Wednesday
  'J', // 4 Thursday
  'V', // 5 Friday
  'S', // 6 Saturday
];

/** Single-letter weekday initials, Sun-first (0 = Sunday .. 6 = Saturday). */
export const WEEKDAYS_INITIAL_EN: readonly string[] = [
  'S', // 0 Sunday
  'M', // 1 Monday
  'T', // 2 Tuesday
  'W', // 3 Wednesday
  'T', // 4 Thursday
  'F', // 5 Friday
  'S', // 6 Saturday
];

/** Single-letter weekday initials, Sun-first (0 = Sunday .. 6 = Saturday). */
export const WEEKDAYS_INITIAL_PT_BR: readonly string[] = [
  'D', // 0 Sunday
  'S', // 1 Monday
  'T', // 2 Tuesday
  'Q', // 3 Wednesday
  'Q', // 4 Thursday
  'S', // 5 Friday
  'S', // 6 Saturday
];

/** Short weekday labels, Sun-first (0 = Sunday .. 6 = Saturday). */
export const WEEKDAYS_SHORT_ES: readonly string[] = [
  'Dom',
  'Lun',
  'Mar',
  'Mié',
  'Jue',
  'Vie',
  'Sáb',
];

/** Short weekday labels, Sun-first (0 = Sunday .. 6 = Saturday). */
export const WEEKDAYS_SHORT_EN: readonly string[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];

/** Short weekday labels, Sun-first (0 = Sunday .. 6 = Saturday). */
export const WEEKDAYS_SHORT_PT_BR: readonly string[] = [
  'Dom',
  'Seg',
  'Ter',
  'Qua',
  'Qui',
  'Sex',
  'Sáb',
];

/** Full weekday names, Sun-first (0 = Sunday). French (fr-FR). */
export const WEEKDAYS_FULL_FR: readonly string[] = [
  'Dimanche',
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
];

/** Single-letter weekday initials, Sun-first (0 = Sunday). French (fr-FR). */
export const WEEKDAYS_INITIAL_FR: readonly string[] = [
  'D', // 0 Sunday
  'L', // 1 Monday
  'M', // 2 Tuesday
  'M', // 3 Wednesday
  'J', // 4 Thursday
  'V', // 5 Friday
  'S', // 6 Saturday
];

/** Short weekday labels, Sun-first (0 = Sunday). French (fr-FR). */
export const WEEKDAYS_SHORT_FR: readonly string[] = [
  'Dim',
  'Lun',
  'Mar',
  'Mer',
  'Jeu',
  'Ven',
  'Sam',
];

/** Full weekday names, Sun-first (0 = Sunday). Italian (it-IT). */
export const WEEKDAYS_FULL_IT: readonly string[] = [
  'Domenica',
  'Lunedì',
  'Martedì',
  'Mercoledì',
  'Giovedì',
  'Venerdì',
  'Sabato',
];

/** Single-letter weekday initials, Sun-first (0 = Sunday). Italian (it-IT). */
export const WEEKDAYS_INITIAL_IT: readonly string[] = [
  'D', // 0 Sunday
  'L', // 1 Monday
  'M', // 2 Tuesday
  'M', // 3 Wednesday
  'G', // 4 Thursday
  'V', // 5 Friday
  'S', // 6 Saturday
];

/** Short weekday labels, Sun-first (0 = Sunday). Italian (it-IT). */
export const WEEKDAYS_SHORT_IT: readonly string[] = [
  'Dom',
  'Lun',
  'Mar',
  'Mer',
  'Gio',
  'Ven',
  'Sab',
];

/** Full weekday names, Sun-first (0 = Sunday). German (de-DE). */
export const WEEKDAYS_FULL_DE: readonly string[] = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
];

/** Single-letter weekday initials, Sun-first (0 = Sunday). German (de-DE). */
export const WEEKDAYS_INITIAL_DE: readonly string[] = [
  'S', // 0 Sunday
  'M', // 1 Monday
  'D', // 2 Tuesday
  'M', // 3 Wednesday
  'D', // 4 Thursday
  'F', // 5 Friday
  'S', // 6 Saturday
];

/** Short weekday labels, Sun-first (0 = Sunday). German (de-DE). */
export const WEEKDAYS_SHORT_DE: readonly string[] = [
  'So',
  'Mo',
  'Di',
  'Mi',
  'Do',
  'Fr',
  'Sa',
];

/** Localized full-weekday lookup keyed by locale (Sun-first / JS-day order). */
const WEEKDAYS_FULL_BY_LOCALE: Record<FormatDateLocale, readonly string[]> = {
  en: WEEKDAYS_FULL_EN,
  'es-419': WEEKDAYS_FULL_ES,
  'es-AR': WEEKDAYS_FULL_ES,
  'es-ES': WEEKDAYS_FULL_ES,
  'pt-BR': WEEKDAYS_FULL_PT_BR,
  'pt-PT': WEEKDAYS_FULL_PT_BR,
  'fr-FR': WEEKDAYS_FULL_FR,
  'it-IT': WEEKDAYS_FULL_IT,
  'de-DE': WEEKDAYS_FULL_DE,
};

/** Localized weekday-initial lookup keyed by locale (Sun-first / JS-day order). */
const WEEKDAYS_INITIAL_BY_LOCALE: Record<FormatDateLocale, readonly string[]> =
  {
    en: WEEKDAYS_INITIAL_EN,
    'es-419': WEEKDAYS_INITIAL_ES,
    'es-AR': WEEKDAYS_INITIAL_ES,
    'es-ES': WEEKDAYS_INITIAL_ES,
    'pt-BR': WEEKDAYS_INITIAL_PT_BR,
    'pt-PT': WEEKDAYS_INITIAL_PT_BR,
    'fr-FR': WEEKDAYS_INITIAL_FR,
    'it-IT': WEEKDAYS_INITIAL_IT,
    'de-DE': WEEKDAYS_INITIAL_DE,
  };

/** Localized short-weekday lookup keyed by locale (Sun-first / JS-day order). */
const WEEKDAYS_SHORT_BY_LOCALE: Record<FormatDateLocale, readonly string[]> = {
  en: WEEKDAYS_SHORT_EN,
  'es-419': WEEKDAYS_SHORT_ES,
  'es-AR': WEEKDAYS_SHORT_ES,
  'es-ES': WEEKDAYS_SHORT_ES,
  'pt-BR': WEEKDAYS_SHORT_PT_BR,
  'pt-PT': WEEKDAYS_SHORT_PT_BR,
  'fr-FR': WEEKDAYS_SHORT_FR,
  'it-IT': WEEKDAYS_SHORT_IT,
  'de-DE': WEEKDAYS_SHORT_DE,
};

/** Localized full weekday name for a JS day index (0 = Sunday); '' when out of range. */
export function fullWeekdayForLocale(
  locale: FormatDateLocale,
  jsDay: number,
): string {
  return WEEKDAYS_FULL_BY_LOCALE[locale][jsDay] ?? '';
}

/** Localized single-letter weekday initial for a JS day index; '' when out of range. */
export function weekdayInitialForLocale(
  locale: FormatDateLocale,
  jsDay: number,
): string {
  return WEEKDAYS_INITIAL_BY_LOCALE[locale][jsDay] ?? '';
}

/** Localized short weekday label ("Lun" / "Mon" / "Seg") for a JS day index; '' when out of range. */
export function weekdayShortForLocale(
  locale: FormatDateLocale,
  jsDay: number,
): string {
  return WEEKDAYS_SHORT_BY_LOCALE[locale][jsDay] ?? '';
}

/**
 * Parses a date string in LOCAL calendar time. `new Date('YYYY-MM-DD')`
 * parses as UTC midnight, which shifts a day backward in UTC-x zones —
 * under TZ=America/Montevideo (UTC-3) '2026-08-01' would render "31 jul"
 * and today "5 ago". Date-only strings are split and built as a local
 * date; anything with a time component falls back to normal ISO parsing.
 */
function parseLocalDate(iso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return new Date(iso);
}

/** Formats an ISO date as `d MMM` in Spanish — day-first, e.g. `12 ago`. */
export function formatShortDate(iso: string): string {
  const date = parseLocalDate(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${
    MONTHS_SHORT_ES[date.getMonth()].charAt(0).toUpperCase() +
    MONTHS_SHORT_ES[date.getMonth()].slice(1)
  }. `;
}

/**
 * Full-month/year connector for languages that read "Month de Year".
 * English has no connector, so it falls back to a plain space.
 */
const FULL_MONTH_YEAR_CONNECTOR: Record<FormatDateLocale, string> = {
  en: ' ',
  'es-419': ' de ',
  'es-AR': ' de ',
  'es-ES': ' de ',
  'pt-BR': ' de ',
  'pt-PT': ' de ',
  'fr-FR': ' ',
  'it-IT': ' ',
  'de-DE': ' ',
};

/**
 * Formats a `YYYY-MM` year-month (as produced by `utcYearMonth`) for display
 * in the given locale, e.g. `2026-08` → `ago 2026` (short, default) or
 * `Agosto de 2026` (full, es-AR) / `August 2026` (full, en).
 *
 * The locale argument is the ONLY knob that selects language; the formatter
 * does NOT read `i18next.language` (callers wanting the active UI language
 * can pass `i18next.language as FormatDateLocale`).
 *
 * `capitalize` uppercases the first letter for heading positions (e.g.
 * `Agosto de 2026`). Malformed input is returned unchanged.
 */
export function formatYearMonth(
  locale: FormatDateLocale,
  yearMonth: string,
  options: { full?: boolean; capitalize?: boolean } = {},
): string {
  const [year, month] = yearMonth.split('-').map(Number);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return yearMonth;
  }
  const names = options.full
    ? MONTHS_FULL_BY_LOCALE[locale]
    : MONTHS_SHORT_BY_LOCALE[locale];
  const connector = options.full ? FULL_MONTH_YEAR_CONNECTOR[locale] : ' ';
  const label = `${names[month - 1]}${connector}${year}`;
  return options.capitalize
    ? label.charAt(0).toUpperCase() + label.slice(1)
    : label;
}

/**
 * The free scan bucket renews at 00:00 UTC on the 1st of the NEXT month.
 * Single source of that date for both the month index and the label's year,
 * so the two cannot disagree at a month or year boundary. `now` is
 * injectable for deterministic tests.
 */
function nextQuotaRenewalUtcDate(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/**
 * UTC month index for the free monthly scan bucket's next renewal. The
 * bucket is keyed by `year_month` via `utcYearMonth`; renewal is therefore
 * always the 1st of the NEXT month in UTC, never local (a local-aware
 * formatter would drift the month at the timezone edge).
 *
 * The caller resolves `date:monthFull.<index>` from the active catalog.
 * `now` is injectable for deterministic tests.
 */
export function quotaRenewalMonthIndex(now: Date = new Date()): number {
  return nextQuotaRenewalUtcDate(now).getUTCMonth();
}

/**
 * Interpolates a catalog-owned renewal-date template. The month name comes
 * from the active locale's `date:monthFull.<n>` key; only the UTC year of
 * the shared next-renewal date stays in this pure helper.
 */
export function formatQuotaRenewalLabel(
  template: string,
  monthName: string,
  now: Date = new Date(),
): string {
  const year = nextQuotaRenewalUtcDate(now).getUTCFullYear();
  return template
    .replace(/\{\{month\}\}/g, monthName)
    .replace(/\{\{year\}\}/g, String(year));
}

/**
 * Renders a 0-100 percent share as a compact, locale-neutral label —
 * the token itself ("12%") reads the same in every shipped locale, so
 * no locale argument is needed. Keeps a significant digit for tiny
 * slices so a small category never reads as a misleading "0%": "0%"
 * (zero), "<0.1%" (sub-tenth), "0.2%" (exact one decimal below 1%),
 * "12%" (integer otherwise). Callers append the localized
 * `analytics:percentOfSpending` phrase where the "of spending" suffix
 * belongs (budget cards/rows and the analytics breakdown); the catalog
 * key owns the per-locale wording.
 */
export function formatPercentLabel(value: number): string {
  if (value <= 0) return '0%';
  if (value < 0.1) return '<0.1%';
  if (value < 1) return `${value.toFixed(1)}%`;
  return `${value.toFixed(0)}%`;
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const hour12 = date.getHours() % 12 || 12;
  const meridiem = date.getHours() < 12 ? 'a. m.' : 'p. m.';
  return `${String(hour12).padStart(2, '0')}:${minutes} ${meridiem}`;
}

export function formatRelativeDay(iso: string, now: Date = new Date()): string {
  const date = parseLocalDate(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return 'Hoy';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) return 'Ayer';
  return formatShortDate(iso);
}

// ---------------------------------------------------------------------------
// PR 2 canonical API: formatDate(locale, iso, opts?)
// ---------------------------------------------------------------------------

/**
 * Long localized date for the trigger/header, e.g. `07 set 2026` (es-AR)
 * / `07 Sep 2026` (en) / `07 set 2026` (pt-BR) — or a friendlier
 * `Hoy` / `Today` / `Hoje` (and `Ayer` / `Yesterday` / `Ontem`) when the
 * value rounds to the near present.
 *
 * `opts.todayISO` defaults to `todayLocalISO()` when omitted. Pass an
 * explicit value to make the comparison deterministic (tests / previews).
 *
 * The locale argument is the ONLY knob that selects language; the
 * formatter does NOT read `i18next.language` (callers wanting the
 * active UI language can pass `i18next.language as FormatDateLocale`).
 */
export function formatDate(
  locale: FormatDateLocale,
  iso: string,
  opts: FormatDateOpts = {},
): string {
  const todayISO = opts.todayISO ?? todayLocalISO();
  const todayDate = parseLocalDate(todayISO);
  const monthsShort = MONTHS_SHORT_BY_LOCALE[locale];
  // Default for malformed input — calendar.ts historically returned
  // "Elegir fecha" here, but this canonical helper has no such affordance
  // (the picker UI is wired separately). Return the input as-is so the
  // caller can decide.
  const parsed = iso ? parseLocalDate(iso) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return iso;
  if (!todayDate || Number.isNaN(todayDate.getTime())) {
    // Same-day check needs a valid today; fall back to the short
    // `DD MMM YYYY` form.
    return `${pad2(parsed.getDate())} ${
      monthsShort[parsed.getMonth()]
    } ${parsed.getFullYear()}`;
  }
  const sameDay =
    parsed.getFullYear() === todayDate.getFullYear() &&
    parsed.getMonth() === todayDate.getMonth() &&
    parsed.getDate() === todayDate.getDate();
  if (sameDay) return RELATIVE_TODAY[locale];
  const yesterday = new Date(todayDate);
  yesterday.setDate(todayDate.getDate() - 1);
  const isYesterday =
    parsed.getFullYear() === yesterday.getFullYear() &&
    parsed.getMonth() === yesterday.getMonth() &&
    parsed.getDate() === yesterday.getDate();
  if (isYesterday) return RELATIVE_YESTERDAY[locale];
  return `${pad2(parsed.getDate())} ${
    monthsShort[parsed.getMonth()]
  } ${parsed.getFullYear()}`;
}

/** Locale-keyed "today" label used by `formatDate` and friends. */
const RELATIVE_TODAY: Record<FormatDateLocale, string> = {
  en: 'Today',
  'es-419': 'Hoy',
  'es-AR': 'Hoy',
  'es-ES': 'Hoy',
  'pt-BR': 'Hoje',
  'pt-PT': 'Hoje',
  'fr-FR': "Aujourd'hui",
  'it-IT': 'Oggi',
  'de-DE': 'Heute',
};

/** Locale-keyed "yesterday" label. */
const RELATIVE_YESTERDAY: Record<FormatDateLocale, string> = {
  en: 'Yesterday',
  'es-419': 'Ayer',
  'es-AR': 'Ayer',
  'es-ES': 'Ayer',
  'pt-BR': 'Ontem',
  'pt-PT': 'Ontem',
  'fr-FR': 'Hier',
  'it-IT': 'Ieri',
  'de-DE': 'Gestern',
};

/**
 * Formats an ISO date as `day + full month name` for the given locale,
 * e.g. `2026-08-03` → `3 de agosto` (es-AR / pt-BR) / `August 3` (en).
 * Canonical counterpart of the raw `toLocaleDateString()` calls that the
 * paywall-expiry and household-member dates used to make — the locale
 * argument is the ONLY knob (does not read `i18next.language`). English
 * reads month-first, title-cased; es-AR / pt-BR read day-first with the
 * `de` connector, lowercase. Malformed input is returned unchanged.
 */
export function formatDayMonth(locale: FormatDateLocale, iso: string): string {
  const date = parseLocalDate(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.getDate();
  const month = MONTHS_FULL_BY_LOCALE[locale][date.getMonth()];
  if (locale === 'en') {
    return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${day}`;
  }
  // Spanish/Portuguese read "3 de agosto"; French/Italian drop the connector
  // and read "3 août" / "3 agosto".
  const connector = locale === 'fr-FR' || locale === 'it-IT' ? ' ' : ' de ';
  return `${day}${connector}${month}`;
}

/**
 * Formats an ISO date as `short month + year` for the given locale,
 * e.g. `2026-08-03` → `ago 2026` (es-AR / pt-BR) / `Aug 2026` (en).
 * Thin wrapper over `formatYearMonth` (which owns the month tables and
 * the short-form connector); the `YYYY-MM` input is derived from the
 * LOCAL calendar fields of `parseLocalDate`, so a full `timestamptz`
 * like `2026-08-01T01:30:00Z` renders the local month (`jul 2026` under
 * UTC-3) — never the UTC month a raw string slice would read. Malformed
 * input is returned unchanged (same contract as `formatDayMonth`).
 *
 * Note: es-AR September renders `sep 2026` — `MONTHS_SHORT_ES[8] = 'sep'`
 * is shorter than Intl's `'sept'`, matching the `date:monthShort` catalog
 * convention. Deliberate, not a drift.
 */
export function formatMonthYear(locale: FormatDateLocale, iso: string): string {
  const date = parseLocalDate(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatYearMonth(
    locale,
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`,
    { capitalize: locale === 'en' },
  );
}

/** Localized full-month name for a 1-based `month` argument. */
export function fullMonthForLocale(
  locale: FormatDateLocale,
  month: number,
): string {
  const months = MONTHS_FULL_BY_LOCALE[locale];
  return months[month - 1] ?? '';
}

/** Localized short-month name for a 1-based `month` argument. */
export function shortMonthForLocale(
  locale: FormatDateLocale,
  month: number,
): string {
  const months = MONTHS_SHORT_BY_LOCALE[locale];
  return months[month - 1] ?? '';
}

/**
 * `YYYY-MM-DD` for today in local calendar time. A UTC slice
 * (`new Date().toISOString().slice(0, 10)`) drifts a day for late-evening
 * timestamps in UTC-x zones (in UTC-3, from ~21:00 a "today" stamp lands on
 * the NEXT day), which would push a saved receipt into the next month and
 * out of Home's current-month view. Today's own date in local calendar time.
 */
export function todayLocalISO(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Display label for a 4-digit year string. Returns as-is — keeps format
 * logic centralized in case future i18n needs prefixing or ordinal form.
 */
export function yearLabel(year: string): string {
  return year;
}

/** Pads to ISO-safe 2 digits, e.g. 5 -> '05'. */
function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

// ---------------------------------------------------------------------------
// Currency symbol hydration gate
// ---------------------------------------------------------------------------

/**
 * Whether the currency UNIT CONVENTION may be rendered.
 *
 * The stored currency is an ISO 4217 CODE (`USD`, `UYU`, `ARS`), never a
 * symbol, and the profile row is the authority for which one the user picked
 * (`profiles.currency`). Until that row has been read there is no way to know
 * whether the number on screen is pesos, dollars or reais — and rendering the
 * WRONG convention is worse than rendering none: `US$ 1,234.56` read by a user
 * whose currency is UYU is a wrong balance, not a missing label. So the gate
 * fails closed: while it is shut, both currency formatters emit the BARE
 * number alone — no symbol AND no separators.
 *
 * Separators are part of the gate, not an oversight, and the reason is a
 * 1000x misread rather than a cosmetic one. The store seeds a placeholder
 * code before hydration (`'USD'`, the universal default), and the grouping
 * rules are keyed BY CODE — so a shut gate that still grouped would print a
 * LATAM user's balance as `1,234.56` (INTL seed conventions) while the user
 * reads `,` as the decimal mark and sees `1234` — a balance misstated by
 * three orders of magnitude, presented with total confidence. Withholding the
 * grouping too, a pre-hydration amount renders as plain `1234.56`: still
 * readable, and claiming no unit convention at all.
 *
 * `ProfileHydration` (src/features/profile/components) owns the lifecycle —
 * it shuts the gate on mount and opens it only once good profile data has
 * landed. This module deliberately keeps NO dependency on the store or on
 * React: the formatters are called from ~40 screens plus pure test harnesses,
 * and importing either would either create an import cycle or force every
 * caller to mount a provider.
 *
 * The default is OPEN, and that is a deliberate, narrow trade-off: a module
 * that starts shut would render symbol-less numbers in every existing harness
 * and in every non-React consumer (Expo push handlers, share extensions).
 * App code never depends on the default — the gate is shut from the very first
 * mount of the root layout, long before the splash clears — so "fail closed"
 * holds where it matters and the pure functions stay usable in isolation.
 */
let currencySymbolGateOpen = true;

/** Shut (false) or open (true) the currency-symbol gate. */
export function setCurrencySymbolGate(open: boolean): void {
  currencySymbolGateOpen = open;
}

/** Current gate state — read by the hydration component to avoid churn. */
export function isCurrencySymbolGateOpen(): boolean {
  return currencySymbolGateOpen;
}

/**
 * The symbol prefix for a currency code, or `''` while the gate is shut.
 *
 * The gate withholds the UNIT CONVENTION as a whole — symbol AND separators
 * (see `formatCurrency`); this function is only the symbol half.
 */
function currencySymbolPrefix(upperCode: string, rawCode: string): string {
  if (!currencySymbolGateOpen) return '';
  // The TABLE is compile-time exhaustive over `SupportedCurrency`; this READ
  // is deliberately wider so an unknown code (a legacy row, a typo) still
  // renders as `XYZ 1,234.56` instead of throwing.
  const table: Readonly<Record<string, string>> = CURRENCY_SYMBOL;
  const symbol = table[upperCode] ?? rawCode;
  return `${symbol} `;
}

// ---------------------------------------------------------------------------
// Currency — PR 2 hybrid policy (AD-6): currency code is the authority of
// format. The function reads `i18next.language` for label/symbol-form
// choices only (currently a no-op — the symbol form is keyed by currency
// code, and the grouping rules live entirely in the LATAM/INTL sets).
// ---------------------------------------------------------------------------

/**
 * Hand-rolled currency formatter (no `Intl.NumberFormat`).
 *
 * Contract:
 *
 *   1. Currency code is the authority of format. `formatCurrency(1234.56,
 *      'ARS')` is LATAM-grouped (`.` thousands + `,` decimals) regardless
 *      of the active UI locale; `formatCurrency(1234.56, 'USD')` is
 *      INTL-grouped (`,` thousands + `.` decimals). Unknown codes fall
 *      back to the INTL default and use the code itself as the symbol
 *      (e.g. `XYZ 1,234.56`).
 *   2. Minor-unit precision is per-code (REQ-004 / REQ-007): a code in
 *      `ZERO_DECIMAL_CURRENCIES` renders 0 decimals, a code in
 *      `THREE_DECIMAL_CURRENCIES` renders 3 decimals, and every other
 *      code renders 2. The fraction is DROPPED whenever it would render
 *      all zeros — `'0'.repeat(minorUnit)` — so `1234` under a 3-decimal
 *      code is `KD 1,234`, never `KD 1,234.000`.
 *   3. Grouping separators are per-code with an explicit override
 *      (REQ-005). `SEPARATOR_OVERRIDES` lists LATAM-classified codes whose
 *      national convention is INTL grouping (MXN, GTQ, …); the override
 *      SET wins over group membership and is never a mutation of
 *      `LATAM_CURRENCIES`.
 *   4. Symbol form is keyed by `CURRENCY_SYMBOL`. UYU renders `$U`,
 *      USD renders `US$`, ARS renders `$`, etc. (Different from the old
 *      `formatCurrency`, which collapsed UYU / ARS / USD to a single
 *      `$` — the AD-6 symbol table disambiguates them.)
 *   5. A space separates the symbol from the number for both grouping
 *      styles (`US$ 1,234.56`, `R$ 1.234,56`). The old format glued them
 *      (`$1,234.50`); the space makes the symbol stand out from the
 *      digits.
 *   6. Negative values are prefixed with `-` BEFORE the symbol
 *      (`-US$ 1,234.56`) — matches the LATAM / INTL norm. The old
 *      format did the same; this preserves the existing call-site
 *      ergonomics.
 *   7. While the hydration gate is shut, rules 1-6 are all suspended: the
 *      code is an unconfirmed placeholder, so the output is the bare
 *      `1234.56` — no symbol, no thousands separator, no unit convention
 *      of any kind (the precision also defaults to 2). Re-opened, the same
 *      call returns `US$ 1,234.56`. See `currencySymbolGateOpen` for why
 *      the separators are part of the gate.
 *
 * The function intentionally reads `i18next.language` internally so a
 * future round of work (PR 3) can branch on language for things like a
 * localized currency label or a kanji "¥" suffix without changing the
 * signature. Today's implementation does not branch on the language.
 */
/**
 * The shared number body of `formatCurrency` / `formatCurrencyAmount`.
 * While the gate is shut the code is only the store's PLACEHOLDER SEED, so
 * it is not an input to the format at all: LATAM vs INTL grouping and the
 * minor-unit rule both encode a unit the profile row has not confirmed. The
 * formatters deliberately IGNORE the code and emit a bare number
 * (`1234.56`) until the gate opens. See the gate doc above for the 1000x
 * misread this prevents.
 */
function formatAmountParts(
  value: number,
  upperCode: string,
): { sign: string; number: string } {
  const gateShut = !currencySymbolGateOpen;
  // The override WINS over group membership: a LATAM-classified code in the
  // override set renders with INTL separators. The override is a SET read, not
  // a mutation of `LATAM_CURRENCIES` (REQ-005).
  const override = SEPARATOR_OVERRIDES.has(upperCode);
  const latamStyle = LATAM_CURRENCIES.has(upperCode) && !override;
  // Precision model: 0 (zero-decimal), 3 (three-decimal), else 2. While the
  // gate is shut the code is an unconfirmed seed, so the unit convention is
  // suspended and the default is 2 (REQ-007).
  const minorUnit: 0 | 2 | 3 = gateShut ? 2 : currencyMinorUnit(upperCode);
  const fixed = Math.abs(value).toFixed(minorUnit);
  const [intPart, decPart = ''] = fixed.split('.');
  // Hand-rolled grouping: thousands separator every 3 digits from the
  // right, no leading separator. An empty `groupSep` is the shut gate's bare
  // form — the lookahead still runs and matches, it just replaces nothing.
  const groupSep = gateShut ? '' : latamStyle ? '.' : ',';
  // A shut gate keeps a plain `.` so the two decimals stay readable as a
  // decimal point rather than collapsing into the integer digits.
  const decSep = gateShut ? '.' : latamStyle ? ',' : '.';
  const withSeparators = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, groupSep);
  // Drop the decimal segment when it would render all zeros — length-aware so
  // a 2-decimal code compares against `'00'` and a 3-decimal code against
  // `'000'` (`'0'.repeat(minorUnit)`). Keeps `formatCurrency(0, 'ARS')` as
  // `'$ 0'` and `formatCurrency(1234, 'KWD')` as `'KD 1,234'` rather than
  // `'$ 0,00'` / `'KD 1,234.000'`. PR 2 spec table, WU-2.3 zero edge case;
  // S-004.2 / S-007.2 for the 3-decimal branch.
  const zeroFraction = minorUnit > 0 ? '0'.repeat(minorUnit) : '';
  const hasNonZeroDecimal = decPart !== '' && decPart !== zeroFraction;
  const number = hasNonZeroDecimal
    ? `${withSeparators}${decSep}${decPart}`
    : withSeparators;
  const sign = value < 0 ? '-' : '';
  return { sign, number };
}

export function formatCurrency(value: number, currencyCode: string): string {
  const upperCode = currencyCode.toUpperCase();
  const symbolPrefix = currencySymbolPrefix(upperCode, currencyCode);
  const { sign, number } = formatAmountParts(value, upperCode);
  return `${sign}${symbolPrefix}${number}`;
}

/**
 * The same amount formatting as `formatCurrency`, WITHOUT the symbol.
 * Use where a unit code is the label (e.g. the household card's
 * "También COP 12.198,09" secondary line) so code and symbol never
 * duplicate. Same grouping, precision, and fail-closed gate.
 */
export function formatCurrencyAmount(
  value: number,
  currencyCode: string,
): string {
  const { sign, number } = formatAmountParts(
    value,
    currencyCode.toUpperCase(),
  );
  return `${sign}${number}`;
}

/**
 * Currency without the decimal fraction — "US$ 812.24" renders as
 * "US$ 812". Used by the capsule chart amounts and the day-detail
 * total, where the cents add noise to an already long label (UYU has
 * no cents in practice). Mirrors `formatCurrency`'s grouping policy,
 * symbol form and fail-closed gate.
 */
export function formatCurrencyWhole(
  value: number,
  currencyCode: string,
): string {
  const upperCode = currencyCode.toUpperCase();
  // The separator override applies here too: the whole-number format is the
  // SAME unit convention with the fraction truncated, so an overridden LATAM
  // code (MXN, GTQ, …) must group INTL here as well — otherwise charts and
  // totals would disagree on the same screen (REQ-005).
  const latamStyle =
    LATAM_CURRENCIES.has(upperCode) && !SEPARATOR_OVERRIDES.has(upperCode);
  const symbolPrefix = currencySymbolPrefix(upperCode, currencyCode);
  const rounded = Math.abs(value).toFixed(0);
  // Same gate rule as `formatCurrency`: a shut gate emits the bare integer,
  // ungrouped, because the code it would group by is an unconfirmed seed.
  const groupSep = currencySymbolGateOpen ? (latamStyle ? '.' : ',') : '';
  const withSeparators = rounded.replace(/\B(?=(\d{3})+(?!\d))/g, groupSep);
  const sign = value < 0 ? '-' : '';
  return `${sign}${symbolPrefix}${withSeparators}`;
}

/**
 * Rough UUID generator. We use this for local-only ids (e.g. the
 * `temp_id` on `ReviewItem` rows). Don't use for anything that
 * will hit the database.
 */
export function tempId(): string {
  // crypto.getRandomValues is available on Hermes >= 0.71 and on web.
  const random = (length: number) =>
    Array.from({ length }, () =>
      Math.floor(Math.random() * 16).toString(16),
    ).join('');
  return `${random(8)}-${random(4)}-${random(4)}-${random(4)}-${random(12)}`;
}

// ---------------------------------------------------------------------------
// Display-only category name truncation
// ---------------------------------------------------------------------------

/**
 * Default display cap for category names (device-testing feedback): names
 * created through the picker may be up to 40 chars
 * (`MAX_CATEGORY_NAME_LENGTH`), but the picker grid cells and the category
 * rows/cards render a 14-char guarantee. Character-based ON PURPOSE — React
 * Native's `numberOfLines={1}` truncates by WIDTH, which does not cut a
 * 25-char name that fits inside a wide cell.
 */
export const DISPLAY_MAX_CATEGORY_NAME_LENGTH = 14;

/**
 * Display-only truncation for long category names. NEVER mutates the stored
 * name — it returns a new display string and the full name keeps being
 * saved/persisted; callers apply it only where the name is RENDERED.
 *
 * A name that fits (`length <= maxLength`) is returned unchanged; a longer
 * name becomes `name.slice(0, maxLength - 1) + '…'` — the single-char
 * ellipsis `…` (U+2026), the same ellipsis the i18n catalogs use
 * ("Cargando…", "Loading…"), so the visible result is exactly `maxLength`
 * chars.
 */
export function truncateCategoryName(
  name: string,
  maxLength: number = DISPLAY_MAX_CATEGORY_NAME_LENGTH,
): string {
  if (name.length <= maxLength) return name;
  return `${name.slice(0, maxLength - 1)}…`;
}
