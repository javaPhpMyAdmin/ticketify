# Spanish Regional Detection Specification

## Purpose

Given a device locale, the app must decide which supported Spanish or
Portuguese catalog to activate — the neutral `es-419` base, the Rioplatense
`es-AR` override, the Peninsular `es-ES` override, the `pt-BR` base, or the
European `pt-PT` override — without asking the user and without shipping a
regional variant the reader does not speak. Detection is a pure function over a
language tag and an optional region code, with a global English fallback for
anything unsupported.

This capability owns turning tags into locales. The register the resulting
catalog carries is owned by `locale-catalog-hierarchy` (shape) and `app-i18n`
(REQ-9 voseo).

## Requirements

### REQ-1: Detect one of nine supported locales from a device tag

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

### REQ-2: Portuguese and English collapse to their single shipped variant

The app ships one English (`en`) and two Portuguese locales (`pt-BR` base, `pt-PT` regional override). Every English tag SHALL map to `en`, regardless of region. Portuguese tags SHALL be region-aware: region `PT` SHALL map to `pt-PT`, and **every other Portuguese tag** — `pt-BR`, a bare `pt`, `pt-AO`, or any other/unknown Portuguese region — SHALL map to `pt-BR`.

(Previously: The app shipped one Portuguese (`pt-BR`) and one English (`en`), and every Portuguese tag mapped to `pt-BR` regardless of region, including `pt-PT`.)

#### Scenario: pt-PT maps to the European Portuguese override

- GIVEN `languageTag = 'pt-PT'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-PT'`

#### Scenario: Bare pt maps to pt-BR base

- GIVEN `languageTag = 'pt'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-BR'`

#### Scenario: pt-BR maps to pt-BR

- GIVEN `languageTag = 'pt-BR'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-BR'`

#### Scenario: Non-PT Portuguese region maps to pt-BR

- GIVEN `languageTag = 'pt-AO'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-BR'`

#### Scenario: English regions collapse to en

- GIVEN `languageTag = 'en-GB'`
- WHEN `detectLocale` runs
- THEN it returns `'en'`

#### Scenario: Bare en maps to en

- GIVEN `languageTag = 'en'`
- WHEN `detectLocale` runs
- THEN it returns `'en'`
### REQ-3: French and Italian resolve at language level, not region level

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

### REQ-4: Apple underscore tags and a separate `regionCode` are honored

The detector SHALL normalize underscores to hyphens and compare the region case-insensitively, so `es_ES` and `es-ES` behave identically and `pt_BR`/`pt_PT` behave like `pt-BR`/`pt-PT`. When `regionCode` is supplied (iOS surfaces it separately from the tag), it SHALL win over an inline region, so `detectLocale('es', 'ES')` resolves to `es-ES` rather than the bare-tag default, and `detectLocale('pt', 'PT')` resolves to `pt-PT`.

(Previously: Normalization was stated for Spanish and `pt_BR`; `pt_PT` and the Portuguese `regionCode` case were not covered.)

#### Scenario: es_ES underscore resolves to es-ES

- GIVEN `languageTag = 'es_ES'`
- WHEN `detectLocale` runs
- THEN it returns `'es-ES'`

#### Scenario: es_ar underscore resolves to es-AR

- GIVEN `languageTag = 'es_ar'`
- WHEN `detectLocale` runs
- THEN it returns `'es-AR'`

#### Scenario: pt_BR underscore resolves to pt-BR

- GIVEN `languageTag = 'pt_BR'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-BR'`

#### Scenario: pt_PT underscore resolves to pt-PT

- GIVEN `languageTag = 'pt_PT'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-PT'`

#### Scenario: Explicit Spanish regionCode wins

- GIVEN `languageTag = 'es'` and `regionCode = 'ES'`
- WHEN `detectLocale` runs
- THEN it returns `'es-ES'` (explicit region wins)

#### Scenario: Explicit Spanish regionCode wins over inline base tag

- GIVEN `languageTag = 'es-419'` and `regionCode = 'AR'`
- WHEN `detectLocale` runs
- THEN it returns `'es-AR'` (explicit region wins over the inline base tag)

#### Scenario: Explicit Portuguese PT regionCode wins

