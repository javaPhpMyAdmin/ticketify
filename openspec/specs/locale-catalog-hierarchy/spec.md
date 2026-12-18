# Locale Catalog Hierarchy Specification

## Purpose

Ticketify mobile ships **nine** locales. Rather than full copies of every
catalog, the Spanish and Portuguese sides are **base + sparse overrides**
hierarchies: `es-419` (neutral Latin-American Spanish) is the single source of
truth for Spanish and the root every regional Spanish variant inherits from;
`es-AR` (Rioplatense voseo) and `es-ES` (Peninsular, with `vosotros`) carry
**only the leaves that genuinely diverge** and defer everything else to the base
through i18next's per-language `fallbackLng` chain. `pt-BR` is the Portuguese
base and source of truth; `pt-PT` (European Portuguese, Portugal/EU-GDPR,
informal "tu") is a sparse override over `pt-BR` for non-legal namespaces and a
complete document for `legal`. `en`, `fr-FR`, `it-IT`, and `de-DE` are full, self-contained catalogs.

This capability owns the *shape* of that hierarchy — which locale is the
root, which locales are sparse, how a missing leaf resolves, and how the
catalog stays internally consistent as namespaces are added. Runtime
detection of which regional variant a device speaks belongs to
`spanish-regional-detection`; the register of the diverging leaves belongs to
`app-i18n` (REQ-9, voseo) and `spanish-regional-detection` (Peninsular).

## Requirements

### REQ-1: Nine-locale catalog with `es-419` as the Spanish root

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

### REQ-2: Sparse override model

`es-AR` and `es-ES` SHALL be **sparse**: a namespace MAY be an empty object `{}` when none of its leaves diverge from `es-419`, and the file SHALL contain only the leaves that differ. A regional Spanish file SHALL NOT be a full copy of the base. A leaf whose value is byte-identical to `es-419` SHALL NOT be duplicated into a regional Spanish file unless a later requirement explicitly carries it (e.g. `es-ES/settingsLanguage.json`, which is byte-identical by design so the language-picker row resolves without crossing a fallback boundary).

`pt-PT` SHALL be **sparse** over `pt-BR`: for the 17 non-legal namespaces a `pt-PT` namespace file SHALL contain only the leaves that genuinely diverge from `pt-BR` (and MAY be an empty object `{}` when no leaf diverges). The `pt-PT` `legal` namespace is the explicit exception: it SHALL be a **complete, fully translated** `pt-PT` document (Portugal / EU-GDPR register, informal "tu") and SHALL NOT be modeled as a sparse diff of `pt-BR/legal.json`. A non-legal `pt-PT` leaf whose value is byte-identical to `pt-BR` SHALL NOT be duplicated.

(Previously: Only `es-AR` and `es-ES` were sparse overrides over `es-419`; no Portuguese override existed.)

#### Scenario: es-AR remains a sparse voseo subset

- GIVEN `es-AR`
- WHEN its leaf count is compared to `es-419`
- THEN it carries strictly fewer leaves (the voseo subset)

#### Scenario: es-ES remains a sparse Peninsular subset

- GIVEN `es-ES`
- WHEN its leaf count is compared to `es-419`
- THEN it carries strictly fewer leaves (the Peninsular subset)

#### Scenario: A regional Spanish namespace with zero divergent leaves is empty

- GIVEN a regional Spanish namespace with zero divergent leaves
- WHEN the file is read
- THEN it parses to `{}` and contributes no bundle weight beyond the empty object

#### Scenario: es-ES/common.json stays empty

- GIVEN `es-ES/common.json`
- WHEN its keys are counted
- THEN it is `{}` because no `common` leaf diverges between Peninsular and neutral Spanish

#### Scenario: pt-PT non-legal namespaces are sparse subsets of pt-BR

- GIVEN any of the 17 non-legal `pt-PT` namespace files
- WHEN its leaf keys are compared to the same `pt-BR` namespace
- THEN every key present in `pt-PT` exists in `pt-BR` and the file contains only divergent leaves (or `{}` when none diverge)

#### Scenario: A non-legal pt-PT leaf identical to pt-BR is not duplicated

- GIVEN a non-legal leaf whose value is byte-identical in `pt-PT` and `pt-BR`
- WHEN the `pt-PT` namespace file is inspected
- THEN that leaf is absent from the `pt-PT` file

#### Scenario: pt-PT legal namespace is fully translated and complete

- GIVEN `pt-PT/legal.json`
- WHEN its structure is compared to `pt-BR/legal.json`
- THEN it contains the complete legal document tree (all sections, fields, and leaves present) fully translated to European Portuguese (Portugal / EU-GDPR register, informal "tu"), not a sparse diff
### REQ-3: Per-locale fallback chains

The `fallbackLng` map and `FALLBACK_CHAIN` SHALL be exactly: `en → ['en']`, `es-419 → ['en']`, `es-AR → ['es-419','en']`, `es-ES → ['es-419','en']`, `pt-BR → ['en']`, `pt-PT → ['pt-BR','en']`, `fr-FR → ['en']`, `it-IT → ['en']`, `de-DE → ['en']`. The detector and `initI18n` maps SHALL be deeply equal.
(Previously: Eight entries; no German.)

#### Scenario: de-DE falls back to en

- GIVEN a leaf missing in `de-DE` but present in `en`
- WHEN `t(key)` runs in `de-DE`
- THEN it returns the `en` value

#### Scenario: Existing chains are unchanged

- GIVEN `es-ES`, `es-AR`, or `pt-PT`
- WHEN a missing leaf resolves
- THEN it walks the same base-before-`en` chain as before

