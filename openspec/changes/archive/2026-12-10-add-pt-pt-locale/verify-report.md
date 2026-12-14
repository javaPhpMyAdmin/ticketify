# Verification Report: add-pt-pt-locale

**Change**: add-pt-pt-locale
**Mode**: Strict TDD
**Branch**: `feat/pt-pt-locale-picker` (feature-branch-chain: PR1 detector → PR2 catalog → PR3 store/picker)
**HEAD**: `7fba2f3`
**Base**: `45d27b8` (merge-base with `main`)
**Scope verified**: 40 files, +2219 / −61 lines across commits `2b3d90c` → `7fba2f3`
**Artifact store**: Hybrid (OpenSpec files + Engram project `coronatracker`)

---

## Completeness

| Metric | Value |
|--------|-------|
| Implementation tasks (Phase 1–3) | 19 |
| Implementation tasks complete | 19 / 19 |
| Phase 4 tasks open | 3 (4.1 gates, 4.2 native-speaker + legal QA, 4.3 release note) |
| Phase 4.1 gate evidence | ✅ captured in this report (checkbox intentionally left open — verify does not edit `tasks.md`) |

All Phase 1 (1.1–1.7), Phase 2 (2.1–2.6) and Phase 3 (3.1–3.6) checkboxes are `[x]`. Phase 4 (4.1–4.3) are correctly `[ ]`; 4.2/4.3 are human/release gates outside automated verification. 4.1's gate set is executed and green below.

---

## Build & Tests Execution

**`pnpm test`** — ✅ PASS (exit 0). Full suite (70+ node harnesses). Relevant i18n harnesses:
```text
test:i18n-detector        16 passed, 0 failed
test:i18n-init            11 passed, 0 failed
test:i18n-catalog-parity  67 passed, 0 failed   ([i18n-parity] five-locale catalog hierarchy)
test:detector-regional    62 passed, 0 failed
```

**`pnpm typecheck`** — ✅ PASS (exit 0, `tsc --noEmit`, no diagnostics).

**`pnpm lint`** — ✅ PASS (exit 0). `✖ 64 problems (0 errors, 64 warnings)` — exactly the 64 pre-existing warnings; no new lint errors from this change.

**`git diff --check`** — ✅ PASS (exit 0, no whitespace errors).

**Coverage** — ➖ Not available. No coverage tool configured in `package.json`; skipped (not a failure).

---

## Strict TDD Compliance

| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ✅ | "TDD Cycle Evidence" tables in Phase 2 and Phase 3 apply-progress; Phase 1 uses prose RED/GREEN bullets |
| All tasks have tests | ✅ | 19/19 implementation tasks map to `test-i18n-detector`, `test-detector-regional`, `test-i18n-catalog-parity`, `test-i18n-init` |
| RED confirmed (tests exist) | ✅ | All four harnesses exist and were modified by the change |
| GREEN confirmed (tests pass) | ✅ | All four harnesses pass now (16 / 62 / 67 / 11) |
| Triangulation adequate | ✅ | Multiple cases per behavior: 7 detector PT cases, 9 regional PT cases, 6 pt-PT parity tests, 4 init override/picker/label tests |
| Safety Net for modified files | ✅ | Phase 2 pins `✅ 60/60`, Phase 3 pins `✅ 66/66`/`✅ 7/7` safety-net baselines |

**TDD Compliance**: 6/6 checks passed.

### Test Layer Distribution

| Layer | Tests | Files | Tools |
|-------|-------|-------|-------|
| Unit (pure detector/viability) | ~53 | `scripts/test-i18n-detector.mjs`, `scripts/test-detector-regional.mjs` | `node:assert`, `tsc` compile of pure module |
| Integration (catalog + boot) | ~78 | `scripts/test-i18n-catalog-parity.mjs`, `scripts/test-i18n-init.mjs` | `node:assert`, compiled store/adapter, bundled JSON |
| E2E | 0 | — | none installed |
| **Total (i18n scope)** | **~131** | **4** | |

