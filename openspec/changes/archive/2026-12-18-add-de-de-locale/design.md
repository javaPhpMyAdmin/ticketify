# Design: Add de-DE Locale

## Technical Approach

Add one full locale (`de-DE`) mirroring the fr/it rollout. No runtime architecture change: extend pure detector, i18n config/resources, locale store/secure-store allow-list, settings picker, legal URLs, mirror generator, and node harnesses. `de-DE` ships 18 namespaces with formal `Sie`; `legal` carries `draftNotice` on privacy/terms (+2 leaves over non-draft full catalogs, same draft shape as fr/it). Currency/format logic untouched (DACH map already resolves DE/AT->EUR, CH/LI->CHF).

## Architecture Decisions

### Decision: Full locale, language-level detection

| Option | Tradeoff | Decision |
|--------|----------|----------|
| A. Full `de-DE`; `de-*`/bare `de` -> `de-DE` | Coherent UX; mirrors fr/it; one case path | **Chosen** |
| B. Sparse over `en` | Mixed-language UI | Rejected |
| C. Add `de-AT`/`de-CH` | Extra catalogs/review, no request | Rejected (YAGNI) |

`resolveRegionCode` unchanged. Bare `de` collapses to `de-DE`. Unknown tags -> `en`; fallback `de-DE:['en']`.

### Decision: Formal `Sie` register

| Option | Tradeoff | Decision |
|--------|----------|----------|
| A. Formal `Sie` in UI + legal draft | Consistent, safe for finance/legal | **Chosen** |
| B. Informal `du` | Friendlier but risky/inconsistent | Rejected |

Glossary (all de-DE UI + legal draft): `Sie/Ihr/Ihre/Ihren/Ihnen`; formal imperatives ("Bitte geben Sie ... ein"). No `du/dein/dir/dich/euch`. Keep brands and `{{...}}` interpolations intact.

### Decision: Wiring by extension

| Option | Tradeoff | Decision |
|--------|----------|----------|
| Extend existing constants/unions/maps | Minimal diff; `LEGAL_URLS` Record enforces exhaustiveness | **Chosen** |
| New locale-registration abstraction | YAGNI for 1 locale | Rejected |

## Data Flow

```text
getLocales()[0] {languageTag:'de-DE'|'de-AT'|'de', regionCode?}
  -> detectLocale() normalizes -> language 'de' -> 'de-DE'
hydrate(): stored override wins; 'auto' -> resolveActiveLocale() -> 'de-DE'
initI18n(): lng activeLocale; supportedLngs+=de-DE; fallbackLng 'de-DE':['en']; resources+=de-DE
t(key): de-DE leaf -> en
Settings: tap Deutsch -> setOverride('de-DE') -> changeLanguage + secure-store persist
Legal: de-DE legal catalog renders; draftNotice -> draft banner (no screen code change)
```

## Interfaces / Contracts

- `SupportedLocale` / `LocaleOverride` += `'de-DE'`.
- `SUPPORTED_LOCALES` / `SUPPORTED_LOCALE_TAGS`: append `de-DE` after `it-IT`.
- `FALLBACK_LNG` / detector `FALLBACK_CHAIN`: `'de-DE': ['en']`.
- `LEGAL_URLS` exhaustive `de-DE` URL per document.
- `settingsLanguage` key `de-DE` label `Deutsch`; picker row after `it-IT`.

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `src/i18n/detector.ts` | Modify | type/tag, `case 'de'`, fallback chain |
| `src/i18n/config.ts` | Modify | 18 de-DE imports; tag/resources/fallback |
| `src/i18n/stores/useLocaleStore.ts` | Modify | extend `LocaleOverride` |
| `src/i18n/storage/localeSecureStore.ts` | Modify | allow-list `de-DE` |
| `src/app/settings/language.tsx` | Modify | label key + option after `it-IT` |
| `src/lib/format.ts` | Modify (Slice A) | add `de-DE` to `FormatDateLocale` + date/relative-day records with correct German strings/formats (type-complete adapter) |
| `src/lib/legal-urls.ts` | Modify (Slice A) | add own de-DE privacy/terms Pages URLs (type-complete adapter) |
| `src/i18n/locales/en/settingsLanguage.json` | Modify (Slice A) | add minimal typed `settingsLanguage.de-DE` label key so typecheck passes; remaining locale label cascade in B |
| `src/i18n/locales/de-DE/*.json` | Create (Slice B) | 18 namespaces, `Sie`, legal draftNotice |
| `src/i18n/locales/*/settingsLanguage.json` | Modify (Slice B) | add `de-DE` label in remaining locales only; `es-AR` stays `{}` |
| `docs/legal/de-DE/{privacy,terms}.md` | Create (Slice B) | generated DRAFT mirrors |
| `scripts/generate-legal-markdown.mjs` | Modify | add `de-DE` to `MIRROR_LOCALES` |
| `scripts/lib/i18n-chain.mjs` | Modify | add `de-DE` to `LOCALES`/`FALLBACK_CHAIN` |
| `scripts/test-i18n-catalog-parity.mjs` | Modify | full/shipped sets, label pins/cascade, diff guard |
| `scripts/test-i18n-detector.mjs` | Modify | `de-DE/de-AT/de` -> `de-DE`; unknown -> `en` |
| `scripts/test-detector-regional.mjs` | Modify | de routing + fallback ends `en` |
| `scripts/test-i18n-init.mjs` | Modify | resource/load/changeLanguage + 10-option picker |
| `scripts/test-legal-content.mjs` | Modify | 8 locales / 16 mirrors, draft consistency |
| `scripts/test-legal-links.mjs` | Modify | de-DE URL + golden values |
| `scripts/test-i18n-expo-config.mjs` | Modify (if present) | supportedLngs/count assertions |
| `openspec/config.yaml` | Modify | locale context mentions de-DE |

