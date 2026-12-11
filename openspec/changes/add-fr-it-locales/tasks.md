# Tasks: Add French (fr-FR) and Italian (it-IT) Locales

## Review Workload Forecast

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

| Field | Value |
|-------|-------|
| Estimated changed lines | ~3,300-3,800 total (≈700 reasoning-bearing code/tests + ≈2,600-3,100 mechanical locale/legal/mirror data) |
| 800-line budget risk (user budget) | High on total diff; Low/Medium on reasoning-bearing code per slice (~180-380 code/tests lines) |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 wiring+detection+harness → PR 2 fr-FR catalog+legal+mirrors → PR 3 it-IT catalog+legal+mirrors → PR 4 legal-URLs/docs-chain/release-gate polish (or fold PR 4 into PR 1/2/3 as noted) |
| Delivery strategy | auto-forecast (user selected) |
| Chain strategy | stacked-to-main (user selected) |

### Review Budget Notes

- User review budget: **800 changed lines max before reviewer-burden stop** (overrides the skill's 400 default). Risk is evaluated against 800.
- Each full locale catalog is ~1,250 mechanical data lines (18 namespace JSON files, ~974 leaves). A single catalog PR will exceed 800 total lines.
- **Structural-review exception (recommended):** treat locale JSON catalogs, legal JSON decks, and generated `docs/legal/*` mirrors as mechanical data. Review them structurally (key-set parity, leaf counts, draft banner presence, no unintended value drift) rather than line-by-line. Reasoning-bearing code/tests stay under 800 per slice.
- **Fallback if the 800 cap is hard-total (no data exception):** split each locale into 3-4 sub-PRs by namespace group (A: auth/settings/tickets/receipts/household/analytics/errors/a11y/common/tabs; B: currency/date/pro/onboarding/bootSplash/categories/settingsLanguage; C: legal.json + generated mirrors) and land each behind a temporary parity allowlist that is removed in the locale's final wiring PR. This adds harness churn; use only if strict total-cap enforcement is required.

### Suggested Work Units

| Unit | Goal | Likely PR | Base (stacked-to-main) | Notes |
|------|------|-----------|------------------------|-------|
| 1 | Runtime wiring + detection + harness contract (no new locale data yet except label-key scaffolding where required) | PR 1 | `main` | Code/tests only; keeps reasoning review small (~250-380 lines). Must keep `pnpm test` green by using TDD + transitional expectations only where explicitly pinned. |
| 2 | `fr-FR` full catalog (18 ns) + fr legal deck + fr mirrors + fr label values | PR 2 | PR 1 branch (or `main` after PR 1 merges) | Data-heavy (~1,300-1,600). Structural review note applies. Includes fr golden values in tests. |
| 3 | `it-IT` full catalog (18 ns) + it legal deck + it mirrors + it label values | PR 3 | PR 2 branch (or `main` after PR 2 merges) | Data-heavy (~1,300-1,600). Structural review note applies. Includes it golden values in tests. |
| 4 | Release-gate script/docs wiring + final config/doc touchups | PR 4 | PR 3 branch (or `main` after PR 3 merges) | Small (~60-120 lines). Can be folded into PR 1 if preferred; kept separate for clear release-gate ownership. |

## Phase 1: Wiring + Detection + Harness Contract (TDD / logic)

> TDD: tasks 1.1-1.5 are RED→GREEN (update/extend tests first, then implement). Data-authoring not involved.

- [ ] 1.1 **(TDD-RED)** Extend detector unit tests for fr/it routing. Modify `scripts/test-i18n-detector.mjs`: add cases `fr-FR→fr-FR`, `fr-CA→fr-FR`, `fr-BE→fr-FR`, `fr→fr-FR` (bare), `it-IT→it-IT`, `it-CH→it-IT`, `it→it-IT` (bare), and keep unsupported `de-DE→en` / unknown→en. Run `node scripts/test-i18n-detector.mjs` and confirm new cases fail (RED) before code change.
- [ ] 1.2 **(TDD-GREEN)** Implement detector locale support. Modify `src/i18n/detector.ts`: extend `SupportedLocale` union and `SUPPORTED_LOCALES` with `'fr-FR' | 'it-IT'` (append after `pt-PT`); add `case 'fr': return 'fr-FR'` and `case 'it': return 'it-IT'` in `detectLocale()` (language-level, region ignored, same shape as `en`); extend `FALLBACK_CHAIN` with `fr-FR: ['en']`, `it-IT: ['en']`. Keep `resolveRegionCode`, currency map, `PLURAL_SECOND_PERSON`, viability sets, and existing mappings unchanged. Run `node scripts/test-i18n-detector.mjs` (GREEN).
- [ ] 1.3 **(TDD-RED/GREEN)** Extend regional/fallback detector tests. Modify `scripts/test-detector-regional.mjs`: add fr/it routing cases (fr-CA/fr-BE/fr_CH/bare fr; it-CH/bare it), assert `FALLBACK_CHAIN['fr-FR']` ends in `en` and `['it-IT']` ends in `en`, assert detector/init map parity still holds for fr/it entries. Run `node scripts/test-detector-regional.mjs` (RED then GREEN after 1.2).
- [ ] 1.4 **(TDD-RED/GREEN)** Update i18n chain source of truth. Modify `scripts/lib/i18n-chain.mjs`: set `LOCALES = ['en','es-419','es-AR','es-ES','pt-BR','fr-FR','it-IT']` (7; keep `pt-PT` out intentionally) and add `fr-FR: ['en']`, `it-IT: ['en']` to `FALLBACK_CHAIN`. Confirm downstream harnesses that import `LOCALES` compile/resolve; note this will make `test-legal-links.mjs`/`test-legal-content.mjs` expect fr/it entries (addressed in 1.5/3.x/4.x).
- [ ] 1.5 **(TDD-RED/GREEN)** Wire runtime config/store/selector types. Modify `src/i18n/config.ts`: add 36 JSON imports (18 namespaces × `fr-FR` + `it-IT`), extend `SUPPORTED_LOCALE_TAGS` to include `'fr-FR','it-IT'` (after `pt-PT`), extend `FALLBACK_LNG` with `fr-FR:['en']`, `it-IT:['en']`, extend `RESOURCES` with `fr-FR` and `it-IT` blocks. Modify `src/i18n/stores/useLocaleStore.ts`: widen `LocaleOverride` to include `'fr-FR' | 'it-IT'`. Modify `src/i18n/storage/localeSecureStore.ts`: add `'fr-FR'` and `'it-IT'` to `ALLOWED`. Modify `src/app/settings/language.tsx`: add `{ value:'fr-FR', labelKey:'settingsLanguage:fr-FR' }` and `{ value:'it-IT', labelKey:'settingsLanguage:it-IT' }` after `pt-PT`; extend `labelKey` union. No `types.ts` change.

## Phase 2: Harness Contract Updates (TDD / logic)

> TDD: update harness expectations before/with data scaffolding so failures point to missing catalogs, not wrong assertions.

- [ ] 2.1 **(TDD)** Update catalog parity harness for 8 locales / 974 leaves. Modify `scripts/test-i18n-catalog-parity.mjs`: set `ALL_LOCALES` to include `fr-FR`,`it-IT` (8 total as shipped? keep `pt-PT` handled via `SHIPPED_LOCALES`/`PT_PT_LOCALE` pattern) and `FULL_LOCALES=['en','es-419','pt-BR','fr-FR','it-IT']`; `SHIPPED_LOCALES` includes both; add `fr-FR`/`it-IT` to `SETTINGS_LANGUAGE_FALLBACK` (`['en']`); add expected `fr-FR`/`it-IT` label values per locale in label assertions (resolved-label map/logic); pin full-locale total leaves `972→974`; pin `es-ES` total `127→129` and `settingsLanguage` `8→10`; pin `pt-PT` `settingsLanguage` `1→3`; keep `es-AR` total `75` and `settingsLanguage` `{}`. Add assertions: fr/it are full catalogs (same key set as `en`), legal 73 leaves for fr/it, and a diff guard that the only full-catalog leaf additions vs prior baseline are `settingsLanguage.fr-FR` and `settingsLanguage.it-IT`. Keep all 46 `PENINSULAR_LEAF_VALUE_SHA256` pins unchanged.
- [ ] 2.2 **(TDD)** Update detector/init harness for 9-value picker and fr/it labels. Modify `scripts/test-i18n-init.mjs`: assert `fr-FR`/`it-IT` resources load, `changeLanguage('fr-FR'/'it-IT')` works, fallback to `en` for missing key, picker exposes 9 options in order (`auto,en,es-419,es-AR,es-ES,pt-BR,pt-PT,fr-FR,it-IT`), and labels resolve for every active locale (including es-AR via es-419, pt-PT carrying its own).
- [ ] 2.3 **(TDD)** Update legal links harness for fr/it URLs and golden values. Modify `scripts/test-legal-links.mjs`: extend `URL_LOCALE_TAGS` to include `fr-FR`,`it-IT`; add golden URLs for both docs/locales (`https://javaPhpMyAdmin.github.io/ticketify/legal/fr-FR/privacy/` etc.); flip any "fr-FR fallback to en" expectation to own URL; add fr/it golden values for `GOLDEN_SETTINGS_LEGAL`/`GOLDEN_AUTH_LEGAL` (`Langue`/`Lingua`, `Confidentialité`/`Informativa sulla privacy`, `Conditions`/`Termini e condizioni` or the agreed exact strings, `signUpLegalPrefix`, `signUpLegalAnd`); keep pt-PT→en URL assertion.
- [ ] 2.4 **(TDD)** Update legal content harness for 7 locales / 14 mirrors / draft-status consistency. Modify `scripts/test-legal-content.mjs`: align comments/expectations to 7 locales resolved through i18n-chain; keep LOCALE_TAGS sourced from `LOCALES`; change draft assertion from "NO catalog carries a draft notice" to **status consistency**: for each locale/doc, if `draftNotice` exists then mirror/header must be DRAFT and contain notice; if absent then FINAL. Add coverage that fr/it catalogs exist with 73 leaves and required section IDs. Keep cross-locale-distinct checks meaningful (fr/it must differ).
- [ ] 2.5 **(TDD)** Update legal markdown generator for 7 locales and draft-aware status. Modify `scripts/generate-legal-markdown.mjs`: extend `MIRROR_LOCALES` to `['en','es-419','es-AR','es-ES','pt-BR','fr-FR','it-IT']`; derive banner/status from leaf: when `leaf.draftNotice` present emit `> ${leaf.draftNotice}` and header containing `DRAFT status`; when absent emit no draft banner and header containing `FINAL status`. Keep deterministic output (`trimEnd()` + single trailing newline), same version constant behavior.

## Phase 3: fr-FR Catalog + Legal + Mirrors (data-authoring)

> Data-authoring (not classic red-green TDD). Mechanical translation/copy work gated by Phase 2 harnesses. Run parity/legal tests after authoring.

- [ ] 3.1 **(data)** Create `src/i18n/locales/fr-FR/` with 18 namespace JSON files: `common.json`, `tabs.json`, `settingsLanguage.json`, `auth.json`, `settings.json`, `tickets.json`, `receipts.json`, `household.json`, `analytics.json`, `errors.json`, `a11y.json`, `currency.json`, `date.json`, `pro.json`, `legal.json`, `onboarding.json`, `bootSplash.json`, `categories.json`. Full 974-leaf catalog, same key set as `en`. Use informal `tu`/`ton/ta/tes` (never `vous/votre`). No key invention/omission.
- [ ] 3.2 **(data)** Author `fr-FR/legal.json` (73 leaves) with France jurisdiction (RGPD/CNIL, Paris courts as applicable), same section ids/order as other locales, and `draftNotice` present (draft). Keep structure compatible with `LegalScreen`/generator.
- [ ] 3.3 **(data)** Add fr-FR labels to existing locale `settingsLanguage` files. Modify `src/i18n/locales/en/settingsLanguage.json`, `src/i18n/locales/es-419/settingsLanguage.json`, `src/i18n/locales/pt-BR/settingsLanguage.json`, `src/i18n/locales/es-ES/settingsLanguage.json`, `src/i18n/locales/pt-PT/settingsLanguage.json` to include `"fr-FR"` label (localized per locale). Keep `src/i18n/locales/es-AR/settingsLanguage.json` as `{}` (inherits through es-419).
- [ ] 3.4 **(data)** Generate fr-FR legal mirrors. Run `node scripts/generate-legal-markdown.mjs` to produce/update `docs/legal/fr-FR/privacy.md` and `docs/legal/fr-FR/terms.md` (DRAFT banner expected while `draftNotice` exists). Verify generated files are committed-ready and byte-stable on rerun.

## Phase 4: it-IT Catalog + Legal + Mirrors (data-authoring)

> Data-authoring (not classic red-green TDD). Mechanical translation/copy work gated by Phase 2 harnesses.

- [ ] 4.1 **(data)** Create `src/i18n/locales/it-IT/` with 18 namespace JSON files (same set as 3.1). Full 974-leaf catalog, same key set as `en`. Use informal `tu`/`tuo/tua/tuoi/tue` (never `Lei/Suo` formal). No key invention/omission.
- [ ] 4.2 **(data)** Author `it-IT/legal.json` (73 leaves) with Italy jurisdiction (Garante/privacy framing, Rome courts as applicable), same section ids/order, and `draftNotice` present (draft).
- [ ] 4.3 **(data)** Add it-IT labels to existing locale `settingsLanguage` files. Modify `src/i18n/locales/en/settingsLanguage.json`, `src/i18n/locales/es-419/settingsLanguage.json`, `src/i18n/locales/pt-BR/settingsLanguage.json`, `src/i18n/locales/es-ES/settingsLanguage.json`, `src/i18n/locales/pt-PT/settingsLanguage.json`, and `src/i18n/locales/fr-FR/settingsLanguage.json` to include `"it-IT"` label (localized per locale). Ensure `fr-FR` and `it-IT` catalogs also contain both `fr-FR` and `it-IT` labels. Keep `es-AR/settingsLanguage.json` as `{}`.
- [ ] 4.4 **(data)** Generate it-IT legal mirrors. Run `node scripts/generate-legal-markdown.mjs` to produce/update `docs/legal/it-IT/privacy.md` and `docs/legal/it-IT/terms.md` (DRAFT banner expected). Verify rerun is a no-op diff.

## Phase 5: Legal URLs, Release Gate, and Final Wiring (TDD for gate / logic)

> 5.1/5.2 are logic/TDD-light; 5.3 is data/config touch-up.

- [ ] 5.1 **(TDD)** Update legal URL map. Modify `src/lib/legal-urls.ts`: add `fr-FR` and `it-IT` entries for both `privacy` and `terms` pointing to `https://javaPhpMyAdmin.github.io/ticketify/legal/fr-FR/privacy/` etc., keep `pt-PT` pointing to `en` URLs. Run `node scripts/test-legal-links.mjs` (GREEN).
- [ ] 5.2 **(TDD)** Add release-only legal draft gate. Create `scripts/test-legal-release.mjs` (tiny node harness) that fails if any shipped legal catalog (`en,es-419,es-AR,es-ES,pt-BR,pt-PT,fr-FR,it-IT` resolved as appropriate) contains `draftNotice` for `privacy` or `terms`; passes when drafts are cleared. Wire script in `package.json` as `test:legal-release` (or `release:legal`) but **do not** add to default `pnpm test`. Document that this is a release-blocking gate.
- [ ] 5.3 **(data/config)** Update OpenSpec project context. Modify `openspec/config.yaml` context line listing locales to include `fr-FR` and `it-IT` (eight shipped locales) while preserving existing architecture notes.

## Phase 6: Verification & Release Handoff (non-CI / manual)

- [ ] 6.1 Run full automated verification (CI-equivalent): `pnpm test` and `pnpm typecheck` from `mobile/`. Expected: green. Confirm no existing `es-ES` SHA pin changed except the intended count/pin-scope updates in `scripts/test-i18n-catalog-parity.mjs`.
- [ ] 6.2 Run legal mirror stability check: `node scripts/generate-legal-markdown.mjs` then `git diff -- docs/legal` (expect no-op after generated mirrors are committed).
- [ ] 6.3 Run release gate check (expected FAIL until legal review clears drafts): `node scripts/test-legal-release.mjs`. Record result as expected pre-legal-review state.
- [ ] 6.4 **(manual, non-CI)** Native QA: on device/simulator, set device language fr-FR/fr-CA and it-IT/it-CH; verify auto-detect, picker labels, live switch, cold-start persistence, fallback to `en` for missing key simulation, and EUR default formatting for FR/IT regions. Capture evidence (screens/notes) in PR.
- [ ] 6.5 **(manual, release-blocking, non-CI)** Human legal review: native-speaker + legal reviewer sign-off for FR (RGPD/CNIL) and IT (Garante/Rome) decks. After sign-off, remove `draftNotice` from `fr-FR/legal.json` and `it-IT/legal.json`, regenerate mirrors, and confirm `node scripts/test-legal-release.mjs` passes.
- [ ] 6.6 **(manual, release note)** Add release note: existing fr-*/it-* device users move from `en` fallback to localized `fr-FR`/`it-IT`; `en` remains selectable.

## PR Slicing Plan (Stacked-to-main)

| PR | Scope | Base | Est. code/tests | Est. data | Total vs 800 budget | Review mode |
|----|-------|------|-----------------|-----------|---------------------|-------------|
| PR 1 | Phase 1 + Phase 2 + Phase 5.1/5.2/5.3 harness/wiring/gate scaffolding (no full fr/it catalogs except minimal fixtures only if unavoidable; prefer real catalogs in PR2/3) | `main` | ~250-420 | ~0-120 | ~250-540 (PASS) | Normal line review |
| PR 2 | Phase 3 (fr-FR 18 namespaces + labels + fr legal + 2 mirrors) + any fr-specific golden adjustments | PR 1 | ~20-80 | ~1,250-1,600 | ~1,270-1,680 (OVER total; UNDER 800 code) | Structural review for data; line review for code/tests |
| PR 3 | Phase 4 (it-IT 18 namespaces + labels + it legal + 2 mirrors) + any it-specific golden adjustments | PR 2 | ~20-80 | ~1,250-1,600 | ~1,270-1,680 (OVER total; UNDER 800 code) | Structural review for data; line review for code/tests |
| PR 4 (optional) | Phase 6 evidence-only follow-ups / release-note doc if not bundled | PR 3 or `main` | ~0-40 | ~0-40 | <100 (PASS) | Normal |

Stacked-to-main merge order: PR 1 → PR 2 → PR 3 → PR 4. Each PR must be green at its tip (`pnpm test && pnpm typecheck`) before merge; intermediate commits inside a PR may be red only if explicitly marked WIP and never merged.

**Hard-total 800 fallback (only if structural-review exception is rejected):** PR 2a/3a catalog namespaces group A (~450-700 lines), PR 2b/3b namespaces group B + settings labels (~250-450), PR 2c/3c legal.json + generated mirrors (~250-450), PR 2d/3d remove temporary allowlist/flip parity pins (~80-150). This requires temporary allowlist mechanism in parity harness; avoid unless mandated.

## Traceability Map (Tasks → Spec Requirements/Scenarios)

| Task(s) | Spec requirement/scenario coverage |
|---------|-------------------------------------|
| 1.1, 1.2, 1.3 | `app-i18n` REQ-2 (fr-FR/it-IT/any fr-*/it-*/unsupported); `spanish-regional-detection` MOD-2 (fr/it language-level routing, parity with detector map) |
| 1.2, 1.4, 1.5 | `app-i18n` REQ-1 (8 locales, 18 namespaces, fallback fr/it→en); `locale-catalog-hierarchy` MOD-1/MOD-3/MOD-5 (supported tags, fallback chains, uniform namespaces) |
| 1.5, 2.2 | `app-i18n` REQ-3 (9 options fixed order, LocaleOverride/secure-store allow-list, live change, cold start, tampered override) |
| 2.1, 3.1, 3.3, 4.1, 4.3 | `app-i18n` ADDED labels requirement (fr-FR/it-IT labels in full catalogs, es-AR inherits, pt-PT carries own); `locale-catalog-hierarchy` ADDED completeness pins (974 leaves, same key set, only two label additions) |
| 3.1, 4.1 | `app-i18n` ADDED register/currency (informal tu; FR/BE/LU/IT EUR already mapped) — copy/register verified by QA; currency map unchanged |
| 2.1, 2.4, 3.2, 4.2 | `legal-content` MOD-1/MOD-3 (full fr/it legal decks, 73 leaves, draftNotice, jurisdiction-specific, no structural divergence) |
| 2.4, 2.5, 3.4, 4.4 | `legal-content` MOD-2 (14 mirrors, byte-identical regen, draft banner consistent) |
| 2.3, 5.1 | `legal-links` MOD-1/MOD-2 (16 URL entries, fr/it own URLs, pt-PT stays en, no example.com) |
| 2.1 | `locale-catalog-hierarchy` MOD-4 (fr/it parity + empty-locale guard) and frozen es-ES SHA pins / sparse-shape constraints |
| 5.2, 6.3, 6.5 | Legal draft lifecycle gate (tests green with drafts; release-only human/legal gate blocks release until `draftNotice` removed) |
| 6.1, 6.2 | Success criteria: `pnpm test`/`pnpm typecheck` pass; generator no-op; no unintended es-ES SHA pin changes |
| 6.4 | Manual native QA (detection/picker/persistence/live rerender) — non-CI |
| 6.6 | Rollout note / fallback behavior confirmation |

## Dependencies / Gates

- Native-speaker QA (fr-FR, it-IT) for tone/register — required before removing draft notice.
- Human legal review (FR RGPD/CNIL, IT Garante) — **release-blocking**, not CI-blocking.
- No new packages.

## Out of Scope (do not implement)

- `fr-CA`, `it-CH`, or other locales.
- `src/i18n/types.ts` changes.
- Backend/data migration.
- pt-PT mirror.
- Format-engine/currency-map changes (FR/BE/LU/IT already EUR).
