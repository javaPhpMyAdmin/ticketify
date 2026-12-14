## 1. app-i18n (Modified)

### MODIFIED Requirement: Locale catalog and namespace structure (REQ-1)

The system SHALL ship **eight** locales — `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT` — declared as `supportedLngs`. `es-419` SHALL remain the Spanish base and the first-launch default. The per-language `fallbackLng` map SHALL route `es-AR`/`es-ES` through `es-419`, `pt-PT` through `pt-BR`, and `fr-FR`/`it-IT` directly through `en` before the global `en` default. Locale files SHALL live under `src/i18n/locales/{tag}/` with **18** namespaces each: `common`, `tabs`, `settingsLanguage`, `auth`, `settings`, `tickets`, `receipts`, `household`, `analytics`, `errors`, `a11y`, `currency`, `date`, `pro`, `legal`, `onboarding`, `bootSplash`, `categories`. Key naming stays namespace-scoped and dotted; plurals stay `_one`/`_other`.
(Previously: Six locales, no French/Italian directories, and the fallback map covered only Spanish and Portuguese regional routing.)

#### Scenario: Eight locale directories exist

- GIVEN the repository at rest
- WHEN `src/i18n/locales/` is listed
- THEN it contains exactly `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`

#### Scenario: Fresh install still defaults to es-419

- GIVEN a fresh install with `override === 'auto'` on an `es-MX` device
- WHEN the app boots
- THEN the active language is `es-419`

#### Scenario: fr-FR falls back through en only

- GIVEN the active locale is `fr-FR` and a key is missing
- WHEN `t(key)` is called
- THEN i18next walks `en` and does not throw

#### Scenario: it-IT falls back through en only

- GIVEN the active locale is `it-IT` and a key is missing
- WHEN `t(key)` is called
- THEN i18next walks `en` and does not throw

#### Scenario: Each locale ships the same 18 namespaces

- GIVEN each of the eight locale directories
- WHEN it is listed
- THEN it contains the same 18 namespace files

### MODIFIED Requirement: Device locale detection and fallback mapping (REQ-2)

The pure detector `detectLocale(languageTag, regionCode?)` SHALL return one of the eight supported locales. English `en-*` → `en`; Spanish `es-AR` → `es-AR`, `es-ES` → `es-ES`, every other `es-*` → `es-419`; Portuguese region `PT` → `pt-PT`, every other `pt-*` → `pt-BR`. **Any `fr-*` tag SHALL resolve to `fr-FR`** and **any `it-*` tag SHALL resolve to `it-IT`**, regardless of region (`fr-CA`, `fr-BE`, `it-CH` all collapse to the single shipped variant). Any other language, an empty tag, or a missing locale array SHALL fall back to `en`.
(Previously: `fr-FR`, `it-IT`, and all `fr-*`/`it-*` tags fell back to `en`.)

#### Scenario: fr-FR resolves to fr-FR

- GIVEN `languageTag = 'fr-FR'`
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'`

#### Scenario: Any French region resolves to fr-FR

- GIVEN `languageTag = 'fr-CA'` (or `fr-BE`, `fr_CH`, bare `fr`)
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'`

#### Scenario: it-IT resolves to it-IT

- GIVEN `languageTag = 'it-IT'`
- WHEN `detectLocale` runs
- THEN it returns `'it-IT'`

#### Scenario: Any Italian region resolves to it-IT

- GIVEN `languageTag = 'it-CH'` (or bare `it`)
- WHEN `detectLocale` runs
- THEN it returns `'it-IT'`

#### Scenario: Existing mappings are unchanged

- GIVEN `es-AR`, `es-ES`, `es-MX`, `pt-PT`, `pt-BR`, `pt-AO`, `en-US`, bare `es`, or bare `pt`
- WHEN `detectLocale` runs
- THEN the result matches the pre-change mapping

#### Scenario: Unsupported tag falls back to en

- GIVEN `languageTag = 'de-DE'` (or `ja-JP`, empty, or undefined)
- WHEN `detectLocale` runs
- THEN it returns `'en'`

### MODIFIED Requirement: Manual override, persistence, and active language resolution (REQ-3)

The Settings language selector SHALL expose **nine** options in fixed order: `auto`, `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, sourced from `settingsLanguage` keys of the same names. The override SHALL persist in `expo-secure-store` under `ticketify.locale.override` with value `'auto' |` the eight locale tags. A stored value outside that union SHALL read back as no override. Selecting a value SHALL call `i18next.changeLanguage()` and re-render live without restart. The `LocaleOverride` union and the secure-store allow-list SHALL each contain exactly those nine values.
(Previously: Seven options and a seven-value union with no French/Italian.)

#### Scenario: User selects French (France)

- GIVEN the user is in `en` and picks `Français (France)`
- WHEN selection commits
- THEN `ticketify.locale.override === 'fr-FR'` persists and the UI switches to `fr-FR` live

#### Scenario: User selects Italian (Italy)

- GIVEN the user picks `Italiano (Italia)`
- WHEN selection commits
- THEN `ticketify.locale.override === 'it-IT'` persists and the UI switches to `it-IT` live

#### Scenario: fr-FR override survives cold start

- GIVEN `ticketify.locale.override === 'fr-FR'` and the app is killed
- WHEN the app cold-starts
- THEN the active language is `fr-FR`

#### Scenario: Tampered override falls back to device locale

- GIVEN the stored override is `'de-DE'` (outside the union)
- WHEN the store hydrates
- THEN it reads as no override and the device locale wins

#### Scenario: Automático still resolves to detection

- GIVEN `override === 'auto'`
- WHEN the active language resolves
- THEN it equals `detectLocale` output

### ADDED Requirement: fr-FR / it-IT language labels in every shipped catalog

The `settingsLanguage` namespace SHALL carry `fr-FR` and `it-IT` label keys. Each **full locale** (`en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`) and each catalog that physically ships a complete `settingsLanguage` (`es-ES`, `pt-PT`) SHALL carry the labels; `es-AR` MAY stay `{}` and resolve them through `es-419`. Every one of the eight active locales SHALL resolve both labels to a non-empty, non-raw, localized string.

#### Scenario: Labels present in full catalogs

- GIVEN `en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT` `settingsLanguage`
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

### ADDED Requirement: French / Italian register and EUR currency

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

---
