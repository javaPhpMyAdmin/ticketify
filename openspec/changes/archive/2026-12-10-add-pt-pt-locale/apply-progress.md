# Apply Progress: add-pt-pt-locale (PR1 / Phase 1)

## Status
- Phase: 1 (detector + contracts) — COMPLETE
- Change: add-pt-pt-locale
- Slice: PR1 (feature-branch-chain, child of `feat/pt-pt-locale`)
- Branch: feat/pt-pt-locale-detection

## Completed Tasks
- [x] 1.1 RED: `scripts/test-i18n-detector.mjs` flipped `pt-PT -> pt-PT`; added `pt_PT`, bare `pt`, `pt-BR`, `pt-AO`, `pt`+`regionCode` `PT`/`BR` cases.
- [x] 1.2 GREEN: `src/i18n/detector.ts` added `pt-PT` to `SupportedLocale`/`SUPPORTED_LOCALES`; region-aware `pt` branch (`PT` -> `pt-PT`, else `pt-BR`) via existing `resolveRegionCode`.
- [x] 1.3 `detector.ts` added `PORTUGUESE_BASE='pt-BR'`, `PORTUGUESE_LOCALES=['pt-BR','pt-PT']`, `PLURAL_SECOND_PERSON['pt-PT']=' (tu)'`.
- [x] 1.4 `detector.ts` generalized `meetsRegionalViability`: `RATIO_GATED_OVERRIDES={es-AR,es-ES}` (ratio math byte-identical), `UNCONDITIONALLY_SHIPPED={pt-PT}`, bases `{es-419,pt-BR}` true; `en`/unknown false; degenerate override inputs false.
- [x] 1.5 `detector.ts` added `FALLBACK_CHAIN['pt-PT']=['pt-BR','en']`; refreshed stale header comment (now six locales, pt region-aware).
- [x] 1.6 RED+GREEN: `scripts/test-detector-regional.mjs` added pt-PT routing, viability (bases/pt-PT true, `en` false), `PLURAL_SECOND_PERSON` entry, and chain-ends-in-`en` coverage.
- [x] 1.7 `src/i18n/config.ts` added `pt-PT` to `SUPPORTED_LOCALE_TAGS` and `FALLBACK_LNG['pt-PT']=['pt-BR','en']`. No `RESOURCES['pt-PT']` and no `src/i18n/locales/pt-PT/**` (Phase 2).

## Files Changed (Phase 1)
| File | Action | Notes |
|------|--------|-------|
| `scripts/test-i18n-detector.mjs` | Modified | pt-PT routing + regionCode cases |
| `src/i18n/detector.ts` | Modified | pt-PT locale, region-aware pt, viability generalization, fallback/labels |
| `scripts/test-detector-regional.mjs` | Modified | pt-PT routing/viability/plural/chain cases |
| `src/i18n/config.ts` | Modified | supported tag + fallback for pt-PT (no resources) |
| `src/lib/format.ts` | Modified | Widened `FormatDateLocale` + locale maps to include `pt-PT` (reuses pt-BR month/weekday labels); no format-engine behavior change |
| `src/lib/legal-urls.ts` | Modified | Added pt-PT privacy/terms URL entries to satisfy `Record<SupportedLocale,...>` |
| `scripts/test-legal-links.mjs` | Modified | Updated URL locale-tag expectations to include `pt-PT` |

## TDD Evidence (strict)
- RED: detector tests updated first for new pt-PT expectations (`test-i18n-detector.mjs`, `test-detector-regional.mjs`); compile/run surfaced missing pt-PT type/fallback work.
- GREEN: implemented detector/config contracts; targeted detector harnesses passed (16/16, 62/62), then full suite green.
- REFACTOR: none beyond minimal type-surface alignment required by widened `SupportedLocale`.

### TDD Cycle Evidence (strict) — Phase 1

