# Apply Progress — add-fr-it-locales (SLICE 1)

Branch: `feat/add-fr-it-locales` (based on `fix/legal-contact-email` = pt-PT chain tip).
Base HEAD at start: `3cd4bec docs(sdd): add fr-FR and it-IT locale planning artifacts`.
Mode: strict TDD. Commits are local only (no push/PR).

## Scope of this slice

In: 1.1 detector unit tests (RED), 1.2 detector implementation (GREEN), 1.3
regional/fallback tests (RED/GREEN), plus the **minimal compile fixes** required
by the 8-locale reality (`src/lib/format.ts`, `src/lib/legal-urls.ts`,
`scripts/test-legal-links.mjs`).

Deferred (NOT done here): 1.4 `scripts/lib/i18n-chain.mjs` (LOCALES stays 5),
1.5 `src/i18n/config.ts` RESOURCES/`SUPPORTED_LOCALE_TAGS`/`FALLBACK_LNG`,
`useLocaleStore`, `localeSecureStore`, `settings/language.tsx`; Phase 2
remaining parity/pins; Phase 3/4 catalogs; Phase 5/6. 2.3 is only partially
touched (URL map / golden URLs / fr-FR fallback flip); the `GOLDEN_SETTINGS_LEGAL`
/ `GOLDEN_AUTH_LEGAL` fr/it copy values remain for the Phase 2 slice.

## What changed

### `src/i18n/detector.ts`
- `SupportedLocale`: added `'fr-FR' | 'it-IT'` (after `pt-PT`).
- `SUPPORTED_LOCALES`: appended `'fr-FR'`, `'it-IT'`.
- `detectLocale()`: added `case 'fr': return 'fr-FR'` and `case 'it': return 'it-IT'`
  (language-level, region ignored — same shape as `en`).
- `FALLBACK_CHAIN`: added `'fr-FR': ['en']`, `'it-IT': ['en']`.
- Doc comments updated. `resolveRegionCode`, currency map, `PLURAL_SECOND_PERSON`,
  viability sets and existing mappings untouched.

### `src/lib/format.ts` (minimal compile fix — type ripple)
`FormatDateLocale` is a **separate** 6-locale union that `SupportedLocale` is
passed into at ~9 call sites. Widening `SupportedLocale` to 8 made those call
sites fail (`Argument of type 'SupportedLocale' is not assignable to parameter of
type 'FormatDateLocale'`). Fix:
- Widened `FormatDateLocale` to 8.
- Added real FR/IT data to all 8 `Record<FormatDateLocale>` maps:
  `MONTHS_FULL_BY_LOCALE`, `MONTHS_SHORT_BY_LOCALE`, `WEEKDAYS_FULL_BY_LOCALE`,
  `WEEKDAYS_INITIAL_BY_LOCALE`, `WEEKDAYS_SHORT_BY_LOCALE`,
  `FULL_MONTH_YEAR_CONNECTOR` (`' '` for fr/it), `RELATIVE_TODAY`
  (`Aujourd'hui` / `Oggi`), `RELATIVE_YESTERDAY` (`Hier` / `Ieri`).
- `formatDayMonth`: connector is now `' '` for fr/it (`3 août`, `3 agosto`) and
  `' de '` for es/pt (`3 de agosto`) — matches each language's pronunciation.

This is data + one small behavior fix, not a catalog import, so it stays within
the "minimal compile fix" allowance rather than triggering the escape hatch.

### `src/lib/legal-urls.ts` (minimal compile fix — exhaustive map)
`LEGAL_URLS` is `Record<LegalDocument, Record<SupportedLocale, string>>`, so the
widened union *requires* fr/it entries. Added real hosted Pages URLs:
- `fr-FR`: `…/legal/fr-FR/{privacy,terms}/`
- `it-IT`: `…/legal/it-IT/{privacy,terms}/`
- `pt-PT` unchanged (still maps to the `en` URL; no hosted pt-PT mirror).

### Tests
- `scripts/test-i18n-detector.mjs`: replaced the old `fr-FR → en` case with a
  fr/it group (`fr-FR`, `fr-CA`, `fr-BE`, bare `fr` → `fr-FR`; `it-IT`, `it-CH`,
  bare `it` → `it-IT`; `de-DE`/unknown stay `en`). 18 → 25.
