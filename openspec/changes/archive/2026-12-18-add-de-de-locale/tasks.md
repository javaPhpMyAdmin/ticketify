# Tasks: Add German (de-DE) Locale

## Review Workload Forecast

Decision needed before apply: Yes
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

| Field | Value |
|-------|-------|
| Estimated changed lines | ~3,900-4,800 total (`+` mostly new de-DE catalogs/mirrors + harness pins) |
| 400-line budget risk | High (slice B is large but mostly mechanical locale data; slices A/C are low) |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 (slice A) -> PR 2 (slice B) -> PR 3 (slice C), stacked to `main` |
| Delivery strategy | auto-forecast (ask before apply when risk is high or over 400 lines) |
| Chain strategy | stacked-to-main |

### Per-Slice Risk and Estimate

| Slice | Scope | Estimated changed lines | 400-line budget risk | Recommended PR |
|-------|-------|------------------------:|----------------------|----------------|
| A | Wiring + detection + type-complete consumer adaptations + harness contract | ~320-450 | Low/Medium (still under budget) | PR 1 (base: `main`) |
| B | Full de-DE catalog + legal draft + mirrors + remaining label-cascade verification | ~3,200-3,900 (mechanical data) | High | PR 2 (base: PR 1 branch, stacked to `main` chain) |
| C | Release/docs polish + final verification (URLs already owned by A) | ~80-160 | Low | PR 3 (base: PR 2 branch, stacked to `main` chain) |

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|------|------|-----------|-------|
| 1 | Slice A: make de-DE detectable/selectable/persistable and typecheck-green with harness contract | PR 1 | Autonomous wiring slice; includes tests and code in same unit; includes minimal typed-consumer adaptations required by `SupportedLocale` exhaustiveness; reversible by reverting PR 1 only. |
| 2 | Slice B: ship full de-DE catalog/legal draft/mirrors and complete remaining label-cascade/data work | PR 2 | Depends on PR 1 wiring/types/URL baseline; includes tests, catalogs, mirrors, generator update; reversible without touching release/docs polish. |
| 3 | Slice C: release/docs polish + final verification (no duplicate URL wiring) | PR 3 | Depends on PR 2 catalog/mirrors; verifies A-owned URLs and release/docs polish; includes docs/config polish only if still needed; reversible independently. |

## Execution Notes

- Strict TDD is active. RED = failing test(s) observed before implementation; GREEN = same scope passes after implementation.
- No commit/push/PR creation in this phase. Commit boundaries follow work-unit-commits: tests/docs with the code they verify.
- Do not regress PR #237 review-title fix behavior (PR #237 was open, head `51b1e4a`; its fix was not present in the de-DE baselines `85f8a08` original / `12f742a` final verification); no review-title UI code was changed by this change; verification must record the visual German long-string smoke as an unexecuted release/sign-off gate and avoid pre-existing copy changes.
- Locked counts/parity (expanded-flatten): full non-draft `en/es-419/pt-BR = 975`; draft full `fr-FR/it-IT = 977`; new `de-DE = 977`; sparse `pt-PT = 360`, `es-ES = 130`, `es-AR = 75` (`es-AR/settingsLanguage.json` remains `{}`).
- Only new leaf in existing catalogs is `settingsLanguage.de-DE`; no pre-existing leaf value or SHA pin changes.
- Slice A is widened (user-approved) to satisfy exhaustive type consumers so PR 1 is CI/typecheck-green. This is a slice-boundary change only; product decisions/spec requirements are unchanged.

## Phase 1 / Slice A: Wiring + Detection + Type-Complete Consumer Adaptations + Harness Contract (PR 1)

