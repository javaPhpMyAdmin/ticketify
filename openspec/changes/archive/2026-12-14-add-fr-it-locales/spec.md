# Delta Spec: Add French (fr-FR) and Italian (it-IT) Locales

Ship `fr-FR` and `it-IT` as **full** locales (UI, formatting, legal). Any `fr-*` device tag resolves to `fr-FR`; any `it-*` tag resolves to `it-IT`; unsupported tags keep falling back to `en`. No `fr-CA` / `it-CH` variants. This delta modifies five capabilities and touches no code; counts below are the acceptance pins.

## Counts at a glance

| Artifact | Before | After |
|----------|--------|-------|
| Full locales at 18 namespaces | 3 (`en`, `es-419`, `pt-BR`) | 5 (+ `fr-FR`, `it-IT`) |
| Leaves per full locale | 972 | 974 |
| `es-ES` total leaves / `settingsLanguage` | 127 / 8 | 129 / 10 |
| `es-AR` total leaves / `settingsLanguage` | 75 / 0 | 75 / 0 (inherits) |
| `pt-PT` `settingsLanguage` | 1 | 3 |
| Legal leaves per locale | 73 | 73 (fr/it new full decks) |
| Hosted legal mirrors (`docs/legal`) | 10 | 14 (+4 fr/it) |
| `SupportedLocale` union / picker rows | 6 / 7 | 8 / 9 |
| Legal URLs map entries | 12 | 16 (8 locales × 2 docs) |

---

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

## 2. locale-catalog-hierarchy (Modified)

### MODIFIED Requirement: Eight-locale catalog with `es-419` as the Spanish root (REQ-1)

The system SHALL ship exactly eight locales. `en`, `es-419`, `pt-BR`, `fr-FR`, and `it-IT` SHALL each be **full, self-contained** catalogs. `es-AR` and `es-ES` SHALL stay sparse overrides of `es-419`; `pt-PT` SHALL stay a sparse override of `pt-BR` (with a complete `legal`). `fr-FR` and `it-IT` SHALL NOT be modeled as overrides of any base and SHALL introduce no key absent from the full-catalog key set. `SUPPORTED_LOCALE_TAGS` SHALL equal `['en','es-419','es-AR','es-ES','pt-BR','pt-PT','fr-FR','it-IT']`.
(Previously: Six locales; `en`, `es-419`, and `pt-BR` were the only full catalogs.)

#### Scenario: Repository ships eight locale directories

- GIVEN `src/i18n/locales/`
- WHEN listed
- THEN it contains exactly the eight supported tags

#### Scenario: fr-FR and it-IT are self-contained

- GIVEN `fr-FR` or `it-IT`
- WHEN its key set is compared to `en`
- THEN it is a complete catalog with the same key set, not a sparse diff

#### Scenario: Regional overrides add no invented keys

- GIVEN any key in `es-AR`, `es-ES`, or `pt-PT`
- WHEN the base is inspected
- THEN the key exists in the corresponding base

### MODIFIED Requirement: Per-locale fallback chains (REQ-3)

The `fallbackLng` map and `FALLBACK_CHAIN` SHALL be exactly: `en → ['en']`, `es-419 → ['en']`, `es-AR → ['es-419','en']`, `es-ES → ['es-419','en']`, `pt-BR → ['en']`, `pt-PT → ['pt-BR','en']`, `fr-FR → ['en']`, `it-IT → ['en']`. The detector and `initI18n` maps SHALL be deeply equal.
(Previously: Six entries; no French/Italian.)

#### Scenario: fr-FR falls back to en

- GIVEN a leaf missing in `fr-FR` but present in `en`
- WHEN `t(key)` runs in `fr-FR`
- THEN it returns the `en` value

#### Scenario: it-IT falls back to en

- GIVEN a leaf missing in `it-IT` but present in `en`
- WHEN `t(key)` runs in `it-IT`
- THEN it returns the `en` value

#### Scenario: Existing chains are unchanged

- GIVEN `es-ES`, `es-AR`, or `pt-PT`
- WHEN a missing leaf resolves
- THEN it walks the same base-before-`en` chain as before

#### Scenario: Detector and initI18n maps are identical

- GIVEN `FALLBACK_CHAIN`
- WHEN compared to `initI18n`'s map
- THEN the objects are deeply equal

### MODIFIED Requirement: Namespace set is uniform across locales (REQ-5)