#### Scenario: Detector and initI18n maps are identical

- GIVEN `FALLBACK_CHAIN`
- WHEN compared to `initI18n`'s map
- THEN the objects are deeply equal

### REQ-4: Base completeness is enforced, not assumed

A key SHALL be considered *shippable in Spanish* only if it exists in `es-419`. Adding a leaf to `en` SHALL NOT be treated as adding it to Spanish; the base MUST be updated in the same change. The parity harness SHALL assert that every key in `es-AR` and `es-ES` exists in `es-419` (zero orphans).

A key SHALL be considered *shippable in Portuguese* only if it exists in `pt-BR`. The parity harness SHALL assert that every key in `pt-PT` exists in `pt-BR` (zero orphans) and that `pt-PT/legal.json` is complete (every leaf present in `pt-BR/legal.json` is present in `pt-PT/legal.json`).

(Previously: Base-completeness/orphan enforcement was defined only for the Spanish base `es-419` and its overrides; Portuguese had no override to validate.)

#### Scenario: No orphaned Spanish regional keys

- GIVEN `es-AR` and `es-ES`
- WHEN every key is looked up in `es-419`
- THEN zero keys are missing from the base

#### Scenario: Missing es-419 counterpart fails loudly

- GIVEN a new English leaf added with no `es-419` counterpart
- WHEN the parity harness runs
- THEN it reports the orphan rather than silently resolving to English for Spanish readers

#### Scenario: No orphaned Portuguese regional keys

- GIVEN `pt-PT`
- WHEN every key is looked up in `pt-BR`
- THEN zero keys are missing from the base

#### Scenario: pt-PT legal completeness is enforced

- GIVEN `pt-PT/legal.json` and `pt-BR/legal.json`
- WHEN the parity harness compares their leaf sets
- THEN every leaf present in `pt-BR/legal.json` is present in `pt-PT/legal.json`

#### Scenario: Full locales remain self-contained

- GIVEN `en` and `pt-BR`
- WHEN their key sets are compared
- THEN neither is modeled as an override — each is a complete catalog
### REQ-5: Namespace set is uniform across locales

All nine locales SHALL ship the same 18 namespaces. A namespace added to one locale SHALL be added to all nine (empty `{}` where a sparse override does not diverge, except `pt-PT/legal.json`, which stays complete). The parity harness SHALL pin the namespace count.

#### Scenario: Each locale ships 18 namespace files

- GIVEN each of the nine locale directories
- WHEN listed
- THEN each contains exactly 18 `.json` files

#### Scenario: Registered namespaces match disk files

- GIVEN `config.ts` namespace registration
- WHEN compared to on-disk filenames
- THEN all nine locales match

### REQ-6: `returnObjects` containers are copied whole, never deep-merged

Some namespaces contain **container** nodes whose children are objects and
arrays rather than scalar leaves (the `legal` document tree is the canonical
case). i18next's fallback SHALL be treated as resolving at the leaf level
only for scalar keys; container nodes SHALL be present in every locale that
needs them, and a regional override SHALL NOT rely on merging a container
fragment onto the base. Consumers SHALL read these containers with
`returnObjects: true`.

**Given/When/Then**:

1. Given `legal.terms.sections`, When read in any of the nine locales, Then `returnObjects: true` yields the full section array — never a partially merged one.
2. Given a regional `legal` file, When it diverges, Then it carries the complete document tree it needs, not a fragment intended to be spread onto `es-419`.
3. Given the parity harness, When it compares container keys, Then it treats a container as present/absent as a unit rather than leaf-by-leaf.

### REQ-7: The hierarchy is data, not code

Which locale inherits from which SHALL be declared as data (the `FALLBACK_CHAIN` map and `SUPPORTED_LOCALES`/`SPANISH_LOCALES`/`PORTUGUESE_LOCALES` family arrays) and consumed by `initI18n`, the detector, and the parity harness. Adding a tenth locale SHALL require editing that data plus adding its directory — not touching rendering code. No `Intl.*`, `dayjs`, or `date-fns` SHALL be introduced to manage the hierarchy.

(Previously: The data contract named only `SPANISH_LOCALES`/`SPANISH_BASE`; there was no Portuguese family data.)

#### Scenario: Spanish family data declares base first

- GIVEN `SPANISH_LOCALES`
- WHEN it is read
- THEN it is `['es-419','es-AR','es-ES']` with the base first

#### Scenario: Spanish base is es-419

- GIVEN `SPANISH_BASE`
- WHEN it is read
- THEN it is `'es-419'`

#### Scenario: Portuguese family data declares base first

- GIVEN `PORTUGUESE_LOCALES` (or equivalent Portuguese family data)
- WHEN it is read
- THEN it is `['pt-BR','pt-PT']` with the base first

#### Scenario: Portuguese base is pt-BR

- GIVEN `PORTUGUESE_BASE` (or equivalent)
- WHEN it is read
- THEN it is `'pt-BR'`

#### Scenario: Hierarchy introduces no Intl/date dependencies

- GIVEN `grep -rn 'Intl\.' src/i18n`
- WHEN it runs
- THEN zero matches exist

### REQ-8: Full-catalog completeness pins post-change expanded-flatten totals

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
- AND draft full locales are `977` (`fr-FR`, `it-IT`, `de-DE`)
- AND sparse locales are `pt-PT = 360`, `es-ES = 130`, `es-AR = 75` (`es-AR` stays `{}` and inherits the label)

### REQ-9: Sparse override and existing-locale edit guard for de-DE rollout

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

---