- [x] A.1 (RED) Extend wiring + typed-consumer harness contract for `de-DE`
  - **Slice**: A (PR 1)
  - **Depends on**: none
  - **Files**: `scripts/lib/i18n-chain.mjs`, `scripts/test-i18n-detector.mjs`, `scripts/test-detector-regional.mjs`, `scripts/test-i18n-init.mjs`, `scripts/test-i18n-expo-config.mjs` (only if present), `scripts/test-format.mjs`, `scripts/test-legal-links.mjs`
  - **RED (tests first)**:
    - Update `scripts/lib/i18n-chain.mjs` contract data to include `de-DE` in `LOCALES` and `FALLBACK_CHAIN` (`de-DE -> ['en']`).
    - Update `scripts/test-i18n-detector.mjs` to assert `de-DE -> de-DE`, `de-AT/de-CH/de-LI/de_DE/bare de -> de-DE`, and keep unsupported/empty/undefined -> `en`.
    - Update `scripts/test-detector-regional.mjs` to assert German routing is language-level/region-agnostic and fallback chain ends at `en`.
    - Update `scripts/test-i18n-init.mjs` to expect `de-DE` resources/loadability, `changeLanguage('de-DE')`, fallback `de-DE -> en`, and 10-option language picker order including `de-DE` after `it-IT`.
    - Update `scripts/test-format.mjs` (date/relative-day locale contract) to include `de-DE` expectations: `FormatDateLocale` accepts `de-DE`; month/weekday labels and relative-day strings use German values (`heute`, `gestern`, German month/weekday abbreviations) consistent with existing formatter style.
    - Update `scripts/test-legal-links.mjs` to expect 9 locales x 2 docs (18 entries) and include de-DE own GitHub Pages URLs (`.../legal/de-DE/privacy/`, `.../legal/de-DE/terms/`), while keeping unknown/empty/prototype fallback to `en`.
    - If `scripts/test-i18n-expo-config.mjs` exists, update expected supported locale count/list to include `de-DE`.
    - Typecheck-only RED gate (no dedicated harness): extending `SupportedLocale`/typed settings-language keys will surface exhaustiveness errors until A.2; the expected error class to observe before A.2 is TS/typecheck failures in `src/lib/format.ts` (`FormatDateLocale` / `Record<FormatDateLocale,...>` missing `de-DE`), `src/lib/legal-urls.ts` (`Record<SupportedLocale,...>` missing `de-DE`), and `src/app/settings/language.tsx` / i18n typed key path for `settingsLanguage:de-DE`.
  - **RED command(s)**: `pnpm test:i18n-detector && pnpm test:detector-regional && pnpm test:i18n-init && pnpm test:format && pnpm test:legal-links` (expect fail because runtime wiring/types/URL/date maps do not yet support `de-DE`).
  - **Rollback boundary**: Revert only Slice A harness-contract edits; no production behavior changed yet.

- [x] A.2 (GREEN) Wire `de-DE` and make exhaustively-typed consumers type-complete
  - **Slice**: A (PR 1)
  - **Depends on**: A.1
  - **Files**: `src/i18n/detector.ts`, `src/i18n/config.ts`, `src/i18n/stores/useLocaleStore.ts`, `src/i18n/storage/localeSecureStore.ts`, `src/app/settings/language.tsx`, `src/lib/format.ts`, `src/lib/legal-urls.ts`, `src/i18n/locales/en/settingsLanguage.json` (minimal typed-key unblock only), `src/i18n/locales/es-419/settingsLanguage.json` (minimal typed-key unblock only)
  - **Implementation**:
    - `src/i18n/detector.ts`: extend `SupportedLocale`, `SUPPORTED_LOCALES` (append `de-DE` after `it-IT`), and add `case 'de': return 'de-DE'`; keep unknown/empty -> `en` and existing mappings unchanged.
    - `src/i18n/config.ts`: import 18 `de-DE` namespace JSON files, add `de-DE` to supported locales/resources/fallback map (`de-DE: ['en']`), keep namespace set uniform (18).
    - `src/i18n/stores/useLocaleStore.ts`: extend `LocaleOverride` union with `'de-DE'`; keep initial fallback behavior unchanged.
    - `src/i18n/storage/localeSecureStore.ts`: add `'de-DE'` to allow-list.
    - `src/app/settings/language.tsx`: add `settingsLanguage:de-DE` option after `it-IT` (10 options total, fixed order).
    - `src/lib/format.ts`: add `'de-DE'` to `FormatDateLocale` and add `de-DE` entries to month/weekday/connector/relative-day records with correct German strings/formats (no currency/format logic changes beyond locale-key completeness).
    - `src/lib/legal-urls.ts`: add exhaustive `de-DE` privacy/terms entries using own GitHub Pages paths (`https://javaPhpMyAdmin.github.io/ticketify/legal/de-DE/privacy/` and `.../terms/`), not `en` fallback.
    - Minimal typed-key unblock for picker/typecheck: add `"de-DE": "Deutsch"` to `src/i18n/locales/en/settingsLanguage.json` and `src/i18n/locales/es-419/settingsLanguage.json` only as required for typed key resolution/typecheck; full remaining label cascade remains Slice B.
    - Do not add unrelated locale catalog content outside the minimum required for A gates.
  - **GREEN command(s)**: `pnpm test:i18n-detector && pnpm test:detector-regional && pnpm test:i18n-init && pnpm test:format && pnpm test:legal-links`
  - **Rollback boundary**: Revert A.2 wiring + typed-consumer adaptations together with A.1 contract changes; leaves repo at pre-de-DE behavior.