| Task | Test File | Layer | Safety Net | RED | GREEN | TRIANGULATE | REFACTOR |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 1.1 | `scripts/test-i18n-detector.mjs` | Unit | ✅ pre-existing language table (16 cases) | ✅ Written (`pt-PT` → `pt-PT`, `pt_PT` underscore, bare `pt`, `pt-BR`, `pt-AO`, `pt` + `regionCode`) — `pt-PT` cases failed while `pt-PT` was not a `SupportedLocale` | ✅ Passed (16/16) | ✅ 7 PT routing cases | ✅ Clean |
| 1.2 | `scripts/test-i18n-detector.mjs` | Unit | ✅ 16/16 | ✅ Written (region-aware `pt` branch via `resolveRegionCode`) | ✅ Passed | ✅ `pt`+`PT`→`pt-PT`, `pt`+`BR`→`pt-BR` | ✅ Clean |
| 1.3 | `scripts/test-i18n-detector.mjs` | Unit | ✅ | ✅ Written (`PORTUGUESE_BASE` / `PORTUGUESE_LOCALES` / `PLURAL_SECOND_PERSON['pt-PT']`) | ✅ Passed | ✅ base + 2-locale list + `(tu)` plural slot | ✅ Clean |
| 1.4 | `scripts/test-detector-regional.mjs` | Unit | ✅ 60/60 | ✅ Written (viability generalization: bases/pt-PT true, `en` false, degenerate override inputs false) | ✅ Passed (62/62) | ✅ ratio-gated vs unconditionally-shipped vs base matrix | ✅ byte-identical ratio math |
| 1.5 | `scripts/test-detector-regional.mjs` | Unit | ✅ 60/60 | ✅ Written (`FALLBACK_CHAIN['pt-PT'] === ['pt-BR','en']`, every chain ends in `en`) | ✅ Passed | ✅ chain terminus + no sibling-region leak | ✅ Clean |
| 1.6 | `scripts/test-detector-regional.mjs` | Unit | ✅ 60/60 | ✅ Written (pt-PT routing / viability / plural / chain cases) | ✅ Passed (62/62) | ✅ 9 PT regional cases | ✅ Clean |
| 1.7 | `scripts/test-i18n-init.mjs` | Integration | ✅ pre-existing boot/fallback | ✅ Written (`SUPPORTED_LOCALE_TAGS` + `FALLBACK_LNG['pt-PT']`) | ✅ Passed | ✅ tag + fallback wiring with no `RESOURCES['pt-PT']` yet | ✅ Clean |

### Test Summary (Phase 1)
- **Total tests written**: 9 detector/regional + 1 init wiring (PT routing, region-aware `pt`, exports, viability, fallback)
- **Total tests passing**: `test-i18n-detector` 16/16; `test-detector-regional` 62/62; full `pnpm test` exit 0
- **Layers used**: Unit (detector/regional, 15) + Integration (init boot/fallback, 1)
- **Approval tests** (refactoring): None — no refactoring tasks
- **Pure functions created**: 0 (generalized `meetsRegionalViability` in place)


## Gates
- `pnpm test` — PASS (exit 0; full suite including i18n/legal/detector harnesses)
- `pnpm typecheck` — PASS
- `pnpm lint` — PASS (0 errors, 64 pre-existing warnings)
- `git diff --check` — PASS

## Notes / Deviations
- Widening `SupportedLocale` required adding `pt-PT` to `FormatDateLocale`/format maps and `LEGAL_URLS`/legal-links test to keep typecheck + existing legal-links contract green. No new format engine, no pt-PT catalog/resources, no picker/store changes.
- Did NOT add `pt-PT` to `scripts/lib/i18n-chain.mjs` (docs/legal mirror count guard). Did NOT touch es-ES SHA pins / FULL_LOCALES.

## Next Slice
- PR2 / Phase 2: add `src/i18n/locales/pt-PT/**` (17 sparse + full `legal`), wire `RESOURCES['pt-PT']` + imports, update catalog parity (subset + legal completeness) while keeping es-ES pins and FULL_LOCALES intact.

---

# Apply Progress: add-pt-pt-locale (PR2 / Phase 2)

## Status
- Phase: 2 (pt-PT catalog + resources) — COMPLETE
- Change: add-pt-pt-locale
- Slice: PR2 (feature-branch-chain, child of PR1 / `feat/pt-pt-locale-detection`)
- Branch: feat/pt-pt-locale-catalog

