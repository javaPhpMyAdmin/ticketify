# Delta for App i18n

## MODIFIED Requirements

### Requirement: Locale catalog and namespace structure

The system SHALL ship six locales — `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT` — declared in i18next as `supportedLngs`. `es-419` SHALL be the Spanish base and the runtime default active locale on first launch (with `override: 'auto'`), and the per-language `fallbackLng` map SHALL route `es-AR`/`es-ES` through `es-419` before `en` for any missing key and SHALL route `pt-PT` through `pt-BR` before `en` for any missing key (see `locale-catalog-hierarchy` REQ-3). Locale files SHALL live under `src/i18n/locales/{en,es-419,es-AR,es-ES,pt-BR,pt-PT}/` as nested JSON organized by namespace, **18** namespaces per locale: `common`, `tabs`, `settingsLanguage`, `auth`, `settings`, `tickets`, `receipts`, `household`, `analytics`, `errors`, `a11y`, `currency`, `date`, `pro`, `legal`, `onboarding`, `bootSplash`, and `categories`. Key naming SHALL be namespace-scoped and dotted (e.g. `tabs.home`, `errors.network`). Plural keys SHALL follow the i18next CLDR suffix convention (`key_one`, `key_other`); `_zero` SHALL NOT be used.

(Previously: The system shipped five locales (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`), the fallback map covered only Spanish regional routing, and locale files lived under the five-locale directory set.)

#### Scenario: Fresh install defaults to es-419

- GIVEN a fresh install with `override === 'auto'` on a device whose Spanish tag is `es-MX`
- WHEN the app boots
- THEN the active language is `es-419` (the Spanish base and runtime default)

#### Scenario: es-ES missing key falls back through es-419 before en

- GIVEN `i18n.init()` runs the per-language `fallbackLng` map and a key is missing in `es-ES`
- WHEN `t(key)` is called
- THEN i18next walks `es-419` before `en` and does not throw

#### Scenario: pt-PT missing key falls back through pt-BR before en

- GIVEN `i18n.init()` runs the per-language `fallbackLng` map and a key is missing in `pt-PT`
- WHEN `t(key)` is called
- THEN i18next walks `pt-BR` before `en` and does not throw

#### Scenario: Key resolves by namespace-scoped dotted name

- GIVEN a request for `t('tabs.home')`
- WHEN the call runs
- THEN i18next resolves to the value defined under `tabs.home` in the active locale file

#### Scenario: Six locale directories each contain the same 18 namespace files

- GIVEN the six locale directories `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`
- WHEN each is listed
- THEN it contains the same 18 namespace files

### Requirement: Device locale detection and fallback mapping

The system SHALL detect the device locale on first launch via `expo-localization.getLocales()[0].languageTag` (and its `regionCode` when present). The detector MUST map English tags `en-*` (any English tag) to `en`. For Spanish tags `es-*` it SHALL resolve region `AR` to `es-AR`, region `ES` to `es-ES`, and **every other Spanish tag** — `es-419`, any other Latin-American region, a bare `es`, or an unknown region — to the `es-419` base. For Portuguese tags `pt-*` it SHALL resolve region `PT` (including Apple underscore form `pt_PT`) to `pt-PT`, and **every other Portuguese tag** — a bare `pt`, `pt-BR`, `pt-AO`, or any other/unknown Portuguese region — to `pt-BR`. Any unsupported language tag — including but not limited to `fr-FR`, `de-DE`, `it-IT`, an empty string, or a missing locale array — SHALL fall back to `en`. The full mapping contract lives in `spanish-regional-detection`; the detector SHALL be a pure function exported from `src/i18n/detector.ts` and unit-testable independent of React.

(Previously: Every `pt-*` tag mapped to `pt-BR` with no Portuguese region resolution, and the detector supported five locales.)

#### Scenario: es-AR device resolves to es-AR

- GIVEN the device language tag is `es-AR`
- WHEN `detectLocale()` runs
- THEN it returns `'es-AR'`

#### Scenario: pt-PT device resolves to pt-PT

- GIVEN the device language tag is `pt-PT`
- WHEN `detectLocale()` runs
- THEN it returns `'pt-PT'`

#### Scenario: Apple underscore pt_PT resolves to pt-PT

- GIVEN the device language tag is `pt_PT` (or `languageTag` is `pt` with `regionCode` `PT`)
- WHEN `detectLocale()` runs
- THEN it returns `'pt-PT'`

#### Scenario: pt-BR device remains pt-BR

- GIVEN the device language tag is `pt-BR`
- WHEN `detectLocale()` runs
- THEN it returns `'pt-BR'`

#### Scenario: Bare pt resolves to pt-BR

- GIVEN the device language tag is `pt`
- WHEN `detectLocale()` runs
- THEN it returns `'pt-BR'`

#### Scenario: Non-PT Portuguese region resolves to pt-BR

- GIVEN the device language tag is `pt-AO` (or any other `pt-*` region that is not `PT`)
- WHEN `detectLocale()` runs
- THEN it returns `'pt-BR'`

#### Scenario: English tag resolves to en

- GIVEN the device language tag is `en-US` (or any `en-*`)
- WHEN `detectLocale()` runs
- THEN it returns `'en'`

#### Scenario: es-ES device resolves to es-ES

- GIVEN the device language tag is `es-ES`
- WHEN `detectLocale()` runs
- THEN it returns `'es-ES'`

#### Scenario: Other Spanish tags resolve to es-419 base

- GIVEN the device language tag is `es-MX` (or a bare `es`)
- WHEN `detectLocale()` runs
- THEN it returns `'es-419'` (the Spanish base)

#### Scenario: Unsupported tag falls back to en

- GIVEN the device language tag is `fr-FR` (or any non-supported tag)
- WHEN `detectLocale()` runs
- THEN it returns `'en'` (global fallback)

#### Scenario: Empty locale list falls back to en

- GIVEN `getLocales()` returns an empty array
- WHEN `detectLocale()` runs
- THEN it returns `'en'` (global fallback)

### Requirement: Manual override, persistence, and active language resolution

The system SHALL provide a Settings selector screen (`src/app/settings/language.tsx`, mirroring the shape of `src/app/settings/currency.tsx`) with exactly seven options in this fixed order: `Automático`, `English`, `Español (Latinoamérica)`, `Español (Argentina)`, `Español (España)`, `Português (Brasil)`, `Português (Portugal)`, sourced from `settingsLanguage` keys (`auto`, `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`). The selection SHALL persist in `expo-secure-store` under key `ticketify.locale.override` with value `'auto' | 'en' | 'es-419' | 'es-AR' | 'es-ES' | 'pt-BR' | 'pt-PT'`. The active language SHALL resolve as: the override value when it is a concrete locale; otherwise the detected locale from REQ-2. A stored value outside that union SHALL read back as "no override" (`null`) so the device locale wins. Selecting a new value SHALL call `i18next.changeLanguage()` synchronously and re-render SHALL propagate through `useTranslation` subscribers without an app restart.

(Previously: The selector exposed six options (no `pt-PT`), the persisted union excluded `pt-PT`, and the `settingsLanguage` catalog carried no `pt-PT` label key.)

#### Scenario: Auto resolves to device detection

- GIVEN the user has `ticketify.locale.override === 'auto'`
- WHEN the active language is resolved
- THEN it equals the device-locale detection result

#### Scenario: User selects Português (Portugal)

- GIVEN the user is in `pt-BR` (auto-detected) and picks `Português (Portugal)` in Settings
- WHEN selection is committed
- THEN `ticketify.locale.override === 'pt-PT'` is persisted and the active language becomes `pt-PT` live without app restart

#### Scenario: User selects Español (España)

- GIVEN the user picks `Español (España)`
- WHEN selection is committed
- THEN `ticketify.locale.override === 'es-ES'` is persisted and the active language becomes `es-ES` live

#### Scenario: User reverts to Automático

- GIVEN the user has a manual override and now picks `Automático`
- WHEN selection is committed
- THEN `ticketify.locale.override === 'auto'` is persisted and the active language reverts to the device locale

#### Scenario: pt-PT override persists across cold start

- GIVEN the user has `ticketify.locale.override === 'pt-PT'` and kills the app
- WHEN the app cold-starts
- THEN the active language is `pt-PT` (override persists across restarts)

#### Scenario: Tampered override value falls back to device locale

- GIVEN the stored override is a tampered value such as `'de-DE'`
- WHEN the store hydrates
- THEN it reads back as no override and the device locale wins (no raw keys)

### Requirement: Regional second-person register (voseo / vosotros / tuteo)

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

## ADDED Requirements

### Requirement: pt-PT language label exists in every shipped catalog

The `settingsLanguage` namespace SHALL include a `pt-PT` label key in every shipped locale catalog (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`) so the Settings > Language row renders a localized, non-raw label regardless of the active UI locale. The label value SHALL identify European Portuguese (Portugal) in the active locale's language (for example, "Português (Portugal)" in Portuguese/Spanish catalogs and "Portuguese (Portugal)" in English).

#### Scenario: pt-PT label renders in English UI

- GIVEN the active locale is `en`
- WHEN the language selector renders the `pt-PT` option
- THEN it shows the localized label for European Portuguese and not a raw key

#### Scenario: pt-PT label renders in pt-BR UI

- GIVEN the active locale is `pt-BR`
- WHEN the language selector renders the `pt-PT` option
- THEN it shows the localized label for European Portuguese (Portugal) and not a raw key

#### Scenario: pt-PT label renders in es-ES UI

- GIVEN the active locale is `es-ES`
- WHEN the language selector renders the `pt-PT` option
- THEN it shows the localized label for European Portuguese and not a raw key

### Requirement: Locale formatting reuses existing pt-PT Intl and region currency mapping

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
