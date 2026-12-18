# Delta for App i18n

## MODIFIED Requirements

### Requirement: Locale catalog and namespace structure (REQ-1)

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

### Requirement: Device locale detection and fallback mapping (REQ-2)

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

### Requirement: Manual override, persistence, and active language resolution (REQ-3)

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

## ADDED Requirements

### Requirement: de-DE language label in every shipped catalog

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

### Requirement: German formal register and DACH currency behavior

`de-DE` copy SHALL use the formal `Sie` register consistently across UI and legal copy; informal `du`/`ihr` SHALL NOT be used. Currency formatting SHALL remain region-driven with no format-logic changes: device regions `DE` and `AT` SHALL continue to resolve to `EUR`, and `CH` and `LI` SHALL continue to resolve to `CHF`, through the existing region/currency mapping.

#### Scenario: German copy uses Sie

- GIVEN a `de-DE` household, onboarding, or auth string
- WHEN rendered
- THEN it uses `Sie`/`Ihr`/`Ihnen` forms, not `du`/`dein`

#### Scenario: DACH regions keep existing currency defaults

- GIVEN device regions `DE`, `AT`, `CH`, and `LI`
- WHEN the default currency is derived
- THEN `DE` and `AT` resolve to `EUR`, and `CH` and `LI` resolve to `CHF` with no formatter changes

### Requirement: Long German strings do not regress review-title layout

Long German compounds in tight layouts SHALL be smoke-tested, especially the review-title and other constrained headers. Verification SHALL account for the fact that PR #237 was open (head `51b1e4a`) and its fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification); the change MUST NOT regress the pending review-title behavior delivered by PR #237 and MUST avoid pre-existing copy changes. No review-title UI code was changed by this change.

#### Scenario: Review title remains stable under German copy

- GIVEN the review screen rendered in `de-DE` on a constrained width
- WHEN the German review title is displayed
- THEN it does not overlap or clip in a way that regresses the pending PR #237 review-title fix (head `51b1e4a`), which was not present in the de-DE baselines

#### Scenario: Verification accounts for branch baseline

- GIVEN PR #237 was open (head `51b1e4a`) and its fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification)
- WHEN verification runs
- THEN the report records that PR #237 was open and not present in the baseline, treats the visual German long-string/review-title smoke as an unexecuted release/sign-off gate, and compares layout-risk against the pending PR #237 fix without asserting a layout pass

### Requirement: Rollback restores pre-de-DE behavior

Rollback SHALL be performed by reverting the stacked PR set for this change. Because the locale override is client-only and there is no migration, a rollback SHALL return `de-*` and bare `de` device resolution to `en` and SHALL remove `de-DE` from supported locale selection.

#### Scenario: Revert restores English fallback for German devices

- GIVEN the stacked PR set for `add-de-de-locale` is reverted
- WHEN a device reports `de-DE` or bare `de`
- THEN `detectLocale` resolves to `en` and `de-DE` is no longer a selectable/persistable supported locale