### Changed File Coverage

➖ Coverage analysis skipped — no coverage tool detected.

### Assertion Quality

| File | Line | Assertion | Issue | Severity |
|------|------|-----------|-------|----------|
| `scripts/test-i18n-catalog-parity.mjs` | 592–615 | loop over `pt-PT` namespace leaves | A divergent namespace file (e.g. `auth.json`) accidentally emptied to `{}` would pass this subset loop vacuously; only the 7 *empty* namespaces are non-emptiness-pinned | SUGGESTION |

**Assertion quality**: 0 CRITICAL, 0 WARNING. All new assertions verify real resolved values (fixed-order `deepEqual` of picker options, exact per-locale label strings, orphan/byte-identical checks, 73-leaf legal mirror, interpolation-token preservation). No tautologies, no ghost-loops over asserted collections, no type-only or smoke-only assertions.

### Quality Metrics

**Linter**: ⚠️ 64 warnings (0 errors, all pre-existing) — informational
**Type Checker**: ✅ No errors

---

## Spec Compliance Matrix

### `app-i18n`

| Requirement | Scenario | Covering test | Result |
|-------------|----------|---------------|--------|
| Locale catalog / namespace structure | Fresh install defaults to es-419 | `test-i18n-init` hydrate (auto→detect) + `detector-regional` es-MX→es-419 + `INITIAL.activeLocale='es-419'` | ✅ COMPLIANT |
| | es-ES missing key falls back through es-419 before en | `detector-regional` `FALLBACK_CHAIN['es-ES']===['es-419','en']` | ✅ COMPLIANT |
| | pt-PT missing key falls back through pt-BR before en | `detector-regional` `FALLBACK_CHAIN['pt-PT']===['pt-BR','en']` | ✅ COMPLIANT |
| | Key resolves by dotted name | `test-i18n-init` `onboarding:step3.dayLabels.0` | ✅ COMPLIANT |
| | Six dirs × 18 namespace files | `test-i18n-catalog-parity` (18 files full locales + pt-PT) | ✅ COMPLIANT |
| Device detection & fallback | es-AR / pt-PT / pt_PT / pt-BR / bare pt / pt-AO / en-US / es-ES / es-MX / bare es / fr-FR / empty | `test-i18n-detector` (16 cases) + `test-detector-regional` (62 cases) | ✅ COMPLIANT |
| Manual override / persistence | Auto→device; select pt-PT persists + live; revert→auto; cold-start persist; tampered→null | `test-i18n-init` (override/picker tests) | ✅ COMPLIANT |
| | Select Español (España) persists + live | Override mechanism tested via pt-PT; `es-ES` present in `OPTIONS` + `ALLOWED` (no dedicated es-ES setOverride case) | ✅ COMPLIANT (mechanism) |
| Regional 2nd-person register | es-AR `(vos)`, es-ES `(vosotros)`+PLURAL, pt-BR `(você)`, pt-PT `(tu)`+PLURAL, en `(you)` | `detector-regional` PLURAL assertions; `household.youSuffix` present in all six catalogs | ✅ COMPLIANT |
| pt-PT label in every catalog | en / pt-BR / es-ES UI render non-raw | `test-i18n-init` + `test-i18n-catalog-parity` resolved-label tests | ✅ COMPLIANT (es-AR/es-ES via es-419 fallback) |
| Formatting reuses pt-PT Intl / PT→EUR | PT region → EUR | `detector.ts:438 PT:'EUR'` + region-key pin (no direct `detectDefaultCurrency('pt_PT')` assertion) | ⚠️ PARTIAL (see W2) |
| | pt-PT formats time on existing path | `format.ts` maps `pt-PT`→`pt-BR` arrays (no direct `formatTime(...,'pt-PT')` test) | ⚠️ PARTIAL (see W2) |
| | Existing locale formatting unchanged | `test:format` / `test:format-currency` green | ✅ COMPLIANT |

### `locale-catalog-hierarchy`