- `scripts/test-detector-regional.mjs`: new "French / Italian language-level
  routing" section (10 cases incl `fr_CH`, `fr`+region, `it`+region) + 2
  `FALLBACK_CHAIN` asserts. 63 → 75.
- `scripts/test-legal-links.mjs`: `URL_LOCALE_TAGS` + key-set now the true 8 keys
  (incl `pt-PT`), golden URLs for fr/it, and `fr-FR`/`it-IT` → own URL (not the
  `en` fallback). 32 → 33.

## Deviation from the task text (legal-links key set)

Task 1.2/2.3 said "URL map key set is now 7 tags (`pt-PT` still excluded)". That
reflects the **origin/main** base model where `pt-PT` was never in `LEGAL_URLS`.
On this branch's real base (`pt-PT` chain tip) `LEGAL_URLS` already carries
`pt-PT → en` (6 keys). Removing it would regress the shipped pt-PT behavior. Kept
the 8-key reality (`pt-PT → en` retained) and updated the test to assert the
true 8-key set. Everything else in 2.3's fr/it intent is honored.

## TDD evidence

| Task | RED | GREEN |
|------|-----|-------|
| 1.1 | `test-i18n-detector.mjs`: 18 passed, **7 failed** (fr/it still → en) | after 1.2: **25 passed, 0 failed** |
| 1.2 | (implemented against 1.1 RED) | `test-i18n-detector.mjs`: 25 / 0 |
| 1.3 | genuine RED via `git stash push -- src/i18n/detector.ts`: 63 passed, **12 failed** (10 routing + 2 fallback); restored | after detector change: **75 passed, 0 failed** |
| format/legal compile fixes | legal-links RED via `git stash push -- src/lib/legal-urls.ts`: harness compile fails (exhaustive map missing fr/it) | restored: **33 / 0** |

Full verification at slice tip (all green): `test-i18n-detector` 25,
`test-detector-regional` 75, `test-legal-links` 33, `pnpm -s typecheck` exit 0,
full `pnpm -s test` exit 0, `pnpm -s lint` 0 errors (64 pre-existing warnings in
unrelated files), `git diff --check` clean.

## Follow-ups for later slices
- Phase 2 (`scripts/lib/i18n-chain.mjs`, full parity/pins) will need
  `LOCALES` to include fr/it and the `GOLDEN_SETTINGS_LEGAL`/`GOLDEN_AUTH_LEGAL`
  fr/it copy values.
- Phase 3/4: real fr/it catalogs under `RESOURCES` (36 namespaces/locale) — the
  in-app dates already render via `format.ts`; the `date`/`settingsLanguage`
  catalog keys are still pending.
- Reconcile `format.ts` literal FR/IT date tables with the future `date` catalog
  namespace (consistent with the existing dependency-free design).
## Slice 2 — fr-FR catalog + legal + wiring (this session)

Branch: `feat/add-fr-it-locales` (same branch).
Base HEAD at start of this slice: `b48d5be docs(sdd): record fr/it detection slice 1 apply progress`.
Mode: verification/finish pass on existing uncommitted implementation (no re-scaffold). Commits local only (no push/PR).

### Scope
In: fr-FR full catalog (18 namespaces incl. legal.json 73 content leaves + 2 draftNotice leaves = 75; draftNotice present on privacy+terms), fr-FR label in en/es-419/es-ES/pt-BR/pt-PT settingsLanguage (es-AR stays `{}`), wiring (config.ts 18 fr-FR imports + RESOURCES + SUPPORTED_LOCALE_TAGS + FALLBACK_LNG `fr-FR:['en']`; useLocaleStore LocaleOverride union; localeSecureStore ALLOWED; settings/language.tsx picker union/order), harness updates (i18n-chain LOCALES/FALLBACK_CHAIN, generate-legal-markdown includes fr-FR, test-i18n-catalog-parity, test-i18n-init, test-legal-content, test-legal-links fr-FR expectations), generated `docs/legal/fr-FR/{privacy,terms}.md`.

Out (deferred): it-IT catalog/config/picker/chain (still typed-only from slice 1; NO it-IT catalog/config/picker/chain entries added). es-ES 46-divergence map and SHA-256 pins untouched. pt-PT remains sparse override.