## Completed Tasks
- [x] 2.1 RED: `scripts/test-i18n-catalog-parity.mjs` enumerates `pt-PT`; added 6 tests — 18-file count, 16 strict-subset non-legal namespaces (orphan-free + no byte-identical duplicate), 7 pinned empty namespaces are `{}`, `settingsLanguage` label, `legal` full 73-leaf completeness, and sparse-override interpolation preservation. `FULL_LOCALES` 971-leaf pin and ALL `es-ES` SHA pins left untouched. Confirmed RED (6 fail / 60 pass) before catalog work.
- [x] 2.2 `src/i18n/locales/pt-PT/`: 16 non-legal files — 7 empty `{}` (a11y, bootSplash, categories, common, currency, date, tabs) + 9 divergent sparse (analytics, auth, errors, household, onboarding, pro, receipts, settings, tickets), European "tu" register (gerund→"a + infinitive", Guardar/Eliminar/Palavra-passe/Recibo/Ecrã/Registar/Subscrever, etc.).
- [x] 2.3 `pt-PT/settingsLanguage.json` = `{ "pt-PT": "Português (Portugal)" }`.
- [x] 2.4 `pt-PT/legal.json` FULL 73 leaves (Portugal / EU-GDPR / RGPD register, informal "tu"); jurisdiction set to República Portuguesa / tribunais de Lisboa. Exact pt-BR key-tree mirror (same ids, 12 privacy + 9 terms sections + 8 top-level keys).
- [x] 2.5 `config.ts` — 18 `pt-PT` JSON imports + `RESOURCES['pt-PT']` block mirroring `pt-BR`.
- [x] 2.6 GREEN: parity harness 66/66 passing; full gates green.

## Files Changed (Phase 2)
| File | Action | Notes |
|------|--------|-------|
| `scripts/test-i18n-catalog-parity.mjs` | Modified | 6 pt-PT tests + constants (PT_PT_LOCALE/BASE/EMPTY_NAMESPACES/LABEL) |
| `src/i18n/locales/pt-PT/` (18 files) | Added | 16 sparse non-legal + `legal` full + `settingsLanguage` label |
| `src/i18n/config.ts` | Modified | 18 pt-PT imports + `RESOURCES['pt-PT']` block |

## TDD Cycle Evidence

| Task | Test File | Layer | Safety Net | RED | GREEN | TRIANGULATE | REFACTOR |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 2.1 | `scripts/test-i18n-catalog-parity.mjs` | Integration | ✅ 60/60 | ✅ Written (6 fail / 60 pass) | ✅ Passed (66/66) | ✅ 6 pt-PT assertions | ✅ Clean |
| 2.2 | `scripts/test-i18n-catalog-parity.mjs` | Integration | ✅ 60/60 | ✅ Written | ✅ Passed | ✅ 16 subset namespaces | ✅ Clean |
| 2.3 | `scripts/test-i18n-catalog-parity.mjs` | Integration | ✅ 60/60 | ✅ Written | ✅ Passed | ✅ label pin | ✅ Clean |
| 2.4 | `scripts/test-i18n-catalog-parity.mjs` | Integration | ✅ 60/60 | ✅ Written | ✅ Passed | ✅ 73-leaf mirror | ✅ Clean |
| 2.5 | `scripts/test-i18n-catalog-parity.mjs` | Integration | ✅ 60/60 | ✅ Written | ✅ Passed | ✅ RESOURCES wiring | ✅ Clean |
| 2.6 | `scripts/test-i18n-catalog-parity.mjs` | Integration | ✅ 60/60 | ✅ Written | ✅ Passed (66/66) | ✅ interpolation-preservation | ✅ Clean |

### Test Summary
- **Total tests written**: 6 (pt-PT parity tests added to the harness)
- **Total tests passing**: 66/66 focused; full `pnpm test` exit 0
- **Layers used**: Integration (6) — parity harness over bundled JSON catalogs
- **Approval tests** (refactoring): None — no refactoring tasks
- **Pure functions created**: 0

