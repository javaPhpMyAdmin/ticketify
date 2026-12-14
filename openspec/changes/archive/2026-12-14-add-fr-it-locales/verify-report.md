## Verification Report

**Change**: add-fr-it-locales
**Version**: N/A (delta spec, no prior main-spec version field)
**Mode**: Strict TDD
**Branch**: feat/add-fr-it-locales
**HEAD**: 966e03f

---

### Completeness

| Metric | Value |
|--------|-------|
| Tasks total | 27 |
| Tasks complete (checked) | 24 |
| Tasks incomplete (unchecked) | 3 |
| Incomplete tasks | 6.4 manual native QA (non-CI), 6.5 human legal review/sign-off (release-blocking, non-CI), 6.6 release note (manual) |

All unchecked tasks are manual/release-handoff items (explicitly marked non-CI / release-blocking in tasks). No unchecked implementation task was found.

---

### Build & Tests Execution

**Build / typecheck**: ✅ Passed

```text
Command: cd mobile && pnpm -s typecheck
Exit: 0
Output: (no errors)
```

**Lint**: ✅ Passed (0 errors)

```text
Command: cd mobile && pnpm -s lint
Exit: 0
Result: ✖ 64 problems (0 errors, 64 warnings)
Notes: 0 errors. 64 warnings are pre-existing repo-wide warnings (unused vars in src/i18n/types.ts,
import/no-named-as-default-member in src/lib/supabase/feature-access.ts, array-type/style warnings,
unused PurchaseStatus in stores/use-receipts-store.ts, unused eslint-disable). No warning in touched
fr-FR/it-IT locale, detector, config, store, legal, or harness files.
```

**Tests (full suite)**: ✅ Passed

```text
Command: cd mobile && pnpm -s test
Exit: 0
Evidence:
- Full suite completed (tail showed final suite: [tests] 9 passed, 0 failed).
- No non-zero failure lines detected (grep for " <n> failed" with n>0 returned none).
- Expected stderr/log noise present from harnesses that intentionally exercise error paths
  (openExternalUrl/legal acceptances logs, react-test-renderer deprecation warnings) — these match
  known harness behavior and do not correspond to test failures.
- Key focused suite totals from the same full run: test-i18n-init 17 passed, 0 failed;
  i18n-parity 72 passed, 0 failed; test-detector-regional 75 passed, 0 failed;
  test-i18n-pro-keys 11 passed, 0 failed; test-legal-* suites passed; overall exit 0.
```

**Coverage**: ➖ Not configured (coverage_threshold: 0; no coverage gate/tool in verify command)

**Diff hygiene**: ✅ Passed

```text
Command: cd mobile && git diff --check
Result: clean (exit 0, no output)
```

---

### Spec Compliance Matrix

