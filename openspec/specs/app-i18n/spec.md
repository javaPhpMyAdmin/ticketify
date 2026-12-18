# App i18n Specification

## Purpose

Ticketify mobile ships multilingual UI copy and locale-aware formatters across **nine** locales in a base + sparse-override hierarchy: `en` (generic English), `es-419` (neutral Latin-American Spanish — the Spanish **base, source of truth, and runtime default**), `es-AR` (Rioplatense Spanish voseo override), `es-ES` (Peninsular Spanish `vosotros` override), `pt-BR` (Brazilian Portuguese base), `pt-PT` (European Portuguese sparse override), and the full `fr-FR`, `it-IT`, and `de-DE` catalogs. `es-AR` and `es-ES` carry only the leaves that genuinely diverge from `es-419`; `pt-PT` carries only leaves that diverge from `pt-BR` plus a fully translated `legal` namespace. The catalog shape is specified by `locale-catalog-hierarchy`, and device-tag resolution by `spanish-regional-detection`. The capability covers device locale detection via `expo-localization`, a manual override persisted in `expo-secure-store` and surfaced through a Settings selector, CLDR `_one` / `_other` plural keys via i18next v26, and locale-aware formatters for dates, months, weekdays, time, percentages, and currency. Currency formatting follows a **hybrid policy**: the **currency code** drives the number grouping, decimals, and symbol (so `ARS`/`UYU` always render with LATAM grouping `.` thousands + `,` decimals, `USD`/`EUR` always render with international grouping `,` thousands + `.` decimals), while the **user's UI locale** drives string-based labels and any auxiliary text — `formatCurrency` is independent of `i18next.language` and takes the currency code as the formatting authority.

Out of scope (recap): grammatical-gender selectors; backend strings (none exist); locales beyond the nine shipped (en / es-419 / es-AR / es-ES / pt-BR / pt-PT / fr-FR / it-IT / de-DE); right-to-left languages; `dayjs` / `date-fns` / `Intl` adoption; server-side locale-aware RPCs; a first-run onboarding language picker; a `profiles.locale` column; changing the default currency code — the default is `USD` and stays independent of UI language (NFR-7), and the seed, the region-derived default, and the no-backfill rule are owned by `currency-universality` REQ-3 / REQ-4 / REQ-5.

## Requirements

### REQ-1: Locale catalog and namespace structure

The system SHALL ship **nine** locales — `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE` — declared as `supportedLngs`. `es-419` SHALL remain the Spanish base and the first-launch default. The per-language `fallbackLng` map SHALL route `es-AR`/`es-ES` through `es-419`, `pt-PT` through `pt-BR`, and `fr-FR`/`it-IT`/`de-DE` directly through `en` before the global `en` default. Locale files SHALL live under `src/i18n/locales/{tag}/` with **18** namespaces each: `common`, `tabs`, `settingsLanguage`, `auth`, `settings`, `tickets`, `receipts`, `household`, `analytics`, `errors`, `a11y`, `currency`, `date`, `pro`, `legal`, `onboarding`, `bootSplash`, `categories`. Key naming stays namespace-scoped and dotted; plurals stay `_one`/`_other`.
(Previously: Eight locales, no German directory, and the fallback map covered only Spanish, Portuguese, French, and Italian routing.)

#### Scenario: Nine locale directories exist

- GIVEN the repository at rest
- WHEN `src/i18n/locales/` is listed
- THEN it contains exactly `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE`

#### Scenario: Fresh install still defaults to es-419

- GIVEN a fresh install with `override === 'auto'` on an `es-MX` device
- WHEN the app boots
- THEN the active language is `es-419`

#### Scenario: de-DE falls back through en only

- GIVEN the active locale is `de-DE` and a key is missing
- WHEN `t(key)` is called
- THEN i18next walks `en` and does not throw

#### Scenario: Existing fr-FR and it-IT fallback unchanged

- GIVEN the active locale is `fr-FR` or `it-IT` and a key is missing
- WHEN `t(key)` is called
- THEN i18next walks `en` and does not throw

#### Scenario: Each locale ships the same 18 namespaces

- GIVEN each of the nine locale directories
- WHEN it is listed
- THEN it contains the same 18 namespace files

### REQ-2: Device locale detection and fallback mapping

The pure detector `detectLocale(languageTag, regionCode?)` SHALL return one of the nine supported locales. English `en-*` → `en`; Spanish `es-AR` → `es-AR`, `es-ES` → `es-ES`, every other `es-*` → `es-419`; Portuguese region `PT` → `pt-PT`, every other `pt-*` → `pt-BR`. Any `fr-*` tag SHALL resolve to `fr-FR` and any `it-*` tag SHALL resolve to `it-IT`, regardless of region. **Any `de-*` tag and bare `de` SHALL resolve to `de-DE`**, regardless of region (`de-AT`, `de-CH`, `de-LI`, `de_DE` all collapse to the single shipped variant). Any other language, an empty tag, or a missing locale array SHALL fall back to `en`.
(Previously: `de-DE` and all `de-*` tags fell back to `en`; French and Italian were the only non-Spanish/Portuguese language-level mappings.)