All eight locales SHALL ship the same 18 namespaces. A namespace added to one locale SHALL be added to all eight (empty `{}` where a sparse override does not diverge, except `pt-PT/legal.json`, which stays complete). The parity harness SHALL pin the namespace count.

#### Scenario: Each locale ships 18 namespace files

- GIVEN each of the eight locale directories
- WHEN listed
- THEN each contains exactly 18 `.json` files

#### Scenario: Registered namespaces match disk files

- GIVEN `config.ts` namespace registration
- WHEN compared to on-disk filenames
- THEN all eight locales match

### ADDED Requirement: Full-catalog completeness pins 974 leaves

Each full locale (`en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`) SHALL ship exactly **974** leaves and the **same key set**. The two added leaves per full catalog are the `fr-FR` and `it-IT` `settingsLanguage` labels; no pre-existing leaf value may change.

#### Scenario: Full locales pin 974 leaves

- GIVEN the five full locales
- WHEN leaves are counted
- THEN each has exactly 974

#### Scenario: Five full locales share one key set

- GIVEN `en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`
- WHEN their keys are compared
- THEN the sets are identical

#### Scenario: Only the two labels were added

- GIVEN the pre-change full catalog and the post-change full catalog
- WHEN diffed
- THEN only `settingsLanguage.fr-FR` and `settingsLanguage.it-IT` are new

---

## 3. spanish-regional-detection (Modified)

### MODIFIED Requirement: Detect one of eight supported locales from a device tag (REQ-1)

`detectLocale(languageTag, regionCode?)` SHALL return exactly one of `'en' | 'es-419' | 'es-AR' | 'es-ES' | 'pt-BR' | 'pt-PT' | 'fr-FR' | 'it-IT'`. It SHALL stay pure, exported from `src/i18n/detector.ts`, free of `Intl.*`, and unit-testable without React.
(Previously: Returned one of six locales and did not recognize French or Italian.)

#### Scenario: fr-FR tag resolves to fr-FR

- GIVEN `languageTag = 'fr-FR'`
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'`

#### Scenario: it-IT tag resolves to it-IT

- GIVEN `languageTag = 'it-IT'`
- WHEN `detectLocale` runs
- THEN it returns `'it-IT'`

#### Scenario: Existing tags keep their mapping

- GIVEN `pt-BR`, `pt-PT`, `en-US`, `es-419`, `es-AR`, or `es-ES`
- WHEN `detectLocale` runs
- THEN each returns its existing locale

### ADDED Requirement: French and Italian resolve at language level, not region level

The detector SHALL route **any** `fr-*` tag to `fr-FR` and **any** `it-*` tag to `it-IT`. Region variants SHALL NOT produce separate locales; `fr-CA`, `fr-BE`, `fr-CH`, `it-CH`, and bare `fr`/`it` all collapse to the single shipped variant. The detector MUST NOT route a French or Italian tag to `en`.

#### Scenario: fr-CA collapses to fr-FR

- GIVEN `languageTag = 'fr-CA'`
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'` (no `fr-CA` locale)

#### Scenario: it-CH collapses to it-IT

- GIVEN `languageTag = 'it-CH'`
- WHEN `detectLocale` runs
- THEN it returns `'it-IT'` (no `it-CH` locale)

#### Scenario: Explicit French regionCode is region-agnostic

- GIVEN `languageTag = 'fr'` and `regionCode = 'CA'`
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'`

### MODIFIED Requirement: Unknown and empty tags fall back to English (REQ-5)

A missing tag, empty string, tag with no language segment, or any unsupported language SHALL resolve to `en`. French and Italian are now supported and SHALL NOT be used as fallback examples.

#### Scenario: Unsupported de-DE falls back to en

- GIVEN `languageTag = 'de-DE'`
- WHEN `detectLocale` runs
- THEN it returns `'en'`

#### Scenario: Empty and undefined fall back to en

- GIVEN `languageTag = ''` or `undefined`
- WHEN `detectLocale` runs
- THEN it returns `'en'`

#### Scenario: No-language tag falls back to en

- GIVEN `languageTag = '-x-private'`
- WHEN `detectLocale` runs
- THEN it returns `'en'`

---

## 4. legal-content (Modified)

### MODIFIED Requirement: Localized Content Parity

The `legal` namespace SHALL define `privacy` and `terms` in all eight catalogs: `es-419` source of truth; `en`, `pt-BR`, `fr-FR`, `it-IT` full localizations; `es-AR`/`es-ES` sparse regional overrides; `pt-PT` a complete European-Portuguese deck. `fr-FR` and `it-IT` SHALL each ship **73** legal leaves and SHALL NOT introduce a leaf absent from the full-catalog legal key set. Every leaf SHALL be non-empty.
(Previously: Five catalogs; French and Italian legal did not exist.)

