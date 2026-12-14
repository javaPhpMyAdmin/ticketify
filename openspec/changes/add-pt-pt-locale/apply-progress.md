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