| Requirement | Scenario / Check | Test / Evidence | Result |
|-------------|------------------|-----------------|--------|
| app-i18n REQ-1 | 8 locale dirs exist (en,es-419,es-AR,es-ES,pt-BR,pt-PT,fr-FR,it-IT) | `scripts/test-i18n-catalog-parity.mjs` (72/0) + `ls src/i18n/locales/` | ✅ COMPLIANT |
| app-i18n REQ-1 | Each locale ships same 18 namespaces | `scripts/test-i18n-catalog-parity.mjs` (72/0) + file count check (fr/it/en = 18) | ✅ COMPLIANT |
| app-i18n REQ-1 | fr-FR / it-IT fall back through en only | `scripts/test-i18n-init.mjs` (17/0, missing-key fallback) + `scripts/test-detector-regional.mjs` (75/0) | ✅ COMPLIANT |
| app-i18n REQ-1 | Fresh install default es-419 behavior preserved (no regression) | `scripts/test-i18n-init.mjs` / detector-regional existing cases (75/0) | ✅ COMPLIANT |
| app-i18n REQ-2 | fr-FR / fr-CA / fr-BE / bare fr → fr-FR | `scripts/test-i18n-detector.mjs` (25/0) + `scripts/test-detector-regional.mjs` (75/0) | ✅ COMPLIANT |
| app-i18n REQ-2 | it-IT / it-CH / bare it → it-IT | `scripts/test-i18n-detector.mjs` (25/0) + `scripts/test-detector-regional.mjs` (75/0) | ✅ COMPLIANT |
| app-i18n REQ-2 | Existing mappings unchanged (es-*/pt-*/en-*) | `scripts/test-i18n-detector.mjs` (25/0) + `scripts/test-detector-regional.mjs` (75/0) | ✅ COMPLIANT |
| app-i18n REQ-2 | Unsupported/de-DE/empty → en | `scripts/test-i18n-detector.mjs` (25/0) | ✅ COMPLIANT |
| app-i18n REQ-3 | 9 picker options in fixed order (auto,en,es-419,es-AR,es-ES,pt-BR,pt-PT,fr-FR,it-IT) | `scripts/test-i18n-init.mjs` (17/0) + source inspection `settings/language.tsx` | ✅ COMPLIANT |
| app-i18n REQ-3 | fr-FR/it-IT override selectable, persists, live change | `scripts/test-i18n-init.mjs` (17/0, setOverride + changeLanguage) | ✅ COMPLIANT |
| app-i18n REQ-3 | Tampered override falls back (allow-list) | `src/i18n/storage/localeSecureStore.ts` ALLOWED set (8+auto) + store resolve path (code inspection) | ✅ COMPLIANT |
| app-i18n REQ-3 | fr-FR override survives cold start (stored value) | Storage allow-list + store hydrate contract (code inspection; harness covers override persistence) | ⚠️ PARTIAL |
| app-i18n labels | fr-FR/it-IT labels present in full catalogs and es-ES/pt-PT; es-AR {} inherits | `scripts/test-i18n-catalog-parity.mjs` (72/0) + `scripts/test-i18n-init.mjs` (17/0) + JSON inspection | ✅ COMPLIANT |
| app-i18n labels | pt-PT carries pt-PT/fr-FR/it-IT (3 keys) | `scripts/test-i18n-catalog-parity.mjs` (72/0) + JSON inspection (3 keys) | ✅ COMPLIANT |
| app-i18n register/currency | fr-FR uses informal tu; it-IT uses informal tu | Copy inspection during apply; no formal vous/Lei found in sampled legal/auth copy; apply-progress records verification | ⚠️ PARTIAL |
| app-i18n register/currency | FR/BE/LU/IT default to EUR via existing region map (no formatter change) | `src/i18n/detector.ts` REGION_DEFAULT_CURRENCY FR/IT/BE/LU/ES/DE -> EUR (code inspection) | ✅ COMPLIANT |
| locale-catalog-hierarchy MOD-1 | 8 locales; fr/it full self-contained (not sparse) | `scripts/test-i18n-catalog-parity.mjs` (72/0) | ✅ COMPLIANT |
| locale-catalog-hierarchy MOD-3 | Fallback chains exact incl fr-FR/it-IT -> ['en']; detector/init parity | `scripts/test-detector-regional.mjs` (75/0) + source inspection (`detector.ts`, `i18n-chain.mjs`, `config.ts`) | ✅ COMPLIANT |
| locale-catalog-hierarchy MOD-5 | All 8 locales ship 18 namespaces; registered match | `scripts/test-i18n-catalog-parity.mjs` (72/0) + dir counts | ✅ COMPLIANT |
| locale-catalog-hierarchy MOD-4/ADDED | Full locales 974 leaves, same key set; only fr-FR/it-IT settings labels added; es-ES 129/10; pt-PT settings 3; es-AR 75/{} | `scripts/test-i18n-catalog-parity.mjs` (72/0) | ✅ COMPLIANT |
| locale-catalog-hierarchy | es-ES 46 divergent leaves + SHA-256 pins frozen | `scripts/test-i18n-catalog-parity.mjs` (72/0, pin checks pass) | ✅ COMPLIANT |
| spanish-regional-detection MOD-2 | fr/it resolve at language level (no fr-CA/it-CH variants) | `scripts/test-i18n-detector.mjs` (25/0) + `scripts/test-detector-regional.mjs` (75/0) | ✅ COMPLIANT |
| legal-content MOD-1/3 | fr/it full legal decks, 73 content leaves + draftNotice, jurisdiction markers, same structure | `scripts/test-legal-content.mjs` (26/0) + JSON inspection (FR: RGPD/CNIL/Paris/tickettify@gmail.com; IT: Garante/Roma/tickettify@gmail.com) | ✅ COMPLIANT |
| legal-content MOD-2 | 14 mirrors total (+fr/it), byte-stable regen, draft banner consistent | `scripts/test-legal-content.mjs` (26/0) + `node scripts/generate-legal-markdown.mjs` (exit 0) + `git diff -- docs/legal` empty | ✅ COMPLIANT |
| legal-links MOD-1/2 | 16 URL entries (8 locales x 2 docs), fr/it own URLs, pt-PT -> en, no example.com | `scripts/test-legal-links.mjs` (33/0) + source inspection `src/lib/legal-urls.ts` | ✅ COMPLIANT |
| legal-links | i18n-chain includes fr/it; pt-PT excluded from mirror-derived LOCALES | `scripts/lib/i18n-chain.mjs` inspection (7 locales, no pt-PT) + legal-content harness pass | ✅ COMPLIANT |
| Release gate | test:legal-release exists, not in default test, fails while drafts present (BLOCKED expected) | `node -e` package.json check (`test` has no gate, `test:legal-release` exists) + `node scripts/test-legal-release.mjs` EXIT 1 with 4 fr/it draftNotice entries | ✅ COMPLIANT |
| Hygiene | No secrets committed | Source inspection of changed config/URLs (public Pages URLs, mailto tickettify@gmail.com as specified) + no secret patterns observed; no dedicated secret scanner run | ⚠️ PARTIAL |