- GIVEN `languageTag = 'pt'` and `regionCode = 'PT'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-PT'` (explicit region wins)

#### Scenario: Explicit Portuguese non-PT regionCode resolves to pt-BR

- GIVEN `languageTag = 'pt'` and `regionCode = 'BR'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-BR'`
### REQ-5: Unknown and empty tags fall back to English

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

---

### REQ-6: Regional viability gates the picker row

The system SHALL export `meetsRegionalViability(candidate, namespaces, divergentNamespaces, leaves, divergentLeaves)` and the thresholds `REGIONAL_NAMESPACE_VIABILITY = 0.75` and `REGIONAL_LEAF_VIABILITY = 0.65`. A candidate SHALL be viable only when it clears **both** bars. The Spanish base `es-419` SHALL always be viable. The Portuguese base `pt-BR` SHALL always be viable. A non-regional-override candidate (including `en`) SHALL not be viable through the regional-viability gate. Degenerate inputs (zero namespaces or zero leaves) SHALL return false.

(Previously: Only `es-419` was named as always-viable base and the non-viable example was `pt-BR`; Portuguese had no regional override model.)

#### Scenario: Candidate meeting both bars is viable

- GIVEN at least 75% of namespaces and at least 65% of leaves diverge
- WHEN `meetsRegionalViability` runs for `es-ES`
- THEN it returns true

#### Scenario: Candidate below namespace bar is not viable

- GIVEN fewer than 75% of namespaces diverge
- WHEN `meetsRegionalViability` runs
- THEN it returns false even if the leaf bar is met

#### Scenario: Candidate below leaf bar is not viable

- GIVEN fewer than 65% of leaves diverge
- WHEN `meetsRegionalViability` runs
- THEN it returns false even if the namespace bar is met

#### Scenario: es-419 base is always viable

- GIVEN `candidate = 'es-419'`
- WHEN `meetsRegionalViability` runs with any counts
- THEN it returns true

#### Scenario: pt-BR base is always viable

- GIVEN `candidate = 'pt-BR'`
- WHEN `meetsRegionalViability` runs with any counts
- THEN it returns true

#### Scenario: en is not a regional override candidate

- GIVEN `candidate = 'en'`
- WHEN `meetsRegionalViability` runs
- THEN it returns false (not a regional override)

#### Scenario: Degenerate inputs are not viable

- GIVEN `namespaces = 0` or `leaves = 0`
- WHEN `meetsRegionalViability` runs
- THEN it returns false (no divide-by-zero)
### REQ-7: Region-code resolution is one shared, pure contract

The system SHALL expose the region-resolution step used by both `detectLocale` and `detectDefaultCurrency`: it normalizes a BCP-47 or Apple tag (underscores to hyphens, case-insensitive), locates a region that is either two alpha characters or a three-digit UN M.49 code, skips private-use singletons, and lets an explicitly supplied `regionCode` win over any region inline in the tag. A tag carrying no region SHALL resolve to no region. The step SHALL be pure and free of `Intl.*`. It SHALL NOT be re-implemented per consumer.

(Previously: Same contract; restated to confirm Portuguese `PT`/`pt_PT` handling uses this same single resolver and no second parser is introduced.)

#### Scenario: es_ES normalizes to ES

- GIVEN `es_ES`
- WHEN the region resolver runs
- THEN it yields `ES` (case is normalized away)

#### Scenario: pt_PT normalizes to PT

- GIVEN `pt_PT`
- WHEN the region resolver runs
- THEN it yields `PT` (case is normalized away)

#### Scenario: Bare es yields no region

- GIVEN `es`
- WHEN the region resolver runs
- THEN it yields no region

#### Scenario: es-419 yields 419

- GIVEN `es-419`
- WHEN the region resolver runs
- THEN it yields `419` (a three-digit UN M.49 code is a region, not a variant)

#### Scenario: Private-use singleton is skipped

- GIVEN `es-Ar-x-private`
- WHEN the region resolver runs
- THEN it yields `ar` (the private-use singleton is skipped)

#### Scenario: Explicit regionCode wins over inline region

- GIVEN `es-MX` with an explicit `regionCode` of `AR`
- WHEN the resolver runs
- THEN it yields `AR` (explicit region wins)

