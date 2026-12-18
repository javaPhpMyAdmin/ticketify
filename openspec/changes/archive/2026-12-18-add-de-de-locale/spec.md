# Delta Spec: Add German (de-DE) Locale

Ship `de-DE` as a **full** locale (UI, formatting, legal) with a formal `Sie` register. Any `de-*` device tag and bare `de` resolve to `de-DE`; unsupported tags keep falling back to `en`. No `de-AT` / `de-CH` variants. This delta modifies five capabilities. Counts below are acceptance pins.

## Counts at a glance

| Artifact | Before | After |
|----------|--------|-------|
| Supported locales | 8 (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`) | 9 (+ `de-DE`) |
| Full locales at 18 namespaces | 5 (`en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`) | 6 (+ `de-DE`) |
| Full-locale parity count (expanded-flatten) | non-draft full `en/es-419/pt-BR = 974`; draft full `fr-FR/it-IT = 976` | non-draft full `en/es-419/pt-BR = 975`; draft full `fr-FR/it-IT = 977`; new draft full `de-DE = 977` (only new leaf in existing catalogs is `settingsLanguage.de-DE`; `es-AR` stays `{}` and inherits) |
| Sparse locale parity (expanded-flatten) | `pt-PT = 359`, `es-AR = 75`, `es-ES = 129` | `pt-PT = 360`, `es-ES = 130`, `es-AR = 75` (`es-AR` `settingsLanguage` remains `{}`) |
| `es-AR` `settingsLanguage` | `{}` | `{}` (inherits `de-DE` label) |
| Hosted legal mirrors (`docs/legal`) | 14 | 16 (+2 de-DE) |
| `SupportedLocale` union / picker rows | 8 / 9 | 9 / 10 |
| Legal URLs map entries | 16 | 18 (9 locales x 2 docs) |

## 1. app-i18n (Modified)

### MODIFIED Requirement: Locale catalog and namespace structure (REQ-1)

The system SHALL ship **nine** locales — `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, `de-DE` — declared as `supportedLngs`. `es-419` SHALL remain the Spanish base and the first-launch default. The per-language `fallbackLng` map SHALL route `es-AR`/`es-ES` through `es-419`, `pt-PT` through `pt-BR`, and `fr-FR`/`it-IT`/`de-DE` directly through `en` before the global `en` default. Locale files SHALL live under `src/i18n/locales/{tag}/` with **18** namespaces each. Key naming stays namespace-scoped and dotted; plurals stay `_one`/`_other`.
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

### MODIFIED Requirement: Device locale detection and fallback mapping (REQ-2)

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

### MODIFIED Requirement: Manual override, persistence, and active language resolution (REQ-3)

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

### ADDED Requirement: de-DE language label in every shipped catalog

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

### ADDED Requirement: German formal register and DACH currency behavior

`de-DE` copy SHALL use the formal `Sie` register consistently across UI and legal copy; informal `du`/`ihr` SHALL NOT be used. Currency formatting SHALL remain region-driven with no format-logic changes: device regions `DE` and `AT` SHALL continue to resolve to `EUR`, and `CH` and `LI` SHALL continue to resolve to `CHF`, through the existing region/currency mapping.

#### Scenario: German copy uses Sie
- GIVEN a `de-DE` household, onboarding, or auth string
- WHEN rendered
- THEN it uses `Sie`/`Ihr`/`Ihnen` forms, not `du`/`dein`

#### Scenario: DACH regions keep existing currency defaults
- GIVEN device regions `DE`, `AT`, `CH`, and `LI`
- WHEN the default currency is derived
- THEN `DE` and `AT` resolve to `EUR`, and `CH` and `LI` resolve to `CHF` with no formatter changes

### ADDED Requirement: Long German strings do not regress review-title layout

Long German compounds in tight layouts SHALL be smoke-tested, especially the review-title and other constrained headers. Verification SHALL account for the fact that PR #237 was open (head `51b1e4a`) and its fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification); the change MUST NOT regress the pending review-title behavior delivered by PR #237 and MUST avoid pre-existing copy changes. No review-title UI code was changed by this change.

#### Scenario: Review title remains stable under German copy
- GIVEN the review screen rendered in `de-DE` on a constrained width
- WHEN the German review title is displayed
- THEN it does not overlap or clip in a way that regresses the pending PR #237 review-title fix (head `51b1e4a`), which was not present in the de-DE baselines

#### Scenario: Verification accounts for branch baseline
- GIVEN PR #237 was open (head `51b1e4a`) and its fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification)
- WHEN verification runs
- THEN the report records that PR #237 was open and not present in the baseline, treats the visual German long-string/review-title smoke as an unexecuted release/sign-off gate, and compares layout-risk against the pending PR #237 fix without asserting a layout pass

### ADDED Requirement: Rollback restores pre-de-DE behavior

Rollback SHALL be performed by reverting the stacked PR set for this change. Because the locale override is client-only and there is no migration, a rollback SHALL return `de-*` and bare `de` device resolution to `en` and SHALL remove `de-DE` from supported locale selection.

#### Scenario: Revert restores English fallback for German devices
- GIVEN the stacked PR set for `add-de-de-locale` is reverted
- WHEN a device reports `de-DE` or bare `de`
- THEN `detectLocale` resolves to `en` and `de-DE` is no longer a selectable/persistable supported locale

## 2. locale-catalog-hierarchy (Modified)

### MODIFIED Requirement: Eight-locale catalog with `es-419` as the Spanish root (REQ-1)

The system SHALL ship exactly nine locales. `en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, and `de-DE` SHALL each be full, self-contained catalogs. `es-AR` and `es-ES` SHALL stay sparse overrides of `es-419`; `pt-PT` SHALL stay a sparse override of `pt-BR` (with a complete `legal`). `fr-FR`, `it-IT`, and `de-DE` SHALL NOT be modeled as overrides of any base and SHALL introduce no key absent from the full-catalog key set. `SUPPORTED_LOCALE_TAGS` SHALL equal `['en','es-419','es-AR','es-ES','pt-BR','pt-PT','fr-FR','it-IT','de-DE']`.
(Previously: Eight locales; `en`, `es-419`, `pt-BR`, `fr-FR`, and `it-IT` were the only full catalogs.)

#### Scenario: Repository ships nine locale directories
- GIVEN `src/i18n/locales/`
- WHEN listed
- THEN it contains exactly the nine supported tags including `de-DE`

#### Scenario: de-DE is self-contained
- GIVEN `de-DE`
- WHEN its key set is compared to `en`
- THEN it is a complete catalog with the same key set, not a sparse diff

#### Scenario: Regional overrides add no invented keys
- GIVEN any key in `es-AR`, `es-ES`, or `pt-PT`
- WHEN the base is inspected
- THEN the key exists in the corresponding base

### MODIFIED Requirement: Per-locale fallback chains (REQ-3)

The `fallbackLng` map and `FALLBACK_CHAIN` SHALL be exactly: `en → ['en']`, `es-419 → ['en']`, `es-AR → ['es-419','en']`, `es-ES → ['es-419','en']`, `pt-BR → ['en']`, `pt-PT → ['pt-BR','en']`, `fr-FR → ['en']`, `it-IT → ['en']`, `de-DE → ['en']`. The detector and `initI18n` maps SHALL be deeply equal.
(Previously: Eight entries; no German.)

#### Scenario: de-DE falls back to en
- GIVEN a leaf missing in `de-DE` but present in `en`
- WHEN `t(key)` runs in `de-DE`
- THEN it returns the `en` value

#### Scenario: Existing chains are unchanged
- GIVEN `es-ES`, `es-AR`, `pt-PT`, `fr-FR`, or `it-IT`
- WHEN a missing leaf resolves
- THEN it walks the same chain as before

#### Scenario: Detector and initI18n maps are identical
- GIVEN `FALLBACK_CHAIN`
- WHEN compared to `initI18n`'s map
- THEN the objects are deeply equal

### MODIFIED Requirement: Namespace set is uniform across locales (REQ-5)

All nine locales SHALL ship the same 18 namespaces. A namespace added to one locale SHALL be added to all nine (empty `{}` where a sparse override does not diverge, except `pt-PT/legal.json`, which stays complete). The parity harness SHALL pin the namespace count.

#### Scenario: Each locale ships 18 namespace files
- GIVEN each of the nine locale directories
- WHEN listed
- THEN each contains exactly 18 `.json` files

#### Scenario: Registered namespaces match disk files
- GIVEN `config.ts` namespace registration
- WHEN compared to on-disk filenames
- THEN all nine locales match

### MODIFIED Requirement: Full-catalog completeness pins post-change expanded-flatten totals (REQ-8)

Each full locale (`en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE`) SHALL ship the **same key set**. The only new leaf added to existing catalogs is `settingsLanguage.de-DE` for every catalog that physically owns `settingsLanguage`; `es-AR` SHALL remain `{}` and inherit the label through `es-419`. No pre-existing leaf value and no SHA pin SHALL change.

#### Scenario: Full locales share one key set
- GIVEN `en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE`
- WHEN their keys are compared
- THEN the sets are identical

#### Scenario: Only the de-DE label leaf was added to existing catalogs
- GIVEN the pre-change full catalog and the post-change full catalog
- WHEN diffed
- THEN only `settingsLanguage.de-DE` is new and no pre-existing leaf value and no SHA pin changed

#### Scenario: Parity count pins use expanded-flatten counting
- GIVEN the authoritative expanded-flatten parity count in `scripts/test-i18n-catalog-parity.mjs` (arrays/objects expanded, not array-as-one)
- WHEN parity is measured
- THEN non-draft full locales are `975` (`en`, `es-419`, `pt-BR`)
- AND draft full locales are `977` (`fr-FR`, `it-IT`)
- AND new `de-DE` is a full locale with a draft legal deck, so its expected total is `977`
- AND sparse locales are `pt-PT = 360`, `es-ES = 130`, `es-AR = 75` (`es-AR` stays `{}` and inherits the label)

### ADDED Requirement: Sparse override and existing-locale edit guard for de-DE rollout

`es-AR` SHALL remain a sparse override and its `settingsLanguage.json` SHALL remain `{}`. `es-ES` and `pt-PT` SHALL carry the new `de-DE` label in their shipped `settingsLanguage` files. No pre-existing locale leaf value and no SHA pin SHALL be changed; the only permitted edit to existing locale files is adding the `de-DE` `settingsLanguage` label key.

#### Scenario: es-AR settingsLanguage stays empty
- GIVEN `es-AR/settingsLanguage.json`
- WHEN read
- THEN it is `{}` and resolves `de-DE` through `es-419`

#### Scenario: pt-PT and es-ES carry the de-DE label
- GIVEN `pt-PT/settingsLanguage.json` and `es-ES/settingsLanguage.json`
- WHEN read
- THEN each contains a `de-DE` label key

#### Scenario: Existing-locale edits are label-only
- GIVEN existing locale catalogs excluding `de-DE/`
- WHEN the post-change files are compared to pre-change files
- THEN the only changed leaf is `settingsLanguage.de-DE` where that locale physically owns the key

## 3. spanish-regional-detection (Modified)

### MODIFIED Requirement: Detect one of nine supported locales from a device tag (REQ-1)

`detectLocale(languageTag, regionCode?)` SHALL return exactly one of `'en' | 'es-419' | 'es-AR' | 'es-ES' | 'pt-BR' | 'pt-PT' | 'fr-FR' | 'it-IT' | 'de-DE'`. It SHALL stay pure, exported from `src/i18n/detector.ts`, free of `Intl.*`, and unit-testable without React.
(Previously: Returned one of eight locales and did not recognize German.)

#### Scenario: de-DE tag resolves to de-DE
- GIVEN `languageTag = 'de-DE'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Bare de tag resolves to de-DE
- GIVEN `languageTag = 'de'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Existing tags keep their mapping
- GIVEN `pt-BR`, `pt-PT`, `en-US`, `es-419`, `es-AR`, `es-ES`, `fr-FR`, or `it-IT`
- WHEN `detectLocale` runs
- THEN each returns its existing locale

### MODIFIED Requirement: French and Italian resolve at language level, not region level (REQ-3)

The detector SHALL route any `fr-*` tag to `fr-FR` and any `it-*` tag to `it-IT`. Region variants SHALL NOT produce separate locales; `fr-CA`, `fr-BE`, `fr-CH`, `it-CH`, and bare `fr`/`it` all collapse to the single shipped variant. The detector MUST NOT route a French or Italian tag to `en`.
(Previously: Same behavior; restated unchanged to keep the language-level routing rule explicit alongside German.)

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

A missing tag, empty string, tag with no language segment, or any unsupported language SHALL resolve to `en`. French, Italian, and German are now supported and SHALL NOT be used as fallback examples.
(Previously: Unsupported `de-DE` was the fallback example; German is now supported.)

#### Scenario: Unsupported ja-JP falls back to en
- GIVEN `languageTag = 'ja-JP'`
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

### ADDED Requirement: German resolves at language level, not region level

The detector SHALL route **any** `de-*` tag and bare `de` to `de-DE`. Region variants SHALL NOT produce separate locales; `de-AT`, `de-CH`, `de-LI`, `de-LU`, `de_DE`, and bare `de` all collapse to the single shipped variant. An explicit `regionCode` of `AT`, `CH`, or `LI` with a German tag SHALL still resolve to `de-DE`. The detector MUST NOT route a German tag to `en`.

#### Scenario: de-AT collapses to de-DE
- GIVEN `languageTag = 'de-AT'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'` (no `de-AT` locale)

#### Scenario: de-CH collapses to de-DE
- GIVEN `languageTag = 'de-CH'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'` (no `de-CH` locale)

#### Scenario: de-LI collapses to de-DE
- GIVEN `languageTag = 'de-LI'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Apple underscore German tag resolves to de-DE
- GIVEN `languageTag = 'de_DE'` (or `de_AT`)
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Explicit German regionCode is region-agnostic
- GIVEN `languageTag = 'de'` and `regionCode = 'CH'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

## 4. legal-content (Modified)

### MODIFIED Requirement: Localized Content Parity

The `legal` namespace SHALL define `privacy` and `terms` in all nine catalogs: `es-419` source of truth; `en`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE` full localizations; `es-AR`/`es-ES` sparse regional overrides; `pt-PT` a complete European-Portuguese deck. `de-DE` SHALL ship **73 content leaves** matching the full-catalog legal key set, plus `draftNotice` on privacy and terms while draft (75 total expanded leaves), the same draft shape as `fr-FR`/`it-IT`. It SHALL NOT introduce a leaf absent from the full-catalog legal key set. Every leaf SHALL be non-empty.
(Previously: Eight catalogs; German legal did not exist.)

#### Scenario: Parity holds across nine catalogs
- GIVEN the nine legal catalogs
- WHEN the harness compares key sets
- THEN every full catalog carries the same legal content key set and every value is non-empty

#### Scenario: de-DE legal is complete
- GIVEN `de-DE/legal.json`
- WHEN counted
- THEN it has 73 content leaves matching the full-catalog legal key set, plus `draftNotice` on privacy and terms while draft (75 total expanded leaves)

#### Scenario: Divergence is reported by locale and key
- GIVEN a catalog missing a legal leaf or holding an empty value
- WHEN parity runs
- THEN it fails naming the locale and key

### MODIFIED Requirement: Hosted Markdown Mirror

The legal text SHALL be mirrored under `docs/legal/{locale}/{privacy,terms}.md` for the eight locales with hosted documents: `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE`. The harness SHALL assert **16** non-empty mirror files. The generator SHALL emit each locale from its RESOLVED catalog. `pt-PT` intentionally has no hosted mirror (recorded; it resolves to the `en` URL in `legal-links`). `de-DE` SHALL ship its own two mirrors.
(Previously: Fourteen mirrors across seven locales; German mirrors did not exist.)

#### Scenario: Sixteen mirrors exist and are non-empty
- GIVEN mirror generation ran
- WHEN `docs/legal/` is listed
- THEN 16 `{locale}/{doc}.md` files exist across the eight hosted locales and are non-empty

#### Scenario: de-DE mirrors are present
- GIVEN `docs/legal/de-DE/{privacy,terms}.md`
- WHEN read
- THEN both exist and match the resolved `de-DE` catalog

#### Scenario: Sparse overrides are resolved, not raw
- GIVEN `es-AR`/`es-ES` sparse legal
- WHEN their mirrors are generated
- THEN the documents are complete via the base chain

### ADDED Requirement: German legal deck uses formal Sie and carries a draft gate

The `de-DE` legal deck SHALL use the formal `Sie` register consistently. The deck SHALL be produced as an AI draft and SHALL carry a `draftNotice` until a human legal review signs off. Release verification MUST be blocked while the `de-DE` deck still carries its draft notice; `pnpm test` and CI SHALL remain green because the gate is release-only. Human sign-off SHALL clear the notice.

#### Scenario: German legal copy uses Sie
- GIVEN `de-DE/legal.json` and generated `docs/legal/de-DE/*.md`
- WHEN the privacy/terms bodies are read
- THEN they use `Sie`/`Ihr`/`Ihnen` forms and do not use informal `du`

#### Scenario: Draft notice blocks release but not CI
- GIVEN `de-DE` legal still carries `draftNotice`
- WHEN release verification runs
- THEN the release is blocked
- AND `pnpm test` remains green

#### Scenario: Human review clears the gate
- GIVEN human legal review has approved the German deck
- WHEN `draftNotice` is removed and the harness re-runs
- THEN the draft gate passes

## 5. legal-links (Modified)

### MODIFIED Requirement: Locale-aware legal URL map (REQ-2)

The URL map SHALL have exactly two documents (`privacy`, `terms`), each mapping all nine `SupportedLocale` values to one `https:` URL. `fr-FR`, `it-IT`, and `de-DE` SHALL point to their own hosted Pages paths. `pt-PT` SHALL continue to point at the `en` URL (no `pt-PT` mirror). The resolver SHALL fall back to the `en` URL for any missing or unsupported locale.

#### Scenario: de-DE resolves its own URL
- GIVEN active locale `de-DE`
- WHEN `legalUrlFor('privacy', 'de-DE')` runs
- THEN it returns `.../legal/de-DE/privacy/`

#### Scenario: de-DE terms resolves its own URL
- GIVEN active locale `de-DE`
- WHEN `legalUrlFor('terms', 'de-DE')` runs
- THEN it returns `.../legal/de-DE/terms/`

#### Scenario: pt-PT resolves the en URL
- GIVEN active locale `pt-PT`
- WHEN `legalUrlFor('terms', 'pt-PT')` runs
- THEN it returns the `en` terms URL (no `pt-PT` mirror)

#### Scenario: Unsupported locale falls back to en
- GIVEN a locale outside the supported set or no locale
- WHEN `legalUrlFor('privacy', locale)` runs
- THEN it returns the `en` privacy URL

### MODIFIED Requirement: Real hosted URLs and release gate (REQ-7)

Every entry in the URL map SHALL use the `https://javaPhpMyAdmin.github.io/ticketify/legal/.../` domain. The map SHALL contain 18 entries (nine locales x two documents); `fr-FR`/`it-IT`/`de-DE` point at their own paths and `pt-PT` points at `en`. The harness SHALL fail the suite on any `example.com` value or wrong domain.

#### Scenario: All entries use the Pages domain
- GIVEN the legal-links harness runs
- WHEN it asserts the URL map
- THEN all 18 values use the Pages domain

#### Scenario: Release blocks on a placeholder
- GIVEN a placeholder or stale domain value remains
- WHEN release verification runs
- THEN the harness fails and release cannot proceed