**Compliance summary**: 25/28 checks COMPLIANT, 3/28 PARTIAL, 0 FAILING, 0 UNTESTED (critical path).

---

### Correctness (Static — evidence-backed)

| Requirement | Status | Notes |
|------------|--------|-------|
| 8 locales supported end-to-end | ✅ Implemented | `detector.ts` union+SUPPORTED_LOCALES+cases+fallback, `config.ts` 36 fr/it imports+RESOURCES+TAGS+fallback, store/secure-store/language screen unions/order, `i18n-chain.mjs` 7-locale chain (pt-PT excluded as designed). |
| fr-*/it-* language-level collapse | ✅ Implemented | `case 'fr': return 'fr-FR'`; `case 'it': return 'it-IT'`; region ignored (matches pt handling shape without region split). |
| Fallback to en only for fr/it | ✅ Implemented | `FALLBACK_CHAIN`/`FALLBACK_LNG` both map fr-FR/it-IT -> ['en']. |
| Full 18-namespace catalogs, key parity (974) | ✅ Implemented | Parity harness passes (72/0): full locales en/es-419/pt-BR/fr-FR/it-IT each 18 files / 974 leaves; es-ES 129 / settingsLanguage 10; pt-PT settingsLanguage 3; es-AR 75 / settingsLanguage {}. |
| es-ES pins frozen (46 + SHA-256), counts updated (129/10) | ✅ Implemented | Parity harness passes including frozen pins. |
| pt-PT settingsLanguage = 3, es-AR = {} | ✅ Implemented | JSON inspection + parity/init harnesses. |
| Legal 73 leaves + draftNotice + correct jurisdiction/contact | ✅ Implemented | legal-content harness 26/0; FR has RGPD/CNIL/Paris; IT has Garante/Roma; both have tickettify@gmail.com and draftNotice. |
| Mirrors generated/byte-stable | ✅ Implemented | generate-legal-markdown exit 0; `git diff -- docs/legal` empty. |
| legal-urls own for fr/it, pt-PT -> en | ✅ Implemented | `LEGAL_URLS` exhaustive map includes fr/it own Pages URLs; pt-PT points to en. |
| Release gate exists and not in default test | ✅ Implemented | `scripts/test-legal-release.mjs` present; package.json has `test:legal-release` but default `test` does not include it; gate fails on drafts as expected. |
| No format-engine/currency map regression for EUR | ✅ Implemented | FR/IT/BE/LU already EUR in detector/format currency mapping (inspection); no map change required. |
| No secrets | ✅ Implemented (observed) | Only public URLs and declared contact mailbox; no credentials/tokens found in inspected files. |

---

### Coherence (Design)

| Decision | Followed? | Notes |
|----------|-----------|-------|
| Two full locales (not sparse) | ✅ Yes | fr-FR/it-IT each full 18 namespaces/974 content leaves. |
| Language-level routing only (no fr-CA/it-CH) | ✅ Yes | `fr-*`/`it-*` collapse to base locale. |
| settingsLanguage inheritance shape | ✅ Yes | full locales + es-ES + pt-PT carry labels; es-AR stays `{}`. |
| i18n-chain 7 locales; pt-PT excluded | ✅ Yes | `LOCALES` has fr/it, no pt-PT; legal mirrors remain 7x2=14. |
| Legal ships draft with release gate | ✅ Yes | draftNotice present; generator emits DRAFT; `test:legal-release` blocks release but is outside default test. |
| Mirrors + Pages URLs; pt-PT no-mirror exception | ✅ Yes | fr/it mirrors exist; pt-PT URLs still point to en. |
| Preserve existing pins; only acceptance-count pins move | ✅ Yes | Parity harness green incl. 46 es-ES SHA pins; counts updated to 974/129/10/3. |
| No `types.ts` change | ✅ Yes | `src/i18n/types.ts` contains no fr-FR/it-IT. |
| "No format-engine change" (design) | ⚠️ Deviated (documented, justified) | `src/lib/format.ts` was minimally widened for 8-locale type ripple + FR/IT date data (compile/runtime correctness). Deviation recorded in apply-progress; no user-visible regression; typecheck/tests pass. |
| PR slicing/stacked delivery | ⚠️ Partial evidence | Work landed as 9 local commits on one stacked branch; not PRs. Acceptable for local apply/verify; release packaging is separate. |