### Fixes applied during verification (minimal, correctness-only)
- `src/i18n/locales/fr-FR/pro.json`: restored required interpolation tokens / hardcoded day markers dropped by draft copy (`planIntroCaption` {{trialDays}}/{{priceAfterTrial}}, `trialPill` {{date}}, `planAnnualBillCaption` 14-day marker, `planMonthlyTrialCaption` {{price}}+7-day marker, `planAnnualTrialChip`/`planMonthlyTrialChip` literal shapes, `ctaStartTrialWithDays` {{trialDays}} token). Without this, pro paywall/trial pill rendered broken placeholders.
- `scripts/test-i18n-pro-keys.mjs`: added fr-FR to the per-locale literal/trial-marker expectation maps (harness now covers fr-FR via shared LOCALES chain, per design).
- `scripts/test-i18n-boot-splash-keys.mjs`: added French semantic terms (`chargement/espace`, `synchronisation`, `prêt`) to the semantic status-key guard so the real fr-FR copy is accepted (assertion strengthened to cover shipped locale, not weakened).

### Evidence (real)
- `pnpm -s test` (full): EXIT 0 (final run `/tmp/ticketify_test_full4.txt` ended with `9 passed, 0 failed` for the last suite `test-budget-currency-mismatch`; no FAIL lines; only pre-existing expected stderr/log noise from some harnesses). Prior run confirmed the only real RED was `test-i18n-pro-keys` (6 failures) caused by fr-FR token drift; fixed, then `test-i18n-boot-splash-keys` 1 semantic-guard failure for FR term; fixed; full suite green.
- `pnpm -s typecheck`: exit 0.
- `pnpm -s lint`: exit 0 errors, 64 warnings (all pre-existing; none in touched fr-FR files).
- `git diff --check`: clean.
- Focused harnesses (all pass): `node scripts/test-i18n-catalog-parity.mjs` → 70 passed, 0 failed; `node scripts/test-i18n-init.mjs` → 13 passed, 0 failed; `node scripts/test-legal-content.mjs` → 25 passed, 0 failed; `node scripts/test-legal-links.mjs` → 33 passed, 0 failed; `node scripts/test-i18n-detector.mjs` → 25 passed, 0 failed; `node scripts/test-detector-regional.mjs` → 75 passed, 0 failed.
- Mirrors byte-stable: `node scripts/generate-legal-markdown.mjs` regenerated; `git diff --name-only -- docs/legal/fr-FR` empty.
- Interim pins confirmed: full-locale TOTAL 973 (en/es-419/pt-BR) / fr-FR 975 (973 base + 2 draftNotice) = 18 namespaces; fr-FR legal 75 leaves (73 content + 2 draftNotice), draftNotice present on privacy+terms; es-ES 67 total / settingsLanguage 9; pt-PT settingsLanguage 2; es-AR settingsLanguage `{}`; es-ES 46 divergent leaves + SHA-256 pins unchanged (parity harness green). it-IT STILL typed-only: no it-IT catalog/config/picker/chain entries; legal-urls + test-legal-links keep the slice-1 it-IT URL entries.
- fr-FR voice: informal "tu/ton/ta/tes" present; no "vous/votre/vos" (scripted check). Legal deck carries France markers (RGPD/CNIL, Paris) and draftNotice.

### Files (this slice delta)
- `src/i18n/locales/fr-FR/*.json` (18 namespaces, new)
- `src/i18n/config.ts`, `src/i18n/stores/useLocaleStore.ts`, `src/i18n/storage/localeSecureStore.ts`, `src/app/settings/language.tsx` (fr-FR wiring)
- `src/i18n/locales/en|es-419|es-ES|pt-BR|pt-PT/settingsLanguage.json` (fr-FR label; es-AR unchanged `{}`)
- `scripts/lib/i18n-chain.mjs`, `scripts/generate-legal-markdown.mjs`, `scripts/test-i18n-catalog-parity.mjs`, `scripts/test-i18n-init.mjs`, `scripts/test-legal-content.mjs`, `scripts/test-legal-links.mjs`, `scripts/test-i18n-pro-keys.mjs`, `scripts/test-i18n-boot-splash-keys.mjs`
- `docs/legal/fr-FR/privacy.md`, `docs/legal/fr-FR/terms.md` (generated)
- `openspec/config.yaml` (fr-FR listed; it-IT noted next)
- `openspec/changes/add-fr-it-locales/apply-progress.md` (this record)

