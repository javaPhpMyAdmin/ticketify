## Exploration: add-de-de-locale

### Current State
- The app ships 8 locales: `en`, `es-419` (base), `es-AR` (sparse override), `es-ES` (sparse override), `pt-BR`, `pt-PT` (sparse override), `fr-FR`, `it-IT` (`src/i18n/detector.ts`, `src/i18n/config.ts`, `src/i18n/locales/`).
- Locale detection is language/region-aware only where needed: `pt-PT` vs `pt-BR`, Spanish `es-AR`/`es-ES`/`es-419`. `fr-* -> fr-FR` and `it-* -> it-IT` collapse by language; unknown tags fall back to `en` (`detectLocale`).
- Fallback chains are explicit in both runtime and tests: regional locales inherit base then `en` (`es-AR/es-ES -> es-419 -> en`, `pt-PT -> pt-BR -> en`), full single-region locales fall back to `en` (`fr-FR`, `it-IT`). `scripts/lib/i18n-chain.mjs` mirrors this and is the source used by parity/legal harnesses.
- Runtime wiring is manual and exhaustive: `config.ts` imports 18 JSON namespaces per locale and builds `SUPPORTED_LOCALE_TAGS`, `FALLBACK_LNG`, and `RESOURCES`; `useLocaleStore`/`localeSecureStore` allow-list the locale union; `app/settings/language.tsx` renders a fixed option list/label-key union.
- Catalog shape is pinned by `scripts/test-i18n-catalog-parity.mjs` (authoritative expanded-flatten count): full locales ship 18 files; `en`/`es-419`/`pt-BR` = 974 leaves, `fr-FR`/`it-IT` = 976 leaves (interim draft legal decks, +2 `draftNotice` leaves), `pt-PT` sparse = 359 leaves (own `settingsLanguage` labels), `es-AR` sparse = 75 leaves (empty `settingsLanguage`), `es-ES` sparse = 129 leaves (full `settingsLanguage`) with 46 SHA-pinned divergent leaves.
- Legal content is bundled as `legal.json` (privacy/terms sections + consent gate strings, 12 top-level leaves per full legal catalog; draft decks include `draftNotice`). `scripts/generate-legal-markdown.mjs` resolves catalogs through fallback chains and emits deterministic mirrors to `docs/legal/{locale}/{privacy,terms}.md`; draft notice drives DRAFT vs FINAL header. `scripts/test-legal-release.mjs` is release-only and fails while any shipped catalog has `draftNotice` (not part of `pnpm test`).
- Legal links (`src/lib/legal-urls.ts`) point to GitHub Pages mirrors per locale; `pt-PT` intentionally points to `en` because no hosted `pt-PT` mirror exists. `scripts/test-legal-links.mjs` pins URL map and legal copy goldens.
- Currency is region-driven, not locale-driven (`src/i18n/detector.ts` + `src/i18n/device-currency.ts`). DACH is already mapped: `DE -> EUR`, `AT -> EUR`, `CH -> CHF`, `LI -> CHF`. `detectDefaultCurrency()` uses resolved region code; no formatter/currency-catalog change is needed for de-DE.

### Affected Areas
- `src/i18n/detector.ts` — add `de-DE` to `SupportedLocale`, `SUPPORTED_LOCALES`, `detectLocale` (`de-*` and bare `de`), and `FALLBACK_CHAIN` (`de-DE -> ['en']`); no DACH region map changes.
- `src/i18n/config.ts` — add 18 `de-DE` namespace imports, `SUPPORTED_LOCALE_TAGS`, `FALLBACK_LNG`, and `RESOURCES` entry.
- `src/i18n/stores/useLocaleStore.ts` — extend `LocaleOverride` union.
- `src/i18n/storage/localeSecureStore.ts` — extend `ALLOWED` override set.
- `src/app/settings/language.tsx` — add `de-DE` option and label-key union; fixed picker order decision needed (append after `it-IT` mirrors fr/it pattern).
- `src/i18n/locales/de-DE/*.json` (18 files) — new full catalog; formal `Sie` register; complete legal deck with `draftNotice`.
- `src/i18n/locales/*/settingsLanguage.json` (all existing shipped locales, including `pt-PT` sparse labels; `es-AR` stays `{}` and inherits) — add localized `de-DE` label.
- `src/lib/legal-urls.ts` — add de-DE privacy/terms URLs to own hosted mirrors.
- `docs/legal/de-DE/privacy.md` and `docs/legal/de-DE/terms.md` — generated deterministic mirrors (DRAFT while draftNotice exists).
- `scripts/lib/i18n-chain.mjs` — add `de-DE` to `LOCALES` and `FALLBACK_CHAIN` (full locale, not sparse like pt-PT).
- `scripts/test-i18n-catalog-parity.mjs` — add de-DE to full/shipped locale sets, fallback/label maps, expected counts (full catalog +2 draft legal leaves while draft), and keep es-ES SHA pins unchanged.
- `scripts/test-i18n-init.mjs`, `scripts/test-i18n-detector.mjs`, `scripts/test-detector-regional.mjs` — detection/fallback/init/picker assertions for `de-DE`.
- `scripts/test-legal-content.mjs`, `scripts/test-legal-links.mjs`, `scripts/test-legal-release.mjs`, `scripts/generate-legal-markdown.mjs` — include de-DE in shipped/mirror locale lists, URL goldens, draft-status consistency, and generated mirror coverage.
- `package.json` test wiring — no new script expected; existing harnesses cover de-DE once updated.
- `openspec/config.yaml` — locale list in context should include `de-DE` when the change lands.