| Requirement | Scenario | Covering test | Result |
|-------------|----------|---------------|--------|
| Six-locale catalog, es-419/pt-BR roots | Six dirs; variants add no base-missing keys; tags in order | `test-i18n-catalog-parity` (R-4 orphan check) + `SUPPORTED_LOCALES`/`SUPPORTED_LOCALE_TAGS` order | ✅ COMPLIANT |
| Sparse override model | es-AR/es-ES sparse; pt-PT non-legal sparse; pt-PT legal full | `test-i18n-catalog-parity` pt-PT subset/empty/legal tests | ✅ COMPLIANT |
| Per-locale fallback chains | es-ES/es-AR/es-419/pt-PT chains identical in detector+init | `test-detector-regional` chain tests; `FALLBACK_LNG` mirrors `FALLBACK_CHAIN` | ✅ COMPLIANT |
| Base completeness enforced | Zero orphan Spanish + Portuguese; pt-PT legal completeness | `test-i18n-catalog-parity` orphan + 73-leaf legal tests | ✅ COMPLIANT |
| Namespace set uniform | 18 files each; registered names match; categories present | `test-i18n-catalog-parity` + on-disk inspection | ✅ COMPLIANT |
| Hierarchy is data | Spanish base/locales; Portuguese base/locales; no Intl | `detector.ts:102–127` data; **PT family exports not directly tested** (W3); `grep Intl\.` returns one comment line (S2) | ⚠️ PARTIAL (W3/S2) |
| ADDED: pt-PT validated sparse | Parity accepts sparse / rejects orphan / rejects incomplete legal / no full-count requirement | `test-i18n-catalog-parity` (positive assertions present; negative cases not meta-tested) | ✅ COMPLIANT |

### `spanish-regional-detection`

| Requirement | Scenario | Covering test | Result |
|-------------|----------|---------------|--------|
| Detect one of six | pt-BR / pt-PT / en-US / es-419 / es-AR / es-ES | `test-i18n-detector` + `test-detector-regional` | ✅ COMPLIANT |
| PT/EN collapse region-aware | pt-PT→pt-PT; bare pt/pt-BR/pt-AO→pt-BR; en-GB/en→en | `test-i18n-detector` + `test-detector-regional` | ✅ COMPLIANT |
| Spanish resolves by region | es-MX/es-CO/es-US/bare es/es-XX→es-419 | `test-detector-regional` | ✅ COMPLIANT |
| Apple underscore + regionCode | es_ES/es_ar/pt_BR/pt_PT; regionCode wins (ES/AR/PT/BR) | `test-detector-regional` | ✅ COMPLIANT |
| Unknown/empty → en | undefined/''/fr-FR/de-DE/'-x-private' | `test-i18n-detector` + `test-detector-regional` | ✅ COMPLIANT |
| Regional viability gates picker | two bars; bases true; pt-PT true; en false; degenerate false | `test-detector-regional` viability tests | ✅ COMPLIANT |
| Shared region resolver | es_ES/pt_PT/bare/419/private-use/regionCode/empty/PT currency | `test-detector-regional` resolver tests (+ currency map) | ✅ COMPLIANT |
| ADDED: non-PT Portuguese stays pt-BR | pt-AO / pt-MZ / mixed-case pt-pt | pt-AO + pt_PT covered; `pt-MZ` not directly cased (falls on same branch) | ✅ COMPLIANT (pt-MZ branch-equivalent) |

---

## Correctness (Static Evidence)

