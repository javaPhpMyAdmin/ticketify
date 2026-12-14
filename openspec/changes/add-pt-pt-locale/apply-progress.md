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