### Approaches
1. **Mirror `add-fr-it-locales` as a single-locale full rollout (recommended)** — follow archived fr/it slice boundaries, but for one locale: (A) wiring + detection + harness contract, (B) de-DE full catalog + legal + mirrors + settingsLanguage label cascade, (C) legal URLs/generator/release-gate/doc touchups.
   - Pros: matches proven repo pattern; keeps reasoning changes reviewable; isolates mechanical catalog data; reuses existing draft/legal gate model; no runtime architecture change.
   - Cons: still high-churn (18 namespace files + label cascade + harness pins); cross-slice coupling in parity/legal tests requires careful sequencing.
   - Effort: Medium.

2. **One-shot PR with all code + full de-DE catalog + mirrors** — land everything together.
   - Pros: no temporary harness scaffolding; simplest mental model.
   - Cons: large diff dominated by JSON/mirror data; higher review risk; harder to isolate a translation/legal defect.
   - Effort: Medium (implementation) / High (review).

### Recommendation
Use Approach 1. Treat `de-DE` as a full locale parallel to `fr-FR`/`it-IT` (not a sparse override, not a DACH variant family): add `de-* -> de-DE` detection with fallback to `en`, keep currency region-based (DE/AT/CH/LI already correct), ship 18 namespaces in formal `Sie`, add `draftNotice` legal copy plus generated `docs/legal/de-DE` mirrors, and keep `test:legal-release` as the release-only blocker. Follow the archived `add-fr-it-locales` structure, but size it for one locale and split by reasoning vs mechanical data to control review load.

### Risks
- High: Formal-register drift (`Sie`/`Ihr`/`Ihnen`) across UI and legal text; inconsistent tone will read as product defect. Mitigation: define a short register glossary and run a focused consistency pass before QA.
- High: German string length/compound nouns can overflow tight mobile layouts (buttons, chips, onboarding, review title). PR #237 (head `51b1e4a`) was open and its review-title fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification). Mitigation: smoke-test key screens with de-DE, avoid changing existing locale copy, and keep the visual smoke as a release/sign-off gate, especially before PR #237 is merged. No review-title UI code was changed by this change.
- Medium: Legal accuracy/jurisdiction for Germany (and German-language legal expectations for DACH users) is review-sensitive. Mitigation: ship with `draftNotice`, keep release gate release-only, require human legal review before clearing draft.
- Medium: Harness/pin churn is easy to miss (`catalog-parity` counts, `i18n-chain` LOCALES, legal URL/link/content/release tests, generator mirror locale list, settingsLanguage label maps for all locales). Mitigation: update harnesses in the wiring slice first, then satisfy them with catalog/mirror data.
- Low: Umlauts/eszett encoding or ASCII punctuation regressions in source artifacts. Mitigation: keep JSON/code UTF-8, use ASCII punctuation in code/docs artifacts, and rely on existing parity/generator byte-stability checks.
- Low: Scope creep into `de-AT`/`de-CH`. Mitigation: keep only `de-DE` locale tag and document region-currency behavior as already sufficient.

### Ready for Proposal
Yes. The codebase already has a clear fr/it precedent and all required extension points are identified. Proposal should lock slice boundaries (wiring/harness, de-DE catalog+legal+mirrors, release/docs polish), confirm de-DE label placement in picker order, and capture the legal-review gate (draftNotice + release-only gate) as a release blocker, not a CI blocker.
