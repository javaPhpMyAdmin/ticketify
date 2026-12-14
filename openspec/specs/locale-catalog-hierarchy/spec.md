# Locale Catalog Hierarchy Specification

## Purpose

Ticketify mobile ships **six** locales. Rather than full copies of every
catalog, the Spanish and Portuguese sides are **base + sparse overrides**
hierarchies: `es-419` (neutral Latin-American Spanish) is the single source of
truth for Spanish and the root every regional Spanish variant inherits from;
`es-AR` (Rioplatense voseo) and `es-ES` (Peninsular, with `vosotros`) carry
**only the leaves that genuinely diverge** and defer everything else to the base
through i18next's per-language `fallbackLng` chain. `pt-BR` is the Portuguese
base and source of truth; `pt-PT` (European Portuguese, Portugal/EU-GDPR,
informal "tu") is a sparse override over `pt-BR` for non-legal namespaces and a
complete document for `legal`.

This capability owns the *shape* of that hierarchy — which locale is the
root, which locales are sparse, how a missing leaf resolves, and how the
catalog stays internally consistent as namespaces are added. Runtime
detection of which regional variant a device speaks belongs to
`spanish-regional-detection`; the register of the diverging leaves belongs to
`app-i18n` (REQ-9, voseo) and `spanish-regional-detection` (Peninsular).

## Requirements

### REQ-1: Five-locale catalog with `es-419` as the Spanish root

The system SHALL ship exactly six locales — `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT` — each as a directory under `src/i18n/locales/{tag}/` containing one JSON file per namespace. `es-419` SHALL be the source of truth for Spanish: every leaf that any Spanish variant is allowed to load SHALL exist in `es-419`, and the regional Spanish variants SHALL NOT introduce a key that is absent from the base. `pt-BR` SHALL be the source of truth for Portuguese: every leaf that the `pt-PT` regional override is allowed to load SHALL exist in `pt-BR`, and `pt-PT` SHALL NOT introduce a key that is absent from `pt-BR`. `en` and `pt-BR` SHALL each be full, self-contained catalogs.

(Previously: The catalog shipped exactly five locales (`en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`) and only the Spanish side had a base+override hierarchy; Portuguese was a single full `pt-BR` catalog with no regional override.)

#### Scenario: Repository ships the six locale directories

- GIVEN the repository at rest
- WHEN `src/i18n/locales/` is listed
- THEN it contains exactly the six directories `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`

#### Scenario: Spanish regional catalogs add no keys the base lacks

- GIVEN any leaf key present in `es-AR` or `es-ES`
- WHEN `es-419` is inspected
- THEN the same key exists there

#### Scenario: Portuguese regional catalog adds no keys the base lacks

- GIVEN any leaf key present in `pt-PT`
- WHEN `pt-BR` is inspected
- THEN the same key exists there

#### Scenario: Supported locale tags declare the six locales

- GIVEN `src/i18n/config.ts:SUPPORTED_LOCALE_TAGS`
- WHEN it is read
- THEN it equals `['en','es-419','es-AR','es-ES','pt-BR','pt-PT']` in that order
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

The system SHALL configure a **per-language** `fallbackLng` map so that a missing leaf resolves through the correct inherited catalog before reaching English. The chains SHALL be exactly: `en → ['en']`, `es-419 → ['en']`, `es-AR → ['es-419','en']`, `es-ES → ['es-419','en']`, `pt-BR → ['en']`, `pt-PT → ['pt-BR','en']`. The detector's exported `FALLBACK_CHAIN` and `config.ts`'s `initI18n` map SHALL be identical.

(Previously: The map covered five locales and had no `pt-PT` entry; Portuguese resolved only `pt-BR → ['en']`.)

#### Scenario: es-ES falls back to es-419 before English

- GIVEN the active locale is `es-ES` and a leaf exists only in `es-419`
- WHEN `t(key)` runs
- THEN it returns the `es-419` value — not the `en` value

#### Scenario: es-AR falls back to en only when base lacks the leaf

- GIVEN the active locale is `es-AR` and a leaf exists only in `en`
- WHEN `t(key)` runs
- THEN it returns the `en` value

#### Scenario: es-419 does not consult a fallback for its own leaves

- GIVEN `es-419` has a leaf that `en` lacks
- WHEN the active locale is `es-419`
- THEN no fallback is consulted

#### Scenario: pt-PT falls back to pt-BR before English

- GIVEN the active locale is `pt-PT` and a non-divergent leaf exists in `pt-BR` but not in the sparse `pt-PT` file
- WHEN `t(key)` runs
- THEN it returns the `pt-BR` value — not the `en` value

#### Scenario: pt-PT falls back to en only when pt-BR lacks the leaf

- GIVEN the active locale is `pt-PT` and a leaf exists only in `en`
- WHEN `t(key)` runs
- THEN it returns the `en` value

#### Scenario: Detector and initI18n fallback maps are identical

- GIVEN `detectLocale`'s `FALLBACK_CHAIN`
- WHEN it is compared to the map passed to `initI18n`
- THEN the two objects are deeply equal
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

All six locales SHALL ship the same namespace set. The system SHALL ship **eighteen** namespaces: `common`, `tabs`, `settingsLanguage`, `auth`, `settings`, `tickets`, `receipts`, `household`, `analytics`, `errors`, `a11y`, `currency`, `date`, `pro`, `legal`, `onboarding`, `bootSplash`, and `categories`. A namespace added to one locale SHALL be added to all six (an empty `{}` where it does not diverge, except `pt-PT/legal.json` which MUST be complete per the sparse-override exception), and the parity harness SHALL pin the count so drift fails loudly.