### Risks / follow-ups
- fr-FR pro paywall/token drift was present in the uncommitted catalog; fixed to match runtime contracts ({{trialDays}}/{{priceAfterTrial}}/{{date}}/{{price}}). Other fr-FR token-shape drifts remain where code intentionally passes no interpolation (onboarding demo mockups `step2.*`/`dayLabel`, `errors.scan.quotaExceeded`, `pro.autoRenewalNotice`, `pro.planSelectedA11y`) — these match the FR copy style but differ from en token shapes; they are not asserted by the full suite and not part of the fr-FR wiring contract. Flag for native-review/copy pass.
- Structural: change exceeds 400-line budget (data-heavy catalog slice) — recorded as accepted slice delivery (single coherent fr-FR unit) per task instruction; no `size:exception` commit needed beyond this note.
- it-IT deferred (next slice): add it-IT catalog + config/picker/chain + mirrors + harness coverage; keep fr-FR pins stable.

## Slice 3 — it-IT catalog + legal + wiring (final apply slice)

Branch: `feat/add-fr-it-locales` (same branch).
Base HEAD at start of this slice: `89768a4 docs(sdd): record fr-FR catalog slice 2 apply progress`.
Mode: verification/finish pass over generated catalogs + runtime wiring; commits local only (no push/PR).

### Scope
In: all 18 `src/i18n/locales/it-IT/*.json` catalogs (full 974-leaf set, legal 73 content leaves + 2 `draftNotice`), localized it-IT labels in every other shipped `settingsLanguage.json` (es-AR remains `{}`), runtime wiring (`config.ts`, `useLocaleStore.ts`, `localeSecureStore.ts`, `settings/language.tsx`), generated `docs/legal/it-IT/{privacy,terms}.md`, final `openspec/config.yaml` locale list, harness corrections, and final verification evidence.

Out (manual/release-gated): native-device QA (6.4), human native-speaker + legal sign-off and draft-notice removal (6.5). `node scripts/test-legal-release.mjs` remains expected BLOCKED while fr-FR/it-IT drafts exist.

### Correctness fixes during this slice
- `scripts/test-i18n-init.mjs`: replaced `i18next.removeResource` (not available in i18next 26) with an isolated probe namespace + `removeResourceBundle('en', probeNamespace)`; fallback assertion is unchanged.
- `scripts/test-i18n-init.mjs` / `test-i18n-catalog-parity.mjs`: corrected `FR_FR_LABEL_BY_LOCALE.it-IT` and expected it-IT label from the wrong French UI string `Italien (Italie)` to `Francese (Francia)` (the Italian label for French). Existing labels are unchanged: it-IT label for fr-FR is `Italien (Italie)`.
- Generated it-IT legal section `id` values restored from `en`; machine translation had translated/emptied them (`terms.sections[3].id` became `''`).
- `scripts/generate-legal-markdown.mjs`: stale comment corrected from six to seven hosted mirror locales (functional `MIRROR_LOCALES` already included it-IT from slice 2).

### TDD Cycle Evidence (strict mode; data-authoring gated by harnesses per tasks.md)
| Task | Test File | Layer | Safety Net | RED | GREEN | TRIANGULATE | REFACTOR |
|------|-----------|-------|------------|-----|-------|-------------|----------|
| 2.1 | `scripts/test-i18n-catalog-parity.mjs` | Unit (Node harness) | prior 70/0 | ✅ Written; observed `973 !== 974`, missing `settingsLanguage.it-IT`, empty legal section id | ✅ 72/0 | ✅ 5 full locales + es-ES/pt-PT/es-AR sparse shapes + labels | ✅ Clean |
| 2.2 | `scripts/test-i18n-init.mjs` | Integration (render + store) | prior 13/0 | ✅ Written; observed missing it-IT selection/label/fallback assertions | ✅ 17/0 | ✅ 9 picker values, 8 labels, missing-key fallback | ✅ Clean; replaced unsupported `removeResource` with isolated `removeResourceBundle` probe |
| 2.4 | `scripts/test-legal-content.mjs` | Integration (render + mirror) | prior 25/0 | ✅ Written; observed `mirror missing: docs/legal/it-IT/privacy.md` | ✅ 26/0 | ✅ 10 mirrors + byte-stable regen + verbatim sections | ✅ Clean |
| 1.5 / 1.4 runtime | `scripts/test-i18n-init.mjs`, `scripts/test-i18n-catalog-parity.mjs` | Integration + Unit | prior green | ✅ Harnesses pinned 9 values + it-IT resources before wiring | ✅ 17/0 and 72/0 | ✅ `changeLanguage('it-IT')`, secure-store allow-list, chain fallback | ✅ Clean |
| 3.x / 4.x catalog + legal data | parity/legal harnesses | Data-authoring gate | prior green | ➖ Not classic RED (per tasks.md data-authoring note) | ✅ 72/0 + 26/0 | ✅ key-set/leaf-count/label/jurisdiction/draft assertions | ✅ Clean |

