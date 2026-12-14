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
