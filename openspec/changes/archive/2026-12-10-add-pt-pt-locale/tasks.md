# Tasks: Add pt-PT Locale

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~480–650 (catalog `legal` + tests dominate) |
| 400-line budget risk | High |
| 800-line budget risk | Medium |
| Chained PRs recommended | Yes |
| Delivery strategy | auto-chain (auto-forecast) |

```text
Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: feature-branch-chain
400-line budget risk: High
800-line budget risk: Medium
```

**Suggested split (feature-branch-chain):** a `feat/pt-pt-locale` tracker accumulates the change; child PRs target the tracker/previous PR branch and only the tracker merges to `main`. PR 1 = detector contracts + detector/regional tests + config tags/fallback (pt-PT still renders pt-BR via fallback). PR 2 = pt-PT catalog (17 sparse + full `legal`) + RESOURCES + parity subset/legal. PR 3 = store/secure-store/picker/labels (7-option picker: es-419, es-ES, pt-PT included) + init/parity label tests.

## Phase 1: Detector & Contracts

- [x] 1.1 RED: `scripts/test-i18n-detector.mjs` flip `pt-PT→pt-PT`; add `pt_PT`, bare `pt`, `pt-BR`, `pt-AO`, `pt`+`regionCode` `PT`/`BR` cases.
- [x] 1.2 GREEN: `src/i18n/detector.ts` add `pt-PT` to `SupportedLocale`/`SUPPORTED_LOCALES`; region-aware `pt` branch (`PT`→`pt-PT`, else `pt-BR`).
- [x] 1.3 `detector.ts` add `PORTUGUESE_BASE`, `PORTUGUESE_LOCALES=['pt-BR','pt-PT']`, `PLURAL_SECOND_PERSON['pt-PT']=' (tu)'`.
- [x] 1.4 `detector.ts` generalize `meetsRegionalViability`: `RATIO_GATED_OVERRIDES={es-AR,es-ES}`, `UNCONDITIONALLY_SHIPPED={pt-PT}`, bases `{es-419,pt-BR}` true; keep es ratio math byte-identical.
- [x] 1.5 `detector.ts` add `FALLBACK_CHAIN['pt-PT']=['pt-BR','en']`; refresh the "pt-*→pt-BR" header comment.
- [x] 1.6 RED+GREEN: `scripts/test-detector-regional.mjs` add pt-PT routing, viability (bases/pt-PT true, `en` false), `PLURAL_SECOND_PERSON`, chain ends in `en`.
- [x] 1.7 `src/i18n/config.ts` add `pt-PT` to `SUPPORTED_LOCALE_TAGS` + `FALLBACK_LNG`.

## Phase 2: pt-PT Catalog + Resources

- [x] 2.1 RED: `scripts/test-i18n-catalog-parity.mjs` enumerate `pt-PT`; assert the 17 non-legal files are strict subsets of `pt-BR` (zero orphans) + `legal` full 73-leaf completeness. Keep `FULL_LOCALES` 971-leaf pin and ALL `es-ES` SHA pins untouched.
- [x] 2.2 Create `src/i18n/locales/pt-PT/`: 17 sparse non-legal JSON (`{}` for a11y, bootSplash, categories, common, currency, date, tabs; divergent leaves for analytics, auth, errors, household, onboarding, pro, receipts, settings, tickets; European "tu" register).
- [x] 2.3 Create `pt-PT/settingsLanguage.json` sparse with the `pt-PT` label ("Português (Portugal)").
- [x] 2.4 Create `pt-PT/legal.json` FULL (73 leaves, Portugal/EU-GDPR, informal "tu"), not a sparse diff of pt-BR.
- [x] 2.5 `config.ts` import the 18 `pt-PT` JSON files + add the `RESOURCES['pt-PT']` block.
- [x] 2.6 GREEN: run the parity harness; fix subset/legal drift until green.

## Phase 3: Override / Picker / Labels

- [x] 3.1 `src/i18n/stores/useLocaleStore.ts` add `pt-PT` to `LocaleOverride`.
- [x] 3.2 `src/i18n/storage/localeSecureStore.ts` add `pt-PT` to `ALLOWED`.
- [x] 3.3 `src/app/settings/language.tsx` reconcile `OPTIONS` to the spec's seven in fixed order (add `es-419`, `es-ES`, `pt-PT` after `pt-BR`); extend the `labelKey` union.
- [x] 3.4 Add the `pt-PT` label to `en`/`es-419`/`pt-BR` `settingsLanguage.json`; `es-ES` and `es-AR` are NOT edited (they resolve the label through the `es-419` fallback, preserving the pinned es-ES SHA/divergence assertions).
- [x] 3.5 RED+GREEN: `scripts/test-i18n-init.mjs` asserts pt-PT is accepted by `ALLOWED`, persists, becomes active, and the picker lists seven options including `pt-PT`.
- [x] 3.6 `scripts/test-i18n-catalog-parity.mjs` asserts the resolved `settingsLanguage:pt-PT` label is non-raw for all six locales (es-AR/es-ES via es-419); full-locale leaf pin recomputed 971 → 972.

## Phase 4: Verification, QA & Rollback

- [ ] 4.1 Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, `git diff --check`; fix failures.
- [ ] 4.2 Native-speaker QA of pt-PT divergent terms + full `legal`; record sign-off. Release gate: human legal review of Portugal/EU-GDPR `legal` (external, non-blocking).
- [ ] 4.3 Release note: pt-PT devices move pt-BR→pt-PT intentionally; `pt-BR` stays selectable. Rollback = revert the PR set; no data migration.

## Notes & Risks

- `legal` (~125 lines / 73 leaves) dominates the catalog diff; review it as a jurisdiction rewrite, not a diff.
- Guard: do NOT add `pt-PT` to `scripts/lib/i18n-chain.mjs` `LOCALES` — it drives the `docs/legal` mirror count (`test-legal-content.mjs` expects 10 mirrors) and would force out-of-scope legal-markdown regeneration.
- Picker drift: current `language.tsx` ships 4 options; the spec requires 7 — task 3.3 corrects pre-existing Spanish-regionalization drift.