Test summary: focused harnesses all green; layer usage Unit + Integration (no E2E in this slice); no approval-test refactor; no new pure functions.

### Evidence (real)
- `node scripts/test-i18n-catalog-parity.mjs`: 72 passed, 0 failed. Full locales en/es-419/pt-BR/fr-FR/it-IT each 18 files / 974 leaves; es-ES 129 (10 settingsLanguage), pt-PT 3 settingsLanguage, es-AR `{}`; es-ES 46 divergent leaves and SHA pins unchanged.
- `node scripts/test-i18n-init.mjs`: 17 passed, 0 failed (nine picker values, all labels, it-IT selection, en fallback).
- `node scripts/test-legal-content.mjs`: 26 passed, 0 failed (10 mirrors, byte-stable regeneration, verbatim sections).
- `node scripts/test-legal-links.mjs`: 33 passed, 0 failed.
- `node scripts/test-i18n-pro-keys.mjs`: 11 passed, 0 failed.
- `node scripts/test-i18n-boot-splash-keys.mjs`: 5 passed, 0 failed.
- `node scripts/test-i18n-detector.mjs`: 25 passed, 0 failed; `node scripts/test-detector-regional.mjs`: 75 passed, 0 failed.
- `pnpm -s typecheck`: exit 0.
- `pnpm -s test`: exit 0; final suite `9 passed, 0 failed`; no FAIL lines in full output.
- `pnpm -s lint`: exit 0, 64 pre-existing warnings, 0 errors (none blocking).
- `git diff --check`: clean.
- `node scripts/generate-legal-markdown.mjs`: regenerated; docs/legal/it-IT mirrors byte-stable.
- `node scripts/test-legal-release.mjs`: expected BLOCKED (fr-FR/it-IT `draftNotice` present) — pre-legal-review state, not a CI gate.

### Copy / review notes
- Italian uses informal `tu/tuo/tua/tuoi/tue`; no formal `Lei/Suo/Sua` in shipped copy.
- it-IT legal deck uses Italy framing (`Garante`, `tribunali di Roma`) and `tickettify@gmail.com`; `draftNotice` exact copy: `Questo documento è una bozza in attesa di revisione legale. La versione definitiva sarà pubblicata dopo l'approvazione legale.`
- Structural-review exception applies: ~1,250 lines of it-IT JSON catalogs + 2 legal mirrors are mechanical data reviewed by parity/count/generator gates; reasoning-bearing code/tests remain well under the 800-line budget.

### Files (this slice delta)
- `src/i18n/locales/it-IT/*.json` (18 namespaces, new).
- `src/i18n/locales/{en,es-419,es-ES,pt-BR,pt-PT,fr-FR,it-IT}/settingsLanguage.json` (localized it-IT labels; es-AR unchanged `{}`).
- `src/i18n/config.ts`, `src/i18n/stores/useLocaleStore.ts`, `src/i18n/storage/localeSecureStore.ts`, `src/app/settings/language.tsx` (it-IT runtime + picker wiring).
- `scripts/test-i18n-init.mjs`, `scripts/test-i18n-catalog-parity.mjs`, `scripts/generate-legal-markdown.mjs`.
- `docs/legal/it-IT/privacy.md`, `docs/legal/it-IT/terms.md` (generated).
- `openspec/config.yaml`, `openspec/changes/add-fr-it-locales/apply-progress.md`, `openspec/changes/add-fr-it-locales/tasks.md`.