(Previously: The uniform namespace set applied to five locales; `pt-PT` did not exist.)

#### Scenario: Each locale ships exactly 18 namespace files

- GIVEN the repository
- WHEN each locale directory is listed
- THEN each contains exactly 18 `.json` namespace files

#### Scenario: Registered namespaces match on-disk files for all six locales

- GIVEN the namespace list
- WHEN `src/i18n/config.ts` is read
- THEN the registered namespace names match the on-disk filenames for all six locales

#### Scenario: categories namespace exists in all six locales

- GIVEN `categories` (the 13 system category labels)
- WHEN the locale directories are inspected
- THEN all six locales contain a `categories.json` (full where needed, `{}` only when a sparse override is non-divergent)
### REQ-6: `returnObjects` containers are copied whole, never deep-merged

Some namespaces contain **container** nodes whose children are objects and
arrays rather than scalar leaves (the `legal` document tree is the canonical
case). i18next's fallback SHALL be treated as resolving at the leaf level
only for scalar keys; container nodes SHALL be present in every locale that
needs them, and a regional override SHALL NOT rely on merging a container
fragment onto the base. Consumers SHALL read these containers with
`returnObjects: true`.

**Given/When/Then**:

1. Given `legal.terms.sections`, When read in any of the five locales, Then `returnObjects: true` yields the full section array — never a partially merged one.
2. Given a regional `legal` file, When it diverges, Then it carries the complete document tree it needs, not a fragment intended to be spread onto `es-419`.
3. Given the parity harness, When it compares container keys, Then it treats a container as present/absent as a unit rather than leaf-by-leaf.

### REQ-7: The hierarchy is data, not code

Which locale inherits from which SHALL be declared as data (the `FALLBACK_CHAIN` map and `SUPPORTED_LOCALES`/`SPANISH_LOCALES`/`PORTUGUESE_LOCALES` family arrays) and consumed by `initI18n`, the detector, and the parity harness. Adding a seventh locale SHALL require editing that data plus adding its directory — not touching rendering code. No `Intl.*`, `dayjs`, or `date-fns` SHALL be introduced to manage the hierarchy.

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

### REQ-8: pt-PT is validated as a sparse override, not a full catalog

The parity harness SHALL validate `pt-PT` as a sparse override of `pt-BR`, not as a full 971-leaf catalog. For non-legal namespaces the harness SHALL assert that every `pt-PT` key exists in `pt-BR` (subset/orphan check) and MAY assert that `pt-PT` carries no byte-identical duplicate of a `pt-BR` leaf. For `legal` the harness SHALL assert full completeness against `pt-BR/legal.json` (every leaf present). The harness SHALL NOT require `pt-PT` to have the same leaf count as `en`/`es-419`/`pt-BR` for non-legal namespaces.

#### Scenario: Parity accepts a sparse pt-PT non-legal namespace

- GIVEN a `pt-PT` non-legal namespace that contains only a strict subset of divergent leaves from `pt-BR`
- WHEN the parity harness runs
- THEN it passes the pt-PT subset check for that namespace

#### Scenario: Parity rejects an orphan pt-PT key

- GIVEN a key present in `pt-PT` but absent from `pt-BR`
- WHEN the parity harness runs
- THEN it fails with an orphan-key error for `pt-PT`

#### Scenario: Parity rejects an incomplete pt-PT legal namespace

- GIVEN `pt-PT/legal.json` missing a leaf that exists in `pt-BR/legal.json`
- WHEN the parity harness runs
- THEN it fails with a legal-completeness error for `pt-PT`

#### Scenario: Parity does not require full-locale leaf count for pt-PT

- GIVEN `pt-PT` non-legal namespaces are sparse
- WHEN the parity harness compares leaf counts
- THEN it does NOT fail `pt-PT` for having fewer leaves than `pt-BR`/`en`/`es-419`, while still requiring `en`, `es-419`, and `pt-BR` to remain full catalogs

## Non-Functional Requirements

### NFR-1: Payload budget of the sparse hierarchy

The three Spanish catalogs together SHALL stay well under the budget a
naive three-full-copies scheme would consume. Because `es-AR` and `es-ES`
are sparse, the added Spanish weight over the base SHALL be at most the
divergent leaf count (roughly 42 Peninsular + 65 Rioplatense leaves), not a
second and third full catalog. The total i18n JSON payload SHALL remain
within the bundle budget asserted by `app-i18n` NFR-1.

### NFR-2: No orphaned or dangling namespace files

A `.json` file in a locale directory SHALL correspond to a registered
namespace, and a registered namespace SHALL correspond to a file in every
locale. The parity harness SHALL fail on either an orphaned file or a
missing file.

## Acceptance Gates

1. `scripts/test-i18n-catalog-parity.mjs` passes: six-locale file set, 18 namespaces each, zero orphans, fallback-chain equality, and the sparse invariants (including `pt-PT` subset + legal completeness).
2. Every key in `es-AR` and `es-ES` resolves in `es-419` (R-4 subset, zero missing).
3. `pnpm typecheck` passes with the `SupportedLocale` union of six members.
4. A leaf present only in `es-419` resolves in both `es-AR` and `es-ES` without falling through to English.
6. A leaf present only in `pt-BR` resolves in `pt-PT` without falling through to English.
7. `pt-PT/legal.json` is a complete tree (every `pt-BR/legal.json` leaf present).
5. The `categories` namespace exists in all five locales.
