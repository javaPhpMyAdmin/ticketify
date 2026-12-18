# Delta for Locale Catalog Hierarchy

## MODIFIED Requirements

### Requirement: Eight-locale catalog with `es-419` as the Spanish root (REQ-1)

The system SHALL ship exactly nine locales. `en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`, and `de-DE` SHALL each be **full, self-contained** catalogs. `es-AR` and `es-ES` SHALL stay sparse overrides of `es-419`; `pt-PT` SHALL stay a sparse override of `pt-BR` (with a complete `legal`). `fr-FR`, `it-IT`, and `de-DE` SHALL NOT be modeled as overrides of any base and SHALL introduce no key absent from the full-catalog key set. `SUPPORTED_LOCALE_TAGS` SHALL equal `['en','es-419','es-AR','es-ES','pt-BR','pt-PT','fr-FR','it-IT','de-DE']`.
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

### Requirement: Per-locale fallback chains (REQ-3)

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

### Requirement: Namespace set is uniform across locales (REQ-5)

All nine locales SHALL ship the same 18 namespaces. A namespace added to one locale SHALL be added to all nine (empty `{}` where a sparse override does not diverge, except `pt-PT/legal.json`, which stays complete). The parity harness SHALL pin the namespace count.

#### Scenario: Each locale ships 18 namespace files

- GIVEN each of the nine locale directories
- WHEN listed
- THEN each contains exactly 18 `.json` files

#### Scenario: Registered namespaces match disk files

- GIVEN `config.ts` namespace registration
- WHEN compared to on-disk filenames
- THEN all nine locales match

### Requirement: Full-catalog completeness pins post-change expanded-flatten totals (REQ-8)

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

## ADDED Requirements

### Requirement: Sparse override and existing-locale edit guard for de-DE rollout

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
