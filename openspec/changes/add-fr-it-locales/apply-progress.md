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