#### Scenario: Parity holds across eight catalogs

- GIVEN the eight legal catalogs
- WHEN the harness compares key sets
- THEN every full catalog carries the same 73 leaves and every value is non-empty

#### Scenario: fr-FR and it-IT legal are complete

- GIVEN `fr-FR/legal.json` and `it-IT/legal.json`
- WHEN counted
- THEN each has exactly 73 leaves matching the full-catalog legal tree

#### Scenario: Divergence is reported by locale and key

- GIVEN a catalog missing a legal leaf or holding an empty value
- WHEN parity runs
- THEN it fails naming the locale and key

### ADDED Requirement: France and Italy jurisdiction decks with a draft gate

The `fr-FR` legal deck SHALL carry France jurisdiction markers (RGPD framing and CNIL/Commission Nationale de l'Informatique et des Libertés reference) and the `it-IT` deck SHALL carry Italy jurisdiction markers (Garante per la protezione dei dati personali). Both decks SHALL be produced as an AI draft, pass native-speaker QA, and remain marked **draft** until a human legal review signs off. Release verification MUST be blocked while either deck still carries its draft notice; human sign-off SHALL clear the notice.

#### Scenario: France deck carries RGPD/CNIL markers

- GIVEN `fr-FR/legal.json`
- WHEN the privacy/terms bodies are read
- THEN they reference RGPD and CNIL in the French jurisdiction context

#### Scenario: Italy deck carries Garante markers

- GIVEN `it-IT/legal.json`
- WHEN the privacy/terms bodies are read
- THEN they reference the Garante per la protezione dei dati personali

#### Scenario: Draft gate blocks release

- GIVEN `fr-FR` or `it-IT` legal still carries `draftNotice`
- WHEN release verification runs
- THEN the release is blocked

#### Scenario: Human review clears the gate

- GIVEN human legal review has approved both decks
- WHEN `draftNotice` is removed and the harness re-runs
- THEN the draft gate passes

### MODIFIED Requirement: Hosted Markdown Mirror

The legal text SHALL be mirrored under `docs/legal/{locale}/{privacy,terms}.md` for the seven locales with hosted documents: `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `fr-FR`, `it-IT`. The harness SHALL assert **14** non-empty mirror files. The generator SHALL emit each locale from its RESOLVED catalog. `pt-PT` intentionally has no hosted mirror (recorded; it resolves to the `en` URL in `legal-links`). `fr-FR` and `it-IT` SHALL each ship their own two mirrors.
(Previously: Ten mirrors across five locales; French and Italian mirrors did not exist.)

#### Scenario: Fourteen mirrors exist and are non-empty

- GIVEN mirror generation ran
- WHEN `docs/legal/` is listed
- THEN 14 `{locale}/{doc}.md` files exist across the seven hosted locales and are non-empty

#### Scenario: fr-FR and it-IT mirrors are present

- GIVEN `docs/legal/fr-FR/{privacy,terms}.md` and `docs/legal/it-IT/{privacy,terms}.md`
- WHEN read
- THEN all four exist and match the resolved catalogs

#### Scenario: Sparse overrides are resolved, not raw

- GIVEN `es-AR`/`es-ES` sparse legal
- WHEN their mirrors are generated
- THEN the documents are complete via the base chain

---

## 5. legal-links (Modified)

### MODIFIED Requirement: Locale-aware legal URL map (REQ-2)

The URL map SHALL have exactly two documents (`privacy`, `terms`), each mapping all eight `SupportedLocale` values to one `https:` URL. `fr-FR` and `it-IT` SHALL point to their own hosted Pages paths. `pt-PT` SHALL continue to point at the `en` URL (no `pt-PT` mirror). The resolver SHALL fall back to the `en` URL for any missing or unsupported locale.

#### Scenario: fr-FR resolves its own URL

- GIVEN active locale `fr-FR`
- WHEN `legalUrlFor('privacy', 'fr-FR')` runs
- THEN it returns `.../legal/fr-FR/privacy/`

#### Scenario: it-IT resolves its own URL

- GIVEN active locale `it-IT`
- WHEN `legalUrlFor('terms', 'it-IT')` runs
- THEN it returns `.../legal/it-IT/terms/`

#### Scenario: pt-PT resolves the en URL

- GIVEN active locale `pt-PT`
- WHEN `legalUrlFor('terms', 'pt-PT')` runs
- THEN it returns the `en` terms URL (no `pt-PT` mirror)

#### Scenario: Unsupported locale falls back to en

- GIVEN a locale outside the supported set or no locale
- WHEN `legalUrlFor('privacy', locale)` runs
- THEN it returns the `en` privacy URL

### MODIFIED Requirement: Real hosted URLs and release gate (REQ-7)

Every entry in the URL map SHALL use the `https://javaPhpMyAdmin.github.io/ticketify/legal/.../` domain. The map SHALL contain 16 entries (eight locales × two documents); `fr-FR`/`it-IT` point at their own paths and `pt-PT` points at `en`. The harness SHALL fail the suite on any `example.com` value or wrong domain.

#### Scenario: All entries use the Pages domain

- GIVEN the legal-links harness runs
- WHEN it asserts the URL map
- THEN all 16 values use the Pages domain

#### Scenario: Release blocks on a placeholder

- GIVEN a placeholder or stale domain value remains
- WHEN release verification runs
- THEN the harness fails and release cannot proceed

---

## 6. Test pins and non-regression

### ADDED Requirement: Harness pins and frozen existing values

The test suite SHALL pin: full-locale completeness at **974** for `en`/`es-419`/`pt-BR`/`fr-FR`/`it-IT`; `es-ES` total **129** with `settingsLanguage` **10**; `es-AR` stays **75** with `settingsLanguage` `{}`; `pt-PT` `settingsLanguage` **3** and `legal` **73**; detector `fr-*`→`fr-FR`/`it-*`→`it-IT`; `FALLBACK_LNG` with `fr-FR`/`it-IT` → `['en']`; `i18n-chain` `LOCALES` including `fr-FR`/`it-IT`; **14** legal mirrors; and the URL map at 16 entries. The **46** `es-ES` divergent-leaf SHA-256 pins SHALL remain byte-identical; no existing locale leaf value SHALL change.

#### Scenario: es-ES pins are frozen

- GIVEN the 46 `PENINSULAR_LEAF_VALUE_SHA256` entries
- WHEN the parity harness runs after this change
- THEN every hash matches and `es-ES` has exactly 129 leaves

#### Scenario: es-AR inherited labels stay sparse

- GIVEN `es-AR/settingsLanguage.json`
- WHEN read
- THEN it is `{}` and the two new labels resolve via `es-419`

#### Scenario: pt-PT stays sparse with complete legal

- GIVEN `pt-PT`
- WHEN the parity harness runs
- THEN non-legal namespaces stay orphan-free subsets of `pt-BR`, `legal` has 73 leaves, and `settingsLanguage` has 3

#### Scenario: Harnesses include the new locales

- GIVEN `test-i18n-detector`, `test-i18n-init`, `test-i18n-catalog-parity`, `test-legal-content`, `test-legal-links`, and `i18n-chain`
- WHEN the suite runs
- THEN each includes `fr-FR` and `it-IT` and passes

---

## Acceptance Gates

1. `pnpm test` passes with `fr-FR`/`it-IT` included in detector, init, catalog-parity, legal-content, legal-links, and `i18n-chain`; `pnpm typecheck` passes.
2. Detector: `fr-FR`→`fr-FR`, `fr-CA`→`fr-FR`, `it-IT`→`it-IT`, `it-CH`→`it-IT`, `de-DE`→`en`; all pre-existing mappings unchanged.
3. Full locales `en`/`es-419`/`pt-BR`/`fr-FR`/`it-IT` each ship 18 namespaces and 974 leaves with one shared key set.
4. `es-ES` total 129 and `settingsLanguage` 10; the 46 SHA-256 pins are unchanged; `es-AR` stays 75 / `{}`; `pt-PT` `settingsLanguage` 3 and `legal` 73.
5. Picker shows nine rows in fixed order; selecting `fr-FR` or `it-IT` persists and updates live; cold start restores the override; a tampered value falls back to the device locale.
6. Both labels render non-raw in all eight active locales.
7. `fr-FR` and `it-IT` legal are 73-leaf full decks with the correct jurisdiction markers and a draft notice; release is blocked until human legal review clears it.
8. 14 hosted mirrors exist and are non-empty; `pt-PT` has no mirror and resolves to the `en` URL.
9. Currency: `FR`/`BE`/`LU`/`IT` resolve to `EUR` via the existing map; no formatter output changes for existing locales.