## Testing Strategy

| Layer | What | Approach |
|-------|------|----------|
| Unit | `de-DE/de-AT/de-CH/de-LI/de` -> `de-DE`; unknown -> `en`; fallback `['en']` | detector + detector-regional harnesses |
| Unit | allow-list accepts/persists `de-DE`; `auto` resolves de-* | init/store harness |
| Unit (Slice A adapters) | `FormatDateLocale`/date+relative-day records accept `de-DE` with correct German strings/formats; `LEGAL_URLS` exhaustive for de-DE; typed `settingsLanguage:de-DE` key resolves | `pnpm typecheck` + targeted format/legal/i18n-init assertions |
| Integration | 18 namespaces; authoritative post-change expanded-flatten totals: non-draft full `en/es-419/pt-BR`=975, draft full `fr-FR/it-IT`=977, new `de-DE` full + draft legal=977, sparse `pt-PT`=360, sparse `es-ES`=130, `es-AR`=75 unchanged (`settingsLanguage` stays `{}`); only new leaf in existing catalogs is `settingsLanguage.de-DE`; no pre-existing leaf value or SHA pin changes | catalog-parity harness |
| Integration | picker shows `Deutsch` after `it-IT` (10 options), live switch + persistence | i18n-init/language harness |
| Integration | 16 mirrors, DRAFT banner when draftNotice, byte-stable regen, own de-DE URLs, pt-PT still -> en | legal-content/links + generator no-op |
| Build/Release | `pnpm test` + `pnpm typecheck` green; release gate blocked while draftNotice exists (release-only) | local/CI + existing release gate |

TDD strict RED->GREEN (`pnpm test`). Slice A: harness contract + wiring + type-complete adapters (fail then pass); A.3 evidence includes `pnpm typecheck` green. Slice B: full catalog/legal draft/mirrors + remaining label cascade satisfies parity/content. Slice C: release/docs/config polish and final verification (de-DE URLs already present from A). PR #237 was open (head `51b1e4a`) and its review-title fix was not present in the de-DE baselines (`85f8a08` original, `12f742a` final verification); no review-title UI code was changed by this change, and the visual German long-string smoke remains a release/sign-off gate.

## Migration / Rollout

No migration. Bundled catalogs; client-only SecureStore override. de-* users move from `en` to `de-DE` intentionally. Rollback = revert stacked PRs (C->A); de-* falls back to `en`. No feature flag.

## Slices (stacked-to-main)

| Slice | Scope | Verification / risk |
|-------|-------|---------------------|
| A | Detector+config+store+storage+picker wiring + harness contract + type-complete adapters (`format.ts` de-DE date/relative-day records, `legal-urls.ts` de-DE URLs, minimal typed `settingsLanguage.de-DE` key) | `pnpm test` + `pnpm typecheck` green; low-medium, small code/data for type completeness (no full catalog) |
| B | `de-DE` 18-namespace catalog + legal draft + label cascade (remaining locales) + generated mirrors | parity/content green; high volume, mechanical (structural review) |
| C | Generator/docs/config/release polish + final verification (de-DE URLs already present from A; verify only) | links/content/release checks + full test/typecheck; low |

Chained PRs recommended: Yes. 400-line budget risk: A Low, B High (mechanical data), C Low. Each slice autonomous, typecheck-green, and reversible.

## Risks / Tradeoffs

- German overflow on tight UI (PR #237 was open, head `51b1e4a`; fix not in the de-DE baselines) -> visual smoke remains a release/sign-off gate; no review-title UI code changed by this change; no unrelated copy edits.
- `Sie` register drift -> apply glossary + consistency pass.
- Legal accuracy (DRAFT) -> `draftNotice`, release-only gate, human legal review before release.
- Harness/pin churn -> contract-first in A, data satisfies in B.
- Slice A carries small de-DE date/URL/label-key data to keep PR 1 typecheck-green; it does not ship the full de-DE catalog (that stays in B).
- Umlaut/eszett encoding -> UTF-8 JSON, ASCII punctuation in code/docs, generator byte-stability.

## Open Questions

- [ ] Native-speaker QA for formal `Sie` across all 18 namespaces (release-blocking quality).
- [ ] Human legal review of de-DE privacy/terms before clearing `draftNotice` (release-blocking).