- [x] A.3 (GREEN) Slice A gate verification
  - **Slice**: A (PR 1)
  - **Depends on**: A.2
  - **Files**: no new files (verification only; fix only files touched in A if a gate fails)
  - **Verification**:
    - Run typecheck (must be green; this is the gate that was previously blocked by exhaustive consumers).
    - Run targeted i18n/format/legal-links tests touched by Slice A.
    - Run `pnpm test` (preferred strict-TDD confidence for the widened slice) or at minimum all tests touched by A if suite isolation is required.
  - **GREEN command(s)**: `pnpm typecheck && pnpm test:i18n-detector && pnpm test:detector-regional && pnpm test:i18n-init && pnpm test:format && pnpm test:legal-links`
  - **Rollback boundary**: If gate fails, revert A slice as one unit (no partial de-DE wiring/type-consumer patch).

## Phase 2 / Slice B: Full de-DE Catalog + Legal Draft + Mirrors + Label Cascade (PR 2)

- [x] B.1 (RED) Extend catalog/legal harness contracts for de-DE counts, labels, and mirrors
  - **Slice**: B (PR 2)
  - **Depends on**: A.3
  - **Files**: `scripts/test-i18n-catalog-parity.mjs`, `scripts/test-legal-content.mjs`, `scripts/generate-legal-markdown.mjs`
  - **RED (tests first)**:
    - Update `scripts/test-i18n-catalog-parity.mjs`: add `de-DE` to full/shipped locale expectations; pin expanded-flatten totals (`en/es-419/pt-BR=975`, `fr-FR/it-IT=977`, `de-DE=977`, `pt-PT=360`, `es-ES=130`, `es-AR=75`); assert `settingsLanguage.de-DE` label exists in catalogs that physically own it and resolves in every locale; assert `es-AR/settingsLanguage.json` remains `{}`; assert only new leaf in existing catalogs is `settingsLanguage.de-DE` and no pre-existing leaf value/SHA pin changes.
    - Keep the A-owned minimal `en/es-419` `settingsLanguage.de-DE = "Deutsch"` label as baseline; B.1/B.3 must complete/verify the remaining locale label cascade without changing that value.
    - Update `scripts/test-legal-content.mjs` to expect 8 locales / 16 mirrors behavior including de-DE draft deck (`draftNotice` on privacy+terms), draft-status consistency, and section parity coverage.
    - Update `scripts/generate-legal-markdown.mjs` `MIRROR_LOCALES` to include `de-DE` (after `it-IT`) so mirror generation is deterministic for the new locale.
  - **RED command(s)**: `pnpm test:i18n-catalog-parity && pnpm test:legal-content` (expect fail because de-DE catalog/mirrors/labels are not present yet).
  - **Rollback boundary**: Revert B.1 harness/generator contract changes only if B data is not landed.

- [x] B.2 (GREEN) Add full `de-DE` catalog (18 namespaces) with formal `Sie` and legal draft
  - **Slice**: B (PR 2)
  - **Depends on**: B.1
  - **Files**: `src/i18n/locales/de-DE/common.json`, `src/i18n/locales/de-DE/tabs.json`, `src/i18n/locales/de-DE/settingsLanguage.json`, `src/i18n/locales/de-DE/auth.json`, `src/i18n/locales/de-DE/settings.json`, `src/i18n/locales/de-DE/tickets.json`, `src/i18n/locales/de-DE/receipts.json`, `src/i18n/locales/de-DE/household.json`, `src/i18n/locales/de-DE/analytics.json`, `src/i18n/locales/de-DE/errors.json`, `src/i18n/locales/de-DE/a11y.json`, `src/i18n/locales/de-DE/currency.json`, `src/i18n/locales/de-DE/date.json`, `src/i18n/locales/de-DE/pro.json`, `src/i18n/locales/de-DE/legal.json`, `src/i18n/locales/de-DE/onboarding.json`, `src/i18n/locales/de-DE/bootSplash.json`, `src/i18n/locales/de-DE/categories.json`
  - **Implementation**:
    - Create all 18 namespace files with full key parity against `en`.
    - Use formal `Sie/Ihr/Ihre/Ihren/Ihnen` consistently; no `du/dein/dir/dich/euch`.
    - Keep brands and `{{...}}` interpolations intact; preserve key names/structure.
    - `legal.json` must include `draftNotice` for both `privacy` and `terms` (draft deck, 75 expanded leaves) and keep section coverage aligned with other full locales.
    - `settingsLanguage.json` must include `de-DE: "Deutsch"` (and existing locale labels preserved).
  - **GREEN command(s)**: `pnpm test:i18n-catalog-parity` (catalog portion moves toward green; legal mirror assertions may still fail until B.4).
  - **Rollback boundary**: Revert `src/i18n/locales/de-DE/` directory as a unit.