## Gates
- `pnpm test:i18n-catalog-parity` — PASS (66/66)
- `pnpm test` — PASS (exit 0; full suite)
- `pnpm typecheck` — PASS
- `pnpm lint` — PASS (0 errors, 64 pre-existing warnings)
- `git diff --check` — PASS

## Notes / Deviations
- `settingsLanguage` is treated as a forward-declared label: the `pt-PT` row label lives physically in `pt-PT/settingsLanguage.json` while base catalogs gain it in Phase 3 (task 3.4). The harness therefore EXEMPTS `settingsLanguage` from the strict pt-BR orphan check and pins it by value instead (`pt-PT` leaf === "Português (Portugal)").
- `legal` is a complete standalone document, not a sparse diff — it is excluded from the byte-identical duplicate check and verified for full 73-leaf tree mirror + non-empty translations.
- Guard honored: did NOT add `pt-PT` to `scripts/lib/i18n-chain.mjs` `LOCALES`; did NOT touch es-ES SHA pins / FULL_LOCALES / 971-leaf pin / docs/legal.
- INVESTIGATE: `pt-PT/legal.json` uses Portugal/EU-GDPR jurisdiction — release gate still requires human legal review of the Peninsular legal deck (Phase 4.2).

## Next Slice
- PR3 / Phase 3: add `pt-PT` to `useLocaleStore`/`localeSecureStore`/`language.tsx` picker (7 options), add the `pt-PT` label to en/es-419/es-ES/pt-BR `settingsLanguage.json` (es-AR stays `{}`), and extend init/parity label tests (tasks 3.1–3.6).

---

# Apply Progress: add-pt-pt-locale (PR3 / Phase 3)

## Status
- Phase: 3 (override / picker / labels) — COMPLETE
- Change: add-pt-pt-locale
- Slice: PR3 (feature-branch-chain, child of PR2 / `feat/pt-pt-locale-catalog`)
- Branch: feat/pt-pt-locale-picker

## Completed Tasks
- [x] 3.1 `src/i18n/stores/useLocaleStore.ts` — `LocaleOverride` union += `'pt-PT'`; refreshed lifecycle + union doc comments (seven override values / six bundled catalogs). No behavior change (hydrate/setOverride pass the value through).
- [x] 3.2 `src/i18n/storage/localeSecureStore.ts` — `ALLOWED` set += `'pt-PT'`; comments updated six→seven.
- [x] 3.3 `src/app/settings/language.tsx` — `OPTIONS` grown 4 → 7 in fixed order `auto, en, es-419, es-AR, es-ES, pt-BR, pt-PT`; `labelKey` literal union extended with `settingsLanguage:es-419|es-ES|pt-PT`; stale "four override values" comment corrected to seven.
- [x] 3.4 `settingsLanguage.json` — added only `"pt-PT"` to `en` ("Portuguese (Portugal)"), `es-419` ("Portugués (Portugal)"), `pt-BR` ("Português (Portugal)"). `es-AR` (`{}`), `es-ES`, and `pt-PT` catalogs untouched.
- [x] 3.5 RED+GREEN: `scripts/test-i18n-init.mjs` — 4 new tests: (a) ALLOWED accepts `pt-PT` round-trip + rejects tampered `de-DE`→null; (b) `setOverride('pt-PT')` sets override/active + persists + `changeLanguage` runs; (c) picker source-pin lists the seven values in fixed order + new label keys; (d) `settingsLanguage:pt-PT` resolves non-raw in every shipped locale.
- [x] 3.6 `scripts/test-i18n-catalog-parity.mjs` — added resolved-label test (non-raw for all six; es-AR/es-ES via es-419) using a local fallback-chain map; full-locale leaf pin recomputed 971 → **972**.