#### Scenario: Undefined or empty tag yields no region

- GIVEN `undefined` or an empty tag
- WHEN the resolver runs
- THEN it yields no region

#### Scenario: detectDefaultCurrency reuses the same resolver for PT

- GIVEN `detectDefaultCurrency` consumes this resolver
- WHEN it is handed the tag `pt_PT` with no explicit region
- THEN it derives `PT` from the tag and returns `EUR` — the same normalization, the same answer, no second parser

### REQ-8: Portuguese regional detection preserves non-PT Portuguese as pt-BR

The detector SHALL treat `pt-PT` (region `PT`, including Apple/explicit-region forms) as the only Portuguese tag that resolves to `pt-PT`. All other Portuguese tags (`pt`, `pt-BR`, `pt-AO`, `pt-MZ`, and any other or unknown `pt-*` region) MUST resolve to `pt-BR`. The detector MUST NOT route a non-PT Portuguese tag to `pt-PT` and MUST NOT route a Portuguese tag to `en`.

#### Scenario: pt-AO stays on pt-BR

- GIVEN `languageTag = 'pt-AO'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-BR'`

#### Scenario: pt-MZ stays on pt-BR

- GIVEN `languageTag = 'pt-MZ'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-BR'`

#### Scenario: Mixed-case PT region resolves to pt-PT

- GIVEN `languageTag = 'pt-pt'`
- WHEN `detectLocale` runs
- THEN it returns `'pt-PT'`

### REQ-9: German resolves at language level, not region level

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

## Non-Functional Requirements

### NFR-1: Purity and zero `Intl`/date dependencies

`detectLocale` and the viability helper SHALL be pure: no module-level
mutable state, no `Intl.*`, no `dayjs`, no `date-fns`, no native bridge.
The same inputs SHALL always yield the same output in Node and on device.

### NFR-2: Both BCP-47 and Apple tag dialects

Normalization SHALL accept BCP-47 (`es-AR`, `es-419`) and Apple
(`es_AR`, `es_ES`) separators in one code path; the region segment SHALL be
matched case-insensitively. A subtags-looking segment that is neither a
two-letter region nor a three-digit UN M.49 code (e.g. a private-use
singleton) SHALL be skipped when locating the region.

### NFR-3: One region resolver, two consumers

The region-resolution step SHALL have exactly one implementation. `detectLocale`
and `detectDefaultCurrency` MUST NOT each normalize regions independently, and
any change to normalization semantics SHALL be pinned by both harnesses.

> Source: change `currency-universality` (archived 2026-10-03). Merged from delta `openspec/changes/archive/2026-10-03-currency-universality/specs/spanish-regional-detection/spec.md`.

## Non-Goals

- This capability does NOT own the region → currency mapping table, the supported currency set, the symbol table, or the default-currency seed. Those live in `currency-universality`.
- `detectLocale` does NOT become region-driven. English and Portuguese stay un-regionalized by design (harness pin: `en-US` + region `AR` → `en`).

## Acceptance Gates

1. `scripts/test-i18n-detector.mjs` passes all mapping cases: `pt-PT`/`pt_PT` → `pt-PT`; `pt-BR`/bare `pt`/`pt-AO` → `pt-BR`; `en-US`/`en-GB` → `en`; `es-AR` → `es-AR`; `es-ES` → `es-ES`; `es-MX`/`es-US`/bare `es` → `es-419`; `fr-FR` → `fr-FR`, `it-IT` → `it-IT`, `de-DE`/bare `de` → `de-DE`, and empty/undefined/`ja-JP` → `en`.
2. The Apple-tag and explicit-`regionCode` cases pass.
3. `meetsRegionalViability` boundary cases pass at 75%/65%.
4. `grep -rn 'Intl\.' src/i18n/detector.ts` returns zero matches.
5. `pnpm typecheck` passes with the nine-member `SupportedLocale` union.
6. The shared region resolver's cases pass for both consumers, and the `detectLocale` mapping table is byte-identical before and after `detectDefaultCurrency` ships (`en-GB` + region `GB` still resolves to `en`).

> Gate 6: change `currency-universality` (archived 2026-10-03). Added; no existing gate was renumbered.