#### Scenario: de-DE resolves to de-DE

- GIVEN `languageTag = 'de-DE'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Any German region resolves to de-DE

- GIVEN `languageTag = 'de-AT'` (or `de-CH`, `de-LI`, `de_DE`, bare `de`)
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Explicit German regionCode is region-agnostic

- GIVEN `languageTag = 'de'` and `regionCode = 'AT'` (or `CH`, `LI`)
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Existing mappings are unchanged

- GIVEN `es-AR`, `es-ES`, `es-MX`, `pt-PT`, `pt-BR`, `pt-AO`, `en-US`, bare `es`, bare `pt`, `fr-CA`, or `it-CH`
- WHEN `detectLocale` runs
- THEN the result matches the pre-change mapping

#### Scenario: Unsupported tag still falls back to en

- GIVEN `languageTag = 'ja-JP'` (or `ko-KR`, empty, or undefined)
- WHEN `detectLocale` runs
- THEN it returns `'en'`

### REQ-3: Manual override, persistence, and active language resolution

The Settings language selector SHALL expose **ten** options in fixed order: `auto`, `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE`, sourced from `settingsLanguage` keys of the same names. The `de-DE` row SHALL be appended after `it-IT`. The override SHALL persist in `expo-secure-store` under `ticketify.locale.override` with value `'auto' |` the nine locale tags. A stored value outside that union SHALL read back as no override. Selecting a value SHALL call `i18next.changeLanguage()` and re-render live without restart. The `LocaleOverride` union and the secure-store allow-list SHALL each contain exactly those ten values.
(Previously: Nine options and a nine-value union with no German.)

#### Scenario: User selects German

- GIVEN the user is in `en` and picks `Deutsch`
- WHEN selection commits
- THEN `ticketify.locale.override === 'de-DE'` persists and the UI switches to `de-DE` live

#### Scenario: de-DE override survives cold start

- GIVEN `ticketify.locale.override === 'de-DE'` and the app is killed
- WHEN the app cold-starts
- THEN the active language is `de-DE`

#### Scenario: Tampered override falls back to device locale

- GIVEN the stored override is `'xx-XX'` (outside the union)
- WHEN the store hydrates
- THEN it reads as no override and the device locale wins

#### Scenario: Auto still resolves to detection

- GIVEN `override === 'auto'`
- WHEN the active language resolves
- THEN it equals `detectLocale` output

### REQ-4: Locale-aware formatters (hybrid policy)

The system SHALL expose locale-aware formatters operating per the hybrid policy: the **currency code** drives the number grouping, decimals, and symbol (LATAM currencies `ARS`/`UYU`/`BRL`/`MXN` always render with `.` thousands + `,` decimals; international currencies `USD`/`EUR`/`GBP` always render with `,` thousands + `.` decimals), while the **user's UI locale** drives string-based labels and any auxiliary text. The formatter surface SHALL include `formatDate`, `formatShortDate`, `formatMonthFull`, `formatMonthAbbr`, `formatWeekday`, `formatRelativeDay`, `formatTime`, `formatPercent`, and `formatCurrency`. `formatCurrency(value, currencyCode)` SHALL be independent of `i18next.language` — its signature takes the currency code as the formatting authority and reads the UI locale internally only for label choices. `formatRelativeDay` SHALL produce `Hoy` / `Today` / `Hoje` for today, `Ayer` / `Yesterday` / `Ontem` for yesterday, and `formatShortDate` output otherwise. `formatTime` SHALL use `a. m.` / `p. m.` meridiem in es-AR and 24-hour notation (`14:30`) in pt-BR and en. PR 2 SHALL ship these as wrappers that accept a `locale` argument and keep legacy es-AR behavior on no-locale call sites; PR 3 SHALL consolidate into a single locale-aware implementation.

(Previously: scenario 9 stated `formatCurrency(1234.56, 'ARS')` → `ARS 1.234,56`. The shipped formatter has always rendered `$ 1.234,56` (`CURRENCY_SYMBOL.ARS = '$'`) and `scripts/test-format-currency.mjs` pins that string. This delta aligns the spec with the code — no behavior change — and is required because this change touches the symbol table.)

> Source: change `currency-universality` (archived 2026-10-03). Merged from delta `openspec/changes/archive/2026-10-03-currency-universality/specs/app-i18n/spec.md`.

**Given/When/Then**:

1. Given locale is `en` and the input date is today, When `formatRelativeDay(today)` runs, Then output is `Today`.
2. Given locale is `es-AR` and the input date is one day before today, When `formatRelativeDay(yesterday)` runs, Then output is `Ayer`.
3. Given locale is `pt-BR` and `'2027-02-12'`, When `formatShortDate('2027-02-12')` runs, Then output is `12 de fev. de 2027`.
4. Given locale is `en` and `'2027-02-12'`, When `formatShortDate('2027-02-12')` runs, Then output is `Feb 12, 2027`.
5. Given locale is `es-AR` and `'2027-02-12T14:30'`, When `formatTime` runs, Then output is `02:30 p. m.`.
6. Given locale is `pt-BR` and `'2027-02-12T14:30'`, When `formatTime` runs, Then output is `14:30`.
7. Given currency code is `USD` and the UI locale is `es-AR`, When `formatCurrency(1234.56, 'USD')` runs, Then output is `US$ 1,234.56` (USD drives international grouping: `,` thousands + `.` decimals — the UI locale does not change the number shape).
8. Given currency code is `USD` and the UI locale is `en`, When `formatCurrency(1234.56, 'USD')` runs, Then output is `US$ 1,234.56` (USD drives international grouping: `,` thousands + `.` decimals).
9. Given currency code is `ARS` and the UI locale is `en`, When `formatCurrency(1234.56, 'ARS')` runs, Then output is `$ 1.234,56` (ARS drives LATAM grouping: `.` thousands + `,` decimals, and the `CURRENCY_SYMBOL` entry for ARS is `$`, regardless of the UI locale).
10. Given currency code is `UYU` and the UI locale is `pt-BR`, When `formatCurrency(1234.56, 'UYU')` runs, Then output is `$U 1.234,56` (UYU drives LATAM grouping: `.` thousands + `,` decimals).
11. Given currency code is `BRL` and the UI locale is `en`, When `formatCurrency(1234.56, 'BRL')` runs, Then output is `R$ 1.234,56` (BRL drives LATAM grouping regardless of the UI locale).

NOTE: scenarios 7-11 demonstrate that **currency code is the formatting authority**. The UI locale does not affect the number shape. `ARS`/`UYU`/`BRL`/`MXN` and other LATAM currencies always use `.` thousands + `,` decimals; `USD`/`EUR`/`GBP` always use `,` thousands + `.` decimals. The locale only changes the symbol form (e.g. `US$` vs `$US`) and any auxiliary copy.

### REQ-5: Pluralization (CLDR `_one` / `_other`)

The system SHALL use i18next's built-in `_one` / `_other` CLDR suffix scheme for plural keys. Zero SHALL match `_other`. Plural keys SHALL be nested under their parent namespace (e.g. `subscription.daysRemaining_one`, `subscription.daysRemaining_other`). The system SHALL NOT add `i18next-icu` or any ICU plugin; `_zero`, `_two`, `_few`, `_many` keys SHALL NOT be used in any locale file.

**Given/When/Then**:

1. Given `daysRemaining === 1` and locale is `es-AR`, When `t('subscription.daysRemaining', { count: 1 })` runs, Then output is `Queda 1 día`.
2. Given `daysRemaining === 5` and locale is `es-AR`, When `t('subscription.daysRemaining', { count: 5 })` runs, Then output is `Quedan 5 días`.
3. Given `daysRemaining === 0` and locale is `en`, When `t('subscription.daysRemaining', { count: 0 })` runs, Then output is `0 days left` (`_other` covers zero).
4. Given `daysRemaining === 1` and locale is `pt-BR`, When `t('subscription.daysRemaining', { count: 1 })` runs, Then output is `Resta 1 dia`.

### REQ-6: Boot integrity and language-ready gate

The system SHALL NOT fade out `BootSplash` (or call `setBooted(true)`) until `i18n.isInitialized === true`. On cold start, the first rendered frame MUST display locale-correct labels — never raw key names like `t('tabs.home')`. If `i18n.init()` fails (corrupt JSON, resource error), the system SHALL log the error and fall back to `es-AR` instead of crashing.

**Given/When/Then**:

1. Given `i18n.init()` is in flight at boot, When `BootSplash` is mounted, Then the splash stays visible and `setBooted(true)` is not called.
2. Given `i18n.isInitialized === true` after init resolves, When `BootSplash` fades out, Then the first frame shows localized tab labels (`Inicio` / `Home` / `Início`), never raw keys.
3. Given `i18n.init()` throws (corrupt locale JSON), When the error propagates, Then the system logs the error and the active language becomes `es-AR`; the app does not crash.

### REQ-7: Per-screen stack titles (no root-layout titles)

The system SHALL set each screen's title via `<Stack.Screen options={{ title }} />` declared INSIDE the screen component, NOT in the root layout (`src/app/_layout.tsx`). Each screen SHALL read its title from `t('namespace.title')` so titles remain locale-aware. The root layout SHALL NOT contain hardcoded `Stack.Screen options={{ title: 'Estadísticas Pro' }}` blocks for migrated screens — those titles move into the screen files.

**Given/When/Then**:

1. Given the Pro Charts screen renders in `pt-BR`, When the screen mounts, Then the header title is `Gráficos Pro` (the `pt-BR` translation of `pro.chartsTitle`).
2. Given the active language changes from `en` to `es-AR` while the Pro Charts screen is mounted, When re-render occurs, Then the header title updates to `Estadísticas Pro` live.

### REQ-8: Currency label translation (`currency.*` namespace)

The system SHALL expose currency display names as i18n keys under the `currency.*` namespace, NOT as hardcoded strings, for exactly the fourteen codes in `currency-universality` REQ-1 (`ARS`, `AUD`, `BRL`, `CAD`, `CLP`, `COP`, `EUR`, `GBP`, `JPY`, `MXN`, `PEN`, `PYG`, `USD`, `UYU`). The three full locales (`en`, `es-419`, `pt-BR`) SHALL each carry all fourteen keys — including the existing `UYU` / `USD` / `ARS` / `BRL` names (`Peso uruguayo` / `Uruguayan peso` / `Peso uruguaio`; `Dólar estadounidense` / `US dollar` / `Dólar americano`; `Peso argentino` / `Argentine peso` / `Peso argentino`; `Real brasileño` / `Brazilian real` / `Real brasileiro`). `es-AR` and `es-ES` SHALL keep the namespace empty (`{}`) and inherit the Spanish base: a currency name is region-neutral catalog copy, not a formatting concern. The catalog key type SHALL derive from the shipped `currency.json` keys rather than a hand-written union. These labels SHALL appear in `src/app/settings/currency.tsx` and any other selector that surfaces currency names.

(Previously: "At minimum the catalog SHALL cover `UYU`, `USD`, `ARS`, `BRL`". The four-code floor is replaced by the fourteen-code supported set; the `es-AR`/`es-ES` empty-override decision is now stated explicitly instead of being implied by the parity harness.)

> Source: change `currency-universality` (archived 2026-10-03). Merged from delta `openspec/changes/archive/2026-10-03-currency-universality/specs/app-i18n/spec.md`.

**Given/When/Then**:

1. Given locale is `es-AR`, When the currency selector renders the UYU row, Then the label is `Peso uruguayo` (resolved through `es-419`, not empty).
2. Given locale is `en`, When the currency selector renders the UYU row, Then the label is `Uruguayan peso`.
3. Given locale is `pt-BR`, When the currency selector renders the BRL row, Then the label is `Real brasileiro`.
4. Given locale is `es-ES` and the row is `MXN`, When the label resolves, Then it comes from `es-419` (sparse-override inheritance) and is never an empty string or a raw key.
5. Given a supported code with no matching key in `es-419`, When the selector source is type-checked, Then `pnpm typecheck` fails rather than the row rendering a raw key at runtime.

### REQ-9: Regional second-person register (voseo / vosotros / tuteo)

The system SHALL keep `es-AR` copy as Rioplatense Spanish voseo and `es-ES` copy as Peninsular Spanish (tuteo + `vosotros`), with `es-419` as neutral Latin-American Spanish. `pt-PT` copy SHALL use European Portuguese register (informal "tu"). For the household member suffix, the system SHALL expose `PLURAL_SECOND_PERSON` (`src/i18n/detector.ts`) and the translation key `household.youSuffix`: ` (vos)` in `es-AR`, ` (vosotros)` in `es-ES`, ` (você)` in `pt-BR`, ` (tu)` in `pt-PT`, and ` (you)` in `en`. The hardcoded literal ` (vos)` SHALL NOT appear in source code.

(Previously: `pt-PT` did not exist and `PLURAL_SECOND_PERSON`/`household.youSuffix` had no `pt-PT` mapping; Portuguese register was defined only for `pt-BR`.)

#### Scenario: es-AR household suffix uses vos

- GIVEN the household list renders in `es-AR`
- WHEN the current-user row renders
- THEN the label reads `Marcelo (vos)`

#### Scenario: es-ES household suffix uses vosotros

- GIVEN the household list renders in `es-ES`
- WHEN the current-user row renders
- THEN the label reads `Marcelo (vosotros)`, and `PLURAL_SECOND_PERSON['es-ES'] === ' (vosotros)'`

#### Scenario: pt-BR household suffix uses você

- GIVEN the household list renders in `pt-BR`
- WHEN the current-user row renders
- THEN the label reads `Marcelo (você)`

#### Scenario: pt-PT household suffix uses tu

- GIVEN the household list renders in `pt-PT`
- WHEN the current-user row renders
- THEN the label reads `Marcelo (tu)`, and `PLURAL_SECOND_PERSON['pt-PT'] === ' (tu)'`

#### Scenario: en household suffix uses you

- GIVEN the household list renders in `en`
- WHEN the current-user row renders
- THEN the label reads `Marcelo (you)`
### REQ-10: Architectural constraints (no Intl / no ICU / no dayjs; non-React helpers)

The system SHALL NOT introduce `Intl.*` usage, `i18next-icu`, `dayjs`, or `date-fns` anywhere in `src/**` or `scripts/**`. Module-level helpers that are not React components (e.g. `MANUAL_ERROR_MESSAGES` in `src/features/tickets/manual-form.ts`, the 6 user-safe error constants in `src/lib/supabase/feature-access.ts`, and the exports in `src/components/molecules/DatePickerField/calendar.ts`) MUST call `i18next.t()` directly — NOT `useTranslation()`.

**Given/When/Then**:

1. Given the codebase after PR 1, When `grep -rn 'Intl\.' src/ scripts/` runs, Then zero matches exist.
2. Given `MANUAL_ERROR_MESSAGES` is consumed in `manual-form.ts`, When the helper runs, Then it invokes `i18next.t('errors.manual.*')` directly (no `useTranslation()` hook).
3. Given `feature-access.ts` returns a user-safe error, When the error renders, Then it comes from `i18next.t('errors.featureAccess.*')` and resolves in the active locale.

### REQ-11: First-run behavior

The system SHALL NOT display a first-run language picker. The first launch SHALL use the device-locale detection result (REQ-2) as the active language. Users discover and change the language via the Settings selector (REQ-3).

**Given/When/Then**:

1. Given a fresh install on a device with locale `en-US`, When the app first launches, Then the active language is `en` and no language-picker screen is shown.
2. Given a fresh install on a device with locale `pt-BR`, When the app first launches, Then the active language is `pt-BR` (no picker).

### REQ-12: Primary-flow coverage (PR 2)

The system SHALL provide full feature parity across all nine locales for the primary user journey: auth screens (`sign-in`, `sign-up`, `forgot-password`, `reset-password`), tabs (`home`, `analytics`, `history`, `profile`), settings screens (`profile-edit`, `budget`, `category-budgets`, `currency`, `household`, `export`), the ticket flow (`manual`, `review`, `camera`), `features/*` hooks, the 6 user-safe error messages in `src/lib/supabase/feature-access.ts`, the 6 `MANUAL_ERROR_MESSAGES` codes in `src/features/tickets/manual-form.ts`, and the `DatePickerField` calendar copy. PR 2 SHALL NOT include `src/app/pro/charts.tsx`, `src/app/receipts/[id].tsx`, drill-downs, or the long-tail feature components — those belong to REQ-13.

**Given/When/Then**:

1. Given PR 2 has merged, When the primary flow is walked in each locale (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE`), Then no raw key strings (`home.title`, `auth.signIn`) are visible anywhere on the journey.
2. Given a Supabase read fails with a user-safe error code, When the user lands on the error toast, Then the message renders in the active locale (`No se pudieron cargar los datos. Inténtalo de nuevo.` in es-AR, etc.).
3. Given the DatePickerField opens in `pt-BR`, When the calendar renders, Then month names and weekday labels render in Portuguese.

### REQ-13: Long-tail coverage and consolidations (PR 3)

The system SHALL provide full feature parity across all nine locales for `src/app/pro/charts.tsx`, `src/app/receipts/[id].tsx`, drill-downs (`categories/[key]`, `items/[name]`, `stores/[name]`), and the feature components `features/analytics/**`, `features/charts/**`, `features/items/**`, `features/export/**`. PR 3 SHALL consolidate the three duplicated currency-format maps (`src/lib/format.ts:8-16`, `src/features/charts/components/CategoryDonut.tsx:78-86`, `src/features/charts/components/ChartLegend.tsx:63-81`) onto a single locale-aware `formatCurrency` exported from `src/lib/format.ts`. PR 3 SHALL consolidate the two parallel month-name arrays (`MONTHS_SHORT_ES` / `MONTHS_FULL_ES` in `format.ts` AND `MONTHS_ABBR_ES_AR` / `MONTHS_FULL_ES_AR` in `DatePickerField/calendar.ts`) onto a single locale-aware source. PR 3 SHALL rewrite `formatDateES` to clean state (no legacy es-AR-only signatures).

**Given/When/Then**:

1. Given PR 3 has merged, When `grep -rn 'CURRENCY_SYMBOL' src/features/charts/` runs, Then zero matches exist — `CategoryDonut.tsx` and `ChartLegend.tsx` import `formatCurrency` from `lib/format.ts`.
2. Given `CategoryDonut` renders a UYU slice, When the chart draws the label, Then the formatted text matches `formatCurrency(value, 'UYU', locale)` exactly.
3. Given `formatShortDate` runs for locale `en` and `'2027-02-12'`, When the output is compared to the picker internals' `formatDateES` rewrite, Then they share the same locale-keyed data source — no separate `MONTHS_*_ES` array exists in `format.ts`.

### REQ-14: Currency catalog acceptance gate

The catalog-parity acceptance criteria SHALL cover the extended `currency.*` namespace: the three full locales ship all fourteen keys, the two regional Spanish overrides ship `{}`, and the selector renders exactly the `currency-universality` supported set with no second hardcoded list.

> Source: change `currency-universality` (archived 2026-10-03). Merged from delta `openspec/changes/archive/2026-10-03-currency-universality/specs/app-i18n/spec.md`. This is the `app-i18n`-side acceptance statement for what `currency-universality` REQ-6 and REQ-1.2 own normatively; the counts themselves are restated here because the `currency` namespace is an i18n catalog and the parity harness is an i18n gate.

**Given/When/Then**:

1. Given `scripts/test-i18n-catalog-parity.mjs` runs after this change, When its full-completeness check executes, Then it reports 18 namespace files per full locale and the pinned expanded-flatten leaf totals: `975` for `en`/`es-419`/`pt-BR` and `977` for the draft `fr-FR`/`it-IT`/`de-DE` catalogs.
2. Given `es-AR/currency.json` and `es-ES/currency.json`, When they are read, Then both are `{}` and `currency` is still a named member of both the `EMPTY_FILES` set and the `PENINSULAR_EMPTY_NAMESPACES` map.
3. Given the currency selector source, When it is read, Then no second currency-code array and no hand-written `as 'currency:…' | …` union exists.

### REQ-15: fr-FR / it-IT language labels in every shipped catalog

The `settingsLanguage` namespace SHALL carry `fr-FR` and `it-IT` label keys. Each **full locale** (`en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE`) and each catalog that physically ships a complete `settingsLanguage` (`es-ES`, `pt-PT`) SHALL carry the labels; `es-AR` MAY stay `{}` and resolve them through `es-419`. Every one of the nine active locales SHALL resolve both labels to a non-empty, non-raw, localized string.

#### Scenario: Labels present in full catalogs

- GIVEN `en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE` `settingsLanguage`
- WHEN each is read
- THEN it contains `fr-FR` and `it-IT` keys

#### Scenario: es-AR resolves labels through es-419

- GIVEN `es-AR/settingsLanguage.json` is `{}`
- WHEN the picker renders the French and Italian rows in `es-AR`
- THEN both labels resolve from `es-419`, never a raw key

#### Scenario: pt-PT carries its own label set

- GIVEN `pt-PT/settingsLanguage.json`
- WHEN read
- THEN it carries `pt-PT`, `fr-FR`, and `it-IT`

### REQ-16: Locale formatting reuses existing pt-PT Intl and region currency mapping

The system SHALL reuse the existing locale-aware formatter behavior for `pt-PT` without changing the format engine. Date/time/number formatting for `pt-PT` SHALL follow the same `Intl`/formatter path already used for shipped locales, and the currency/region mapping SHALL continue to resolve region `PT` to `EUR` as already defined. This change SHALL NOT introduce a new formatting engine and SHALL NOT change formatting results for existing locales.

#### Scenario: PT region resolves to EUR

- GIVEN the device/region resolution yields region `PT`
- WHEN the default currency is derived
- THEN the currency code is `EUR`

#### Scenario: pt-PT formats time with existing locale path

- GIVEN the active locale is `pt-PT` and a timestamp is formatted
- WHEN `formatTime` (or the existing locale-aware time formatter) runs
- THEN it uses the existing `pt-PT` locale formatting path and produces a locale-correct result without engine changes

#### Scenario: Existing locale formatting remains unchanged

- GIVEN the active locale is `es-AR`, `es-ES`, `es-419`, `pt-BR`, or `en`
- WHEN currency/date/time formatting runs after this change
- THEN the formatted output is unchanged from pre-change behavior

### Requirement: French / Italian register and EUR currency

`fr-FR` and `it-IT` copy SHALL use the informal second-person singular (`tu`) register, matching `pt-PT`; formal `vous` / `Lei` SHALL NOT be used. Currency SHALL reuse the existing region map: regions `FR`, `BE`, `LU`, and `IT` already resolve to `EUR`, so no formatter or symbol change is required. Existing locales' formatting output SHALL remain unchanged.

#### Scenario: French copy uses tu

- GIVEN a `fr-FR` household or onboarding string
- WHEN rendered
- THEN it uses `tu`/`ton` forms, not `vous`

#### Scenario: Italian copy uses tu

- GIVEN an `it-IT` household or onboarding string
- WHEN rendered
- THEN it uses `tu`/`tuo` forms, not `Lei`

#### Scenario: FR/BE/LU/IT default to EUR

- GIVEN a device region of `FR`, `BE`, `LU`, or `IT`
- WHEN the default currency is derived
- THEN the code is `EUR` through the existing map

### REQ-17: de-DE language label in every shipped catalog

The `settingsLanguage` namespace SHALL carry a `de-DE` label key with display value `Deutsch`. Each full locale (`en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE`) and each catalog that physically ships a complete `settingsLanguage` (`es-ES`, `pt-PT`) SHALL carry the label. `es-AR` MAY stay `{}` and SHALL resolve the label through `es-419`. Every active locale SHALL resolve `de-DE` to a non-empty, non-raw, localized string. This SHALL be the only leaf added to existing locale catalogs; no pre-existing leaf value and no SHA pin SHALL change.

#### Scenario: Label present in full catalogs and shipped settingsLanguage files

- GIVEN `en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE`, `es-ES`, and `pt-PT` `settingsLanguage`
- WHEN each is read
- THEN it contains a `de-DE` key with value `Deutsch`

#### Scenario: es-AR resolves label through es-419

- GIVEN `es-AR/settingsLanguage.json` is `{}`
- WHEN the picker renders the German row in `es-AR`
- THEN the label resolves from `es-419`, never a raw key

#### Scenario: No pre-existing leaf value or SHA pin changed

- GIVEN the pre-change catalogs for existing locales
- WHEN compared to post-change catalogs
- THEN only the `settingsLanguage.de-DE` label leaf was added and no other leaf value and no SHA pin changed

### REQ-18: German formal register and DACH currency behavior

`de-DE` copy SHALL use the formal `Sie` register consistently across UI and legal copy; informal `du`/`ihr` SHALL NOT be used. Currency formatting SHALL remain region-driven with no format-logic changes: device regions `DE` and `AT` SHALL continue to resolve to `EUR`, and `CH` and `LI` SHALL continue to resolve to `CHF`, through the existing region/currency mapping.

#### Scenario: German copy uses Sie

- GIVEN a `de-DE` household, onboarding, or auth string
- WHEN rendered
- THEN it uses `Sie`/`Ihr`/`Ihnen` forms, not `du`/`dein`

#### Scenario: DACH regions keep existing currency defaults

- GIVEN device regions `DE`, `AT`, `CH`, and `LI`
- WHEN the default currency is derived
- THEN `DE` and `AT` resolve to `EUR`, and `CH` and `LI` resolve to `CHF` with no formatter changes

### REQ-19: Long German strings do not regress review-title layout

Long German compounds in tight layouts SHALL be smoke-tested, especially the review-title and other constrained headers. Verification SHALL account for both baselines: the original feature work was based on commit `85f8a08` and final verification ran on `feat/add-de-de-locale-release` @ `12f742a`; both predate the open PR #237 review-title fix (head `51b1e4a`), which is not present in either de-DE baseline. The change MUST NOT regress the review-title behavior delivered by PR #237 and MUST avoid pre-existing copy changes.

> Status at archive time: this constrained-width German smoke is a release/sign-off gate and remains NOT EXECUTED. The archived verify-report records it as a WARNING, not a pass; no layout verification is claimed here.

#### Scenario: Review title remains stable under German copy

- GIVEN the review screen rendered in `de-DE` on a constrained width
- WHEN the German review title is displayed
- THEN it does not overlap or clip in a way that regresses the pending PR #237 review-title fix (head `51b1e4a`), which was not present in the de-DE baselines

#### Scenario: Verification accounts for branch baseline

- GIVEN PR #237 was open (head `51b1e4a`) and its review-title fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification)
- WHEN verification records its baseline
- THEN the report records both baselines and treats the German long-string smoke as an unexecuted release/sign-off gate, without asserting a layout pass

### REQ-20: Rollback restores pre-de-DE behavior

Rollback SHALL be performed by reverting the stacked PR set for this change. Because the locale override is client-only and there is no migration, a rollback SHALL return `de-*` and bare `de` device resolution to `en` and SHALL remove `de-DE` from supported locale selection.

#### Scenario: Revert restores English fallback for German devices

- GIVEN the stacked PR set for `add-de-de-locale` is reverted
- WHEN a device reports `de-DE` or bare `de`
- THEN `detectLocale` resolves to `en` and `de-DE` is no longer a selectable/persistable supported locale

---


## Non-Functional Requirements

### NFR-1: Bundle size

The full i18n stack SHALL stay within the bundle budget despite shipping nine locales: i18next ~10 KB + react-i18next ~3 KB + `expo-localization` footprint, plus the catalogs. Because `es-AR` and `es-ES` are sparse overrides on the `es-419` base and `pt-PT` is a sparse override on the `pt-BR` base (see `locale-catalog-hierarchy` NFR-1), the extra regional catalogs SHALL add only their divergent leaves (plus `pt-PT/legal.json`, which is a full document) — not full catalog copies.

### NFR-2: No Intl / no ICU / no dayjs / no date-fns

The system SHALL NOT introduce `Intl.*`, `i18next-icu`, `dayjs`, or `date-fns` anywhere in `src/**` or `scripts/**`. `formatCurrency` and all other formatters SHALL stay hand-rolled; i18next's built-in CLDR suffix scheme SHALL cover plurals without any polyfill.

### NFR-3: Review budget per PR

PR 1 SHALL stay ≤ 400 lines; PR 2 and PR 3 SHALL each stay ≤ 1000 lines (binding override of the preflight 600, consistent with the `category-budgets` precedent).

### NFR-4: Typecheck and harness tests

`pnpm typecheck` MUST pass after every PR. A pure-function unit test (`scripts/test-i18n-detector.mjs`) SHALL cover the detector mapping for at least: `pt-BR` → `pt-BR`, `pt-PT` → `pt-PT`, `en-US` → `en`, `en-GB` → `en`, `es-AR` → `es-AR`, `es-ES` → `es-ES`, `es-MX` → `es-419`, bare `es` → `es-419`, `fr-FR`/`fr-CA`/bare `fr` → `fr-FR`, `it-IT`/`it-CH`/bare `it` → `it-IT`, `de-DE`/bare `de`/`de-*` → `de-DE`, empty/undefined/`ja-JP` → `en`. A catalog-parity harness (`scripts/test-i18n-catalog-parity.mjs`) SHALL pin the nine-locale file set, the 18-namespace uniformity, the sparse-override invariants (including `pt-PT` subset/legal completeness), and the regional leaf values.

### NFR-5: Accessibility (a11y)

Every `accessibilityLabel` and `accessibilityHint` SHALL be locale-aware. VoiceOver (iOS) and TalkBack (Android) MUST read the localized string for the active locale on `ReceiptRow`, `ItemDetail`, `ChartLegendItem`, and any other labeled element. Hidden / empty states MUST NOT leave focusable empty regions.

### NFR-6: First-run offline

Locale JSON files SHALL bundle via Metro. The system SHALL function offline on first launch — no network call required to render the active locale.

### NFR-7: Currency default and locale independence

The default currency code SHALL be `USD` and SHALL stay independent of UI language. Changing the active language SHALL NOT change the persisted currency, and `formatCurrency` SHALL continue to use the currency code's symbol and grouping regardless of which UI locale is active. The seed, the region-derived default, and the no-backfill rule are owned by `currency-universality` REQ-3 / REQ-4 / REQ-5.

(Previously: "The default currency code (`UYU`) SHALL stay independent of UI language", with a matching Purpose out-of-scope line asserting "`UYU` stays default". Both now say `USD`, and the region-derived default is a separate capability rather than an unstated exception.)

> Source: change `currency-universality` (archived 2026-10-03). Merged from delta `openspec/changes/archive/2026-10-03-currency-universality/specs/app-i18n/spec.md`.

### NFR-8: Nine-locale catalog integrity

Every locale SHALL ship the same 18 namespaces and the same key set (modulo the sparse-override model), and a parity harness SHALL pin it. No locale SHALL silently resolve a Spanish leaf through English while a base leaf exists.

### NFR-9: Regional register isolation

The Rioplatense register (`vos`, voseo conjugations) SHALL appear only in `es-AR`; the Peninsular register (`vosotros`, present-perfect compounds, Peninsular lexicon) SHALL appear only in `es-ES`; neither SHALL leak into `es-419`, `en`, or `pt-BR`. The parity harness SHALL assert the anti-leak both ways.

## Acceptance Gates

1. `pnpm typecheck` passes after PR 1, PR 2, and PR 3.
2. Manual — device matrix (PR 1): app launches in `es-AR` on Spanish (Argentina) simulator, `es-ES` on Spanish (Spain), `es-419` on Spanish (Mexico), `pt-BR` on Portuguese (Brazil), `fr-FR` on French, `it-IT` on Italian, `de-DE` on German, and `en` on English (US) and unsupported devices (global fallback). The Settings selector updates the UI live without restart. Manual override persists across cold start.
3. Manual — primary flow (PR 2): the auth + tabs + settings + ticket journey walks clean in all nine locales with no raw keys visible; user-safe Supabase errors render in the active locale.
4. Manual — long tail (PR 3): pro charts + receipts + drill-downs render in all nine locales; the duplicated currency maps and month arrays are gone; `formatDateES` is rewritten.
5. Unit — detector (`scripts/test-i18n-detector.mjs`): all mapping cases pass, including `es-ES → es-ES`, `es-MX → es-419`, bare `es → es-419`, `fr-FR → fr-FR`, `it-IT → it-IT`, `de-DE` and bare `de` → `de-DE`, and `ja-JP` → `en`.
5b. Unit — catalog parity (`scripts/test-i18n-catalog-parity.mjs`): nine-locale file set, 18 namespaces each, sparse-override invariants, and the `es-AR`/`es-ES` leaf pins all pass.
6. a11y: VoiceOver / TalkBack reads localized strings on `ReceiptRow`, `ItemDetail`, and `ChartLegendItem`.
7. Plurals: `daysRemaining = 1` and `daysRemaining = 5` render correctly per locale (`Queda 1 día` / `1 day left` / `Resta 1 dia` and `Quedan 5 días` / `5 days left` / `Restam 5 dias`); `0` uses `_other`.
8. Currency format: `formatCurrency(1234.56, 'USD')` = `US$ 1,234.56` regardless of UI locale (USD drives international grouping: `,` thousands + `.` decimals); `formatCurrency(1234.56, 'ARS')` = `$ 1.234,56` regardless of UI locale (ARS drives LATAM grouping: `.` thousands + `,` decimals); `formatCurrency(1234.56, 'BRL')` = `R$ 1.234,56` regardless of UI locale.
9. Boot: cold start in each locale shows localized labels on the first frame — no raw-key flash.
10. Out-of-scope guarantees: `Intl.*`, `i18next-icu`, `dayjs`, `date-fns`, `_zero` plural keys, and a first-run language picker SHALL NOT appear in the codebase after this change.
11. Currency catalog: the three full locales each ship all fourteen `currency.*` keys, `es-AR` / `es-ES` ship `{}` for that namespace, and the selector renders exactly the `currency-universality` supported set (no second hardcoded list).

> Gates 8 and 11: change `currency-universality` (archived 2026-10-03). Gate 8 was corrected to the shipped `$ 1.234,56`; gate 11 is new. No existing gate was renumbered.