- [x] B.3 (GREEN) Apply remaining `settingsLanguage` label cascade without changing existing leaf values
  - **Slice**: B (PR 2)
  - **Depends on**: B.2
  - **Files**: `src/i18n/locales/pt-BR/settingsLanguage.json`, `src/i18n/locales/fr-FR/settingsLanguage.json`, `src/i18n/locales/it-IT/settingsLanguage.json`, `src/i18n/locales/es-ES/settingsLanguage.json`, `src/i18n/locales/pt-PT/settingsLanguage.json`, `src/i18n/locales/es-AR/settingsLanguage.json` (verify unchanged `{}`), `src/i18n/locales/en/settingsLanguage.json` (verify A baseline only), `src/i18n/locales/es-419/settingsLanguage.json` (verify A baseline only)
  - **Implementation**:
    - Add only `"de-DE": "Deutsch"` to remaining existing catalogs that physically own `settingsLanguage` keys (`pt-BR`, `fr-FR`, `it-IT`, `es-ES`, `pt-PT`).
    - Keep `en` and `es-419` `de-DE` labels as already set in Slice A (no value change).
    - Keep `src/i18n/locales/es-AR/settingsLanguage.json` as `{}` (inherits via `es-419`).
    - Do not alter any other pre-existing leaf value and do not alter SHA-pinned values.
  - **GREEN command(s)**: `pnpm test:i18n-catalog-parity`
  - **Rollback boundary**: Revert only the remaining `settingsLanguage` label-key edits across existing locales (preserve A baseline if A is already merged).

- [x] B.4 (GREEN) Generate de-DE legal mirrors and satisfy legal-content harness
  - **Slice**: B (PR 2)
  - **Depends on**: B.3
  - **Files**: `docs/legal/de-DE/privacy.md`, `docs/legal/de-DE/terms.md` (generated), `scripts/generate-legal-markdown.mjs` (already updated in B.1)
  - **Implementation**:
    - Regenerate legal mirrors with `node scripts/generate-legal-markdown.mjs` so `docs/legal/de-DE/privacy.md` and `docs/legal/de-DE/terms.md` are created from resolved de-DE catalog.
    - Confirm mirrors contain DRAFT banner/notice consistent with `de-DE` legal catalog and deterministic formatting.
  - **GREEN command(s)**: `node scripts/generate-legal-markdown.mjs && pnpm test:legal-content && pnpm test:i18n-catalog-parity`
  - **Rollback boundary**: Revert generated `docs/legal/de-DE/` mirrors (and generator locale-list change if B slice is rolled back).

- [x] B.5 (GREEN) Slice B gate verification
  - **Slice**: B (PR 2)
  - **Depends on**: B.4
  - **Files**: no new files (verification only; fix only files touched in B if a gate fails)
  - **Verification**:
    - Run full suite to confirm no regressions from catalog/mirror volume.
    - Run typecheck.
    - Record that PR #237 was open (head `51b1e4a`) and its fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification); visual German long-string/review-title smoke not executed (release/sign-off gate), with no review-title UI code changed and no unrelated copy changes.
  - **GREEN command(s)**: `pnpm test && pnpm typecheck`
  - **Rollback boundary**: Revert entire Slice B as one unit (catalog + labels + mirrors + harness contract) if gate fails.

## Phase 3 / Slice C: Release / Docs Polish + Final Verification (PR 3)