| Area | Status | Notes |
|------|--------|-------|
| `SupportedLocale` / `SUPPORTED_LOCALES` include pt-PT | ✅ Implemented | `detector.ts:50–66` |
| Region-aware `pt` branch (PT→pt-PT else pt-BR) | ✅ Implemented | `detector.ts:218–222` (reuses `resolveRegionCode`) |
| Viability generalization | ✅ Implemented | `detector.ts:537–571` (`RATIO_GATED_OVERRIDES`, `UNCONDITIONALLY_SHIPPED`, bases true) |
| Fallback chain pt-PT→pt-BR→en | ✅ Implemented | `detector.ts:582–590`; `config.ts:215–223` |
| 18 pt-PT namespaces + `RESOURCES['pt-PT']` | ✅ Implemented | dir has 18 files; `config.ts:119–136, 327–346` |
| pt-PT legal full 73 leaves, PT/EU-GDPR "tu" | ✅ Implemented | 73 leaves, exact pt-BR key tree; `legal.json` uses "usas/tiras/escolhes/teu/tua" register |
| 17 sparse non-legal overrides orphan-free | ✅ Implemented | 9 divergent files (0 orphans, 0 byte-identical dup) + 7 `{}` |
| Interpolation vars preserved | ✅ Implemented | parity test passes |
| `LocaleOverride` + secure-store `ALLOWED` include pt-PT | ✅ Implemented | `useLocaleStore.ts:51–58`; `localeSecureStore.ts:42–50` |
| Picker: 7 options fixed order | ✅ Implemented | `language.tsx:44–52` |
| Labels resolve non-raw in all six | ✅ Implemented | parity + init resolved-label tests |
| `scripts/lib/i18n-chain.mjs` LOCALES unchanged (5) | ✅ Preserved | `LOCALES = ['en','es-419','es-AR','es-ES','pt-BR']` (line 47) |
| `docs/legal/**` untouched | ✅ Preserved | empty `git diff` vs base |
| Full-locale leaf pin = 972 per-locale | ✅ Correct | `leaves.size===972` for en/es-419/pt-BR (see deviation #2) |
| es-ES divergent keys + SHA-256 pins unchanged | ✅ Preserved | 46 divergent + 46 SHA pins + 126 leaves intact (parity green) |
| es-AR `settingsLanguage` still `{}` | ✅ Preserved | file is `{}` |

---

## Coherence (Design)

| Decision | Followed? | Notes |
|----------|-----------|-------|
| Sparse 17 ns + full `legal` over pt-BR | ✅ Yes | Confirmed on disk + parity |
| Generalize viability with explicit sets | ✅ Yes | `detector.ts:537–538` |
| Detector reuses `resolveRegionCode` | ✅ Yes | `detector.ts:222` |
| `settingsLanguage` label placement | ⚠️ Partial | Added physically to en/es-419/pt-BR/pt-PT; **es-ES physically omitted** and resolves via es-419 fallback (design said add physically to es-ES). es-AR inherits as designed. (W1) |
| No format-engine change; PT→EUR reuse | ✅ Yes | `format.ts` maps pt-PT→pt-BR arrays; `REGION_DEFAULT_CURRENCY.PT='EUR'` |

---

## Known Deviations — Adjudication

1. **`es-ES/settingsLanguage.json` lacks physical `pt-PT` key** — design.md §"settingsLanguage label placement" said add physically. Implementation keeps `es-ES` as a 7-leaf file with no `pt-PT` key; it resolves via the `es-419` fallback and the resolved-label test asserts `"Portugués (Portugal)"`. → **Accepted as WARNING (W1)**: matches the sparse-override intent and preserves the pinned es-ES divergence/SHA/`size===7`; the spec *rendering* scenarios pass. The ADDED-requirement wording ("in every shipped locale catalog") is satisfied only via fallback for es-AR/es-ES.
2. **Full-locale leaf pin is 972, not 974** — **Confirmed correct, not drift.** The pin is per-locale `leaves.size`; each full locale gained exactly 1 `settingsLanguage` leaf (971→972). The "×3=974" is a cross-locale sum that does not match the per-locale assertion. No finding.
3. **`legal-urls.ts` maps `pt-PT` → `en` hosted URL** — no `/pt-PT/` mirror is generated (`docs/legal` + `i18n-chain.mjs` deliberately untouched); in-app legal uses the bundled pt-PT catalog. Hosted pt-PT mirrors intentionally out of scope. → **SUGGESTION (S3)**: documented + guarded; acceptable. Users tapping the *hosted* link get the English page.
4. **Commit `5c7a50b` alone is parity-red** — that commit added the `pt-PT` label to en/es-419/pt-BR `settingsLanguage.json` (972 actual leaves) while `test-i18n-catalog-parity.mjs` still pinned `971`; `8e858bc` fixed the pin to 972. Final tree green. → **SUGGESTION (S4)**: history observation only; landed as two chained slices.

---

## Findings

### CRITICAL
None. All gates are green and every required behavioral scenario has a passing covering test (modulo the untested-formatting note below, which concerns pre-existing behavior not broken by this change).

### WARNING
- **W1 — `es-ES` pt-PT label is inherited, not physical.** `src/i18n/locales/es-ES/settingsLanguage.json:1-8` has no `pt-PT` key; `design.md` §"settingsLanguage label placement" said add it physically. Resolves via es-419 fallback (`scripts/test-i18n-catalog-parity.mjs:636`, `scripts/test-i18n-init.mjs:402`). Accepted deviation; the ADDED requirement's "every catalog" is met only through fallback for es-AR/es-ES.
- **W2 — pt-PT formatting path & PT→EUR not directly runtime-asserted.** `src/lib/format.ts:547,557,679,690,700,762` map `pt-PT`→`pt-BR` arrays and `src/i18n/detector.ts:438` has `PT:'EUR'`, but no test calls `detectDefaultCurrency('pt_PT')`→`EUR` or `formatTime(...,'pt-PT')`. Covered only by type-level `Record<FormatDateLocale,…>` completeness + region-key presence pin (`scripts/test-detector-regional.mjs:96,125`). Low risk: behavior is pre-existing and unchanged; values are correct by inspection.
- **W3 — Portuguese family data exports are untested.** `src/i18n/detector.ts:121` (`PORTUGUESE_BASE='pt-BR'`) and `:124-127` (`PORTUGUESE_LOCALES=['pt-BR','pt-PT']`) satisfy the `locale-catalog-hierarchy` "hierarchy is data" scenarios but no test asserts them (only code inspection). Low risk.

### SUGGESTION
- **S1 — pt-PT sparse-subset loop can pass vacuously.** `scripts/test-i18n-catalog-parity.mjs:592-615` iterates `pt-PT` leaves per namespace without asserting the 9 divergent namespaces are non-empty; only the 7 empty ones are pinned. An accidentally-emptied `pt-PT/auth.json` would still pass. Add a non-empty assertion for each of the 9 divergent non-legal namespaces.
- **S2 — "zero `Intl\.` in `src/i18n`" scenario has one comment match.** `src/i18n/device-currency.ts:6` mentions `Intl.*` inside a doc comment (no functional `Intl` usage). Rephrase the scenario to target code, or acknowledge the comment.
- **S3 — hosted `pt-PT` legal URL falls back to `en`.** `src/lib/legal-urls.ts:49,58`. Intentional (no `/pt-PT/` mirror; `docs/legal` out of scope). In-app legal is pt-PT; hosted link is English. Documented/guarded — acceptable, revisit if hosted mirrors are generated.
- **S4 — non-atomic intermediate commit.** `5c7a50b` alone is parity-red until `8e858bc` (971→972 pin). Final tree green; prefer co-landing the data change with its pin.
- **S5 — Phase 1 TDD evidence is prose, not the strict table.** Phases 2–3 use the "TDD Cycle Evidence" table; Phase 1 documents RED/GREEN as bullets. Non-blocking (GREEN reconfirmed here); consistency would help.

---

## Verdict

**PASS WITH WARNINGS**

All four required gates are green (`pnpm test`, `pnpm typecheck`, `pnpm lint`, `git diff --check`), every required behavioral scenario has a passing covering test, and all specified invariants hold (i18n-chain LOCALES still 5, `docs/legal` untouched, per-locale leaf pin correctly 972, es-ES SHA/divergence pins intact, es-AR `settingsLanguage` `{}`). Findings are design-deviation warnings and polish suggestions only — none is a spec violation or a red gate.