---

### TDD Compliance (Strict TDD active)

| Check | Result | Details |
|-------|--------|---------|
| TDD Evidence reported | ✅ | `apply-progress.md` contains explicit TDD Cycle Evidence table and RED/GREEN notes for slices 1-3. |
| All tasks have tests / verification evidence | ⚠️ | Logic/wiring/harness tasks have harness evidence; data-authoring tasks (catalog/legal/mirrors) are gated by parity/legal/generator harnesses per tasks.md (explicitly documented as "Data-authoring gate, not classic RED"). |
| RED confirmed (tests/harness existed) | ✅ | Detector/regional/init/parity/legal harness files exist and were executed; apply-progress records RED states (detector 7 fail, regional 12 fail, compile-fix RED). |
| GREEN confirmed (tests pass now) | ✅ | Full `pnpm test` exit 0; focused harnesses pass now (25/75/72/17/26/33/11/5). |
| Triangulation adequate | ✅ | Multiple locale cases (fr-FR/fr-CA/fr-BE/fr, it-IT/it-CH/it, de-DE), fallback assertions, parity across 5 full locales + sparse locales, legal structure/count checks. |
| Safety Net for modified files | ⚠️ | Not explicitly logged as "safety net" per row for every modified harness; but existing suites were run and green throughout (evidence in apply-progress). |

**TDD Compliance**: 4/6 fully confirmed, 2/6 partially evidenced (acceptable given data-authoring gates).

### Test Layer Distribution

| Layer | Tests | Files (representative) | Tools |
|-------|-------|------------------------|-------|
| Unit (Node harness) | 172+ assertions across key suites | `scripts/test-i18n-detector.mjs` (25), `scripts/test-detector-regional.mjs` (75), `scripts/test-i18n-catalog-parity.mjs` (72) | Node ESM + `node:assert/strict` |
| Integration (render/store/generator) | 76+ assertions across key suites | `scripts/test-i18n-init.mjs` (17), `scripts/test-legal-content.mjs` (26), `scripts/test-legal-links.mjs` (33) | Node harness + react-test-renderer/jsdom-style harness setup |
| E2E | 0 | — | Not used / not required for this change |
| **Total (key suites)** | **248 passed, 0 failed** (+ full `pnpm test` exit 0) | 6 focused + full suite | `pnpm test` / node scripts |

### Changed File Coverage

Coverage analysis skipped — no coverage gate configured (`coverage_threshold: 0`) and no changed-file coverage report emitted by the project test command.

### Assertion Quality (spot check)

Spot-checked changed/new harness areas (`test-i18n-detector`, `test-detector-regional`, `test-i18n-init`, `test-i18n-catalog-parity`, `test-legal-content`, `test-legal-links`, `test-legal-release`). Assertions verify real behavior (locale resolution, fallback chains, resource loading, picker values, key parity/counts, mirror/URL correctness, release-gate blocking). No tautological assertions observed in sampled changed tests.

**Assertion quality**: ✅ No trivial-assertion red flags in sampled changed tests (non-exhaustive scan).

### Quality Metrics

**Linter**: ✅ 0 errors (64 pre-existing warnings)
**Type Checker**: ✅ No errors

---

### Issues Found

**CRITICAL** (must fix before archive):
- None.

**WARNING** (should fix):
- Manual/non-CI tasks remain unchecked: 6.4 native QA, 6.5 human legal review/sign-off (release-blocking), 6.6 release note. These do not block code correctness verification but block release/legal clearance.
- `node scripts/test-legal-release.mjs` fails by design while fr-FR/it-IT `draftNotice` remains (expected BLOCKED). This is release-blocking until legal review removes draftNotice and mirrors are regenerated.
- Design says "No format-engine change" but `src/lib/format.ts` was modified (minimal type/data ripple). Deviation is documented in apply-progress and verified safe, but the design note is stale.
- No dedicated secret-scan tool was executed; verification relied on inspection of touched files and absence of obvious credentials.

**SUGGESTION** (nice to have):
- Add a short note in design/apply artifacts cross-referencing the format.ts ripple decision to avoid future confusion.
- Consider a lightweight automated secret scan in CI for locale/release changes (defense-in-depth).

---

### Verdict

PASS WITH WARNINGS

Implementation meets the verified spec/design/task intent for add-fr-it-locales: 8 locales wired, fr/it detection/fallback/picker/labels/catalogs/legal/mirrors/URLs/gates behave as specified, and all automated checks passed (`pnpm test`, `pnpm typecheck`, lint 0 errors, diff --check clean, focused harnesses green, mirror regen no-op). Remaining warnings are expected/manual release gates (native QA, legal sign-off to clear draftNotice, release note) and a small documented design deviation (`format.ts`).