- [x] C.1 (RED) Extend legal-release harness for de-DE draft gate coverage
  - **Slice**: C (PR 3)
  - **Depends on**: B.5
  - **Files**: `scripts/test-legal-release.mjs` (and `scripts/test-legal-links.mjs` only if a gap remains; URL wiring itself is owned by Slice A)
  - **RED (tests first)**:
    - Update `scripts/test-legal-release.mjs` shipped locale list to include `de-DE` so release gate evaluates the new draft locale.
    - Do not duplicate A-owned legal URL wiring. If `scripts/test-legal-links.mjs` was already updated in Slice A, treat it as verification-only here.
    - Typecheck-only RED gate is not expected in C (A owns type-complete wiring). If a type error appears, fix only C-scope files and record the cause.
  - **RED command(s)**: `pnpm test:legal-release` (expect fail/non-pass contract change before harness update is satisfied by release-gate expectations).
  - **Note**: moved into PR2 review remediation (harness blocked release gate omitted de-DE; fixed in PR2 branch).
  - **Rollback boundary**: Revert C.1 harness edits only.

- [x] C.2 (GREEN) Finalize release/docs polish (no duplicate de-DE URL wiring)
  - **Slice**: C (PR 3)
  - **Depends on**: C.1
  - **Files**: `openspec/config.yaml` (if locale context/docs polish requires mention), `scripts/generate-legal-markdown.mjs` (only if no-op polish/alignment needed), `docs/legal/de-DE/privacy.md`, `docs/legal/de-DE/terms.md` (verify/no-op regen only), `src/lib/legal-urls.ts` (verify only; A-owned)
  - **Implementation**:
    - Verify `src/lib/legal-urls.ts` already contains exhaustive de-DE own GitHub Pages URLs from Slice A; do not rewire unless verification exposes a real gap.
    - Ensure generator/legal docs remain deterministic (regen produces no diff for de-DE mirrors).
    - Update `openspec/config.yaml` locale context only if still missing de-DE mention (docs polish; no runtime behavior change).
  - **GREEN command(s)**: `pnpm test:legal-links && node scripts/generate-legal-markdown.mjs`
  - **Rollback boundary**: Revert C-scope docs/config polish only; do not roll back A-owned URL wiring as part of C.

- [x] C.3 (GREEN) Final verification and release-draft gate confirmation
  - **Slice**: C (PR 3)
  - **Depends on**: C.2
  - **Files**: no new files (verification only; fix only files touched in C if a gate fails)
  - **Verification**:
    - Run full test suite and typecheck.
    - Confirm legal release gate is blocked while de-DE draftNotice exists (`test:legal-release` fails as release blocker by design) and that default `pnpm test` remains green.
    - Confirm de-DE URLs are present and owned by Slice A (C verifies, does not duplicate wiring).
    - Confirm no pre-existing leaf values/SHA pins changed except allowed `settingsLanguage.de-DE` label additions.
    - Confirm PR #237 was open (head `51b1e4a`) and not present in the de-DE baselines (`85f8a08` original, `12f742a` final verification) is noted in verification evidence; no review-title UI code was changed by this change; visual smoke recorded as an unexecuted release/sign-off gate.
  - **GREEN command(s)**: `pnpm test && pnpm typecheck && node scripts/generate-legal-markdown.mjs && pnpm test:legal-release` (expected: first three pass; `test:legal-release` exits non-zero while draftNotice remains, which is the expected release-blocked state to record)
  - **Rollback boundary**: Revert Slice C only; if unresolved, revert C then B then A in reverse stack order.

## Work-Unit / Commit Boundaries (for apply phase)

- **WU-A / PR 1**: A.1-A.3 together. Start: harness expects de-DE but runtime/typed consumers not wired. End: detector/config/store/storage/picker + format/legal-url typed consumers + minimal en/es-419 typed label key green; `pnpm typecheck` green. Verification: `pnpm typecheck && pnpm test:i18n-detector && pnpm test:detector-regional && pnpm test:i18n-init && pnpm test:format && pnpm test:legal-links`.
- **WU-B / PR 2**: B.1-B.5 together. Start: de-DE runtime wiring/type baseline exists but full catalog/mirrors/remaining labels missing. End: full de-DE catalog + complete label cascade + 16 mirrors green. Verification: `pnpm test && pnpm typecheck`.
- **WU-C / PR 3**: C.1-C.3 together. Start: de-DE content/URLs exist but release harness/docs polish/final verification incomplete. End: release/docs polished; A-owned URLs verified (not rewired); release gate correctly blocked by draftNotice. Verification: `pnpm test && pnpm typecheck && pnpm test:legal-links && pnpm test:legal-release` (blocked expected).

## Out of Scope / Guardrails

- No `de-AT` / `de-CH` locale variants.
- No currency/format logic changes (only locale-key completeness in existing format maps/records).
- No new packages, migrations, or backend work.
- No pre-existing leaf value or SHA pin changes in existing locales.
- No PR creation, commit, push, or production code edits during this tasks phase.