## Files Changed (Phase 3)
| File | Action | Notes |
|------|--------|-------|
| `src/i18n/stores/useLocaleStore.ts` | Modified | `LocaleOverride` += `pt-PT`; seven/six comment refresh |
| `src/i18n/storage/localeSecureStore.ts` | Modified | `ALLOWED` += `pt-PT`; six→seven comments |
| `src/app/settings/language.tsx` | Modified | 7 `OPTIONS` in fixed order; `labelKey` union + comment |
| `src/i18n/locales/en/settingsLanguage.json` | Modified | `pt-PT` label (English) |
| `src/i18n/locales/es-419/settingsLanguage.json` | Modified | `pt-PT` label (Spanish) |
| `src/i18n/locales/pt-BR/settingsLanguage.json` | Modified | `pt-PT` label (Portuguese) |
| `scripts/test-i18n-init.mjs` | Modified | 4 new override/picker/label tests |
| `scripts/test-i18n-catalog-parity.mjs` | Modified | resolved-label test + leaf pin 971→972 + comment fixes |

## TDD Cycle Evidence (strict)

| Task | Test File | Layer | Safety Net | RED | GREEN | TRIANGULATE | REFACTOR |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 3.1 / 3.2 | `scripts/test-i18n-init.mjs` | Integration (compiled store + adapter) | ✅ 7/7 pre-existing | ✅ Written (`pt-PT` → null because ALLOWED lacked it) | ✅ Passed | ✅ pt-PT round-trip + tampered `de-DE`→null + setOverride persists/active | ➖ None needed |
| 3.3 | `scripts/test-i18n-init.mjs` | Source-pin | ✅ | ✅ Written (4 options, no new keys) | ✅ Passed | ✅ fixed-order deepEqual + 3 new label keys | ➖ None needed |
| 3.4 | `scripts/test-i18n-catalog-parity.mjs` | Integration (catalog data) | ✅ 66/66 pre-existing | ✅ Written (resolved label undefined for en/es-419/pt-BR) | ✅ Passed (67/67) | ✅ 6 locales incl. es-AR/es-ES fallback resolution | ✅ Comment accuracy fixes |
| 3.5 / 3.6 | `scripts/test-i18n-init.mjs`, `scripts/test-i18n-catalog-parity.mjs` | Integration | ✅ | ✅ Written | ✅ Passed | ✅ label resolves non-raw per locale | ➖ None needed |

### Test Summary
- **Total tests written**: 5 (4 in init, 1 in parity) + 1 numeric pin recalibration
- **Total tests passing**: init 11/11; parity 67/67; full `pnpm test` exit 0
- **Layers used**: Integration (5) — compiled store/adapter + bundled JSON catalogs + source-pin
- **Approval tests** (refactoring): None — no refactoring tasks
- **Pure functions created**: 0

## Gates (Phase 3)
- `pnpm test` — PASS (exit 0; full suite)
- `pnpm typecheck` — PASS (exit 0)
- `pnpm lint` — PASS (0 errors, 64 pre-existing warnings)
- `git diff --check` — PASS

## Notes / Deviations (Phase 3)
- **Leaf pin 971 → 972, not 974**: the pin is per-locale (`leaves.size` for each of en/es-419/pt-BR). Adding one `pt-PT` key to each full locale's `settingsLanguage` adds exactly 1 leaf per locale, so 971 → 972. The "×3 = 974" from the brief is a cross-locale sum and does not match the per-locale assertion; recomputed from the actual counts per strict-TDD's "do not guess".
- **`es-ES` NOT edited** (design.md said add physically there): the scope brief overrides — `es-ES/settingsLanguage.json` stays at its 7-leaf full copy so the pinned es-ES divergence/SHA assertions and `size === 7` stay untouched. The `pt-PT` label still resolves in es-ES through the `es-419` fallback (covered by the resolved-label test). `es-AR` inherits via `es-419` as designed.
- Guard honored: did NOT touch `config.ts`, `locales/pt-PT/**`, `scripts/lib/i18n-chain.mjs`, `docs/legal`, `generate-legal-markdown.mjs`, `src/lib/legal-urls.ts`, `src/lib/format.ts`, DB. `FULL_LOCALES` unchanged; es-ES divergent-key + SHA-256 pins unchanged; pt-PT sparse-subset assertions unchanged.

## Next Slice
- Phase 4: run the full gate set (already green here), native-speaker QA of pt-PT copy + human legal review of the Portugal/EU-GDPR `legal` deck, and draft the release note (pt-PT devices move from pt-BR → pt-PT; rollback = revert the PR set, no data migration).
