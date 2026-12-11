# Design: Add fr-FR and it-IT Locales

## Technical Approach

Add two **full** locales (`fr-FR`, `it-IT`) that mirror the existing full-locale pattern (`en`, `es-419`, `pt-BR`): 18 namespaces, 974 leaves each, plus a fully translated `legal` deck (73 leaves each) written for the French (RGPD/CNIL) and Italian (Garante) jurisdictions. Detection becomes region-aware for French and Italian only, exactly as `pt` already is: `fr-*` → `fr-FR`, `it-*` → `it-IT`, base `fr`/`it` included, every other variant collapses to the base. `fr-FR`/`it-IT` fall back to `en` only. Wiring (detector, resources, fallback map, store, secure-store, settings picker) extends the existing constants; the pure detector keeps `resolveRegionCode` as the single region parser and the `REGION_DEFAULT_CURRENCY` map unchanged (FR/BE/LU/IT already resolve to `EUR`). No format-engine change; no `types.ts` change (the `ResourceNamespaceMap` base is `es-419`, not a locale list). The two legal decks ship as **draft** — AI-drafted, native-speaker QA'd, gated behind human legal review before release — and `pt-PT` remains the sole no-mirror exception.

## Architecture Decisions

### Decision 1: Two full locales, not sparse overrides

| Option | Tradeoff | Decision |
|--------|----------|----------|
| A. Full 974-leaf catalogs (all 18 namespaces) | Whole UI genuinely localized; no mixed-language surface; matches `en`/`es-419`/`pt-BR` | **Chosen** |
| B. Sparse over `en` | Small bundle but ~1,900 inherited English leaves leak into a "French" selection — unacceptable | Rejected |
| C. Sparse over another Romance language so strings "feel" local | Wrong jurisdiction, mixed vocabulary, no honest source of truth | Rejected |

French and Italian have no shipped base to borrow from, so a sparse override has no coherent inheritance target. Full catalogs are the only honest shape.

### Decision 2: Language-level routing only; no `fr-CA`/`it-CH`

| Option | Tradeoff | Decision |
|--------|----------|----------|
| A. `fr-*`→`fr-FR`, `it-*`→`it-IT`; base `fr`/`it`→base; `X` = any variant | 2 `case` lines, mirrors the `pt` pattern | **Chosen** |
| B. Ship `fr-CA` / `it-CH` | Additional catalogs, no request, no source strings | Rejected (YAGNI) |

`resolveRegionCode` is reused untouched (explicit `regionCode` wins, `_`→`-` normalization) — same helper `detectDefaultCurrency` uses. `fr`/`it` with no region collapse to the base exactly like `pt`.

### Decision 3: `settingsLanguage` labels follow the existing inheritance shape

Add the `fr-FR` + `it-IT` labels physically to every **full** locale (`en`, `es-419`, `pt-BR`, `fr-FR`, `it-IT`), to `es-ES` (byte-identical full copy of the 8-leaf map), and to `pt-PT` (ships only the labels for locales it can select). `es-AR/settingsLanguage.json` stays `{}` and resolves both labels through the `es-419` fallback — the same inherited case it already is. Parity asserts the **resolved** label per active locale, never a physical key in `es-AR`.

Picker order is fixed: `auto, en, es-419, es-AR, es-ES, pt-BR, pt-PT, fr-FR, it-IT` (the two new locales append after `pt-PT`).

### Decision 4: `scripts/lib/i18n-chain.mjs` becomes the 7-locale harness source; pt-PT stays excluded

`i18n-chain.mjs` currently lists `LOCALES=['en','es-419','es-AR','es-ES','pt-BR']` and a `FALLBACK_CHAIN` without `pt-PT`. Add `fr-FR` and `it-IT` to **both** (7 locales), because the spec requires them in `i18n-chain` and because every full-catalog key-parity harness (`test-i18n-pro-keys`, `test-i18n-onboarding-keys`, `test-i18n-boot-splash-keys`, `test-auth-screens`, `test-manual-screen`) imports `LOCALES` and must cover the new full locales. Since `fr-FR`/`it-IT` are full, key-set parity against `pt-BR` passes without per-key allowlists. `pt-PT` stays **out** of `LOCALES` deliberately: `test-legal-content.mjs` derives `MIRROR_LOCALES = LOCALES`, so including `pt-PT` would demand a mirror it intentionally does not have.

| Option | Tradeoff | Decision |
|--------|----------|----------|
| A. Widen `LOCALES`/`FALLBACK_CHAIN` to 7, keep `pt-PT` out | One source of truth; full-locale harnesses gain coverage for free | **Chosen** |
| B. Leave `LOCALES` at 5, hardcode fr/it in each harness | Duplicated locale lists, drift risk, misses the spec's `i18n-chain` gate | Rejected |

**Ripple that must be handled:** widening `LOCALES` makes `test-legal-links.mjs` iterate `fr-FR`/`it-IT` in its `GOLDEN_SETTINGS_LEGAL` / `GOLDEN_AUTH_LEGAL` value tables, which throw on an undefined locale entry. Add French/Italian golden values for `legalSectionTitle`, `privacyPolicy`, `termsConditions`, `signUpLegalPrefix`, `signUpLegalAnd`. No other `LOCALES` consumer pins per-locale values (they assert key sets / non-empty resolved copy, which full catalogs satisfy).

### Decision 5: Legal ships draft, with a status-consistent generator and a real release gate

Both decks carry `draftNotice` (jurisdiction-correct). The mirror generator currently stamps `FINAL status` unconditionally; change it to derive the status: `draftNotice` present → `DRAFT status` + the notice body, absent → `FINAL status`. `test-legal-content` then asserts **consistency** (draft ⇒ DRAFT banner, final ⇒ FINAL banner) rather than the current inverted "no draft anywhere," which would otherwise fail on fr/it. The release block is a separate, explicit gate (see Test Strategy) so ordinary `pnpm test` stays green while drafts exist, and only release verification fails until human review clears them. `LEGAL_VERSION` is reused (drafts inherit the current version); clearance is a one-line removal of `draftNotice` per deck, after which the generator flips the banner to FINAL automatically.

### Decision 6: Mirrors and Pages URLs, with `pt-PT` kept as the no-mirror exception

Add `docs/legal/fr-FR/{privacy,terms}.md` and `docs/legal/it-IT/{privacy,terms}.md` (14 mirrors total, up from 10). `legal-urls.ts` uses an exhaustive `Record<LegalDocument, Record<SupportedLocale, string>>`, so widening `SupportedLocale` **forces** compiler-enforced entries for both new locales — no silent omission. `pt-PT` keeps pointing at the `en` URL (unchanged). `generate-legal-markdown.mjs` has its own hardcoded `MIRROR_LOCALES` (5); extend it to 7.

### Decision 7: Preserve every existing pin; only the acceptance-count pins move

Frozen while adding fr/it: the 46 `es-ES` divergent-leaf SHA pins, the `es-ES`/`pt-PT`/`es-AR` structure, and full-locale completeness semantics. Moving pins: full-locale total `972→974` (two labels only), `es-ES` total `127→129` and `settingsLanguage 8→10`, `pt-PT` `settingsLanguage 1→3`; `es-AR` total stays `75`, `settingsLanguage` stays `{}`. A diff guard asserts the only full-catalog change is `settingsLanguage.fr-FR` + `settingsLanguage.it-IT`.

## Data Flow

**Boot (fr-FR device, no stored override):**

```
getLocales()[0] {languageTag:'fr-FR', regionCode:'FR'}
  → detectLocale('fr-FR','FR') → resolveRegionCode → 'FR' → language 'fr' → 'fr-FR'
useLocaleStore.hydrate(): getStoredOverride()→null ⇒ 'auto'
  → resolveActiveLocale('auto') → 'fr-FR'; set activeLocale
I18nProvider → initI18n(): i18next.init({ lng:'fr-FR',
  fallbackLng:{'fr-FR':['en'],'it-IT':['en']}, resources, supportedLngs:8 })
t(key): fr-FR leaf, else en
```

**Settings change while running:** tap `Français (France)` → `setOverride('fr-FR')` → `changeLanguage('fr-FR')` (live) → `setStoredOverride('fr-FR')` → SecureStore. Next cold start reads `'fr-FR'` (allow-listed). Same path for `it-IT`.

**Legal render (draft):** `LegalScreen` renders the active locale's `legal` namespace via `t()`; the fr/it decks carry `draftNotice`, so the existing draft branch shows the banner automatically — **no `LegalScreen` code change**.

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `src/i18n/detector.ts` | Modify | `SupportedLocale`/`SUPPORTED_LOCALES` += `fr-FR`,`it-IT`; add `case 'fr'`/`case 'it'` (region → base); `FALLBACK_CHAIN` += `fr-FR`/`it-IT` → `['en']`. Viability sets untouched (fr/it are full, never passed to the ratio gate; `isRegionalizable` accepts them by membership). `PLURAL_SECOND_PERSON` untouched. |
| `src/i18n/config.ts` | Modify | 36 JSON imports; `SUPPORTED_LOCALE_TAGS` = `['en','es-419','es-AR','es-ES','pt-BR','pt-PT','fr-FR','it-IT']`; `RESOURCES` + `FALLBACK_LNG` blocks |
| `src/i18n/stores/useLocaleStore.ts` | Modify | `LocaleOverride` += `'fr-FR' \| 'it-IT'` (logic unchanged; type widens) |
| `src/i18n/storage/localeSecureStore.ts` | Modify | `ALLOWED` += both |
| `src/app/settings/language.tsx` | Modify | `OPTIONS` += `fr-FR`,`it-IT` after `pt-PT`; extend `labelKey` literal union |
| `src/lib/legal-urls.ts` | Modify | Add `fr-FR`/`it-IT` URL entries per doc (exhaustive Record forces it); `pt-PT` stays `en` |
| `src/features/legal/components/LegalScreen.tsx` | None | Draft branch already surfaces fr/it banners |
| `src/i18n/types.ts` | None | `ResourceNamespaceMap` base is `es-419`, not a locale list |
| `src/i18n/locales/{en,es-419,pt-BR,es-ES,pt-PT}/settingsLanguage.json` | Modify | Add `"fr-FR"`,`"it-IT"` labels; `es-AR` stays `{}` |
| `src/i18n/locales/fr-FR/**` | Create | 18 full catalogs (974 leaves), informal *tu* |
| `src/i18n/locales/it-IT/**` | Create | 18 full catalogs (974 leaves), informal *tu* |
| `scripts/lib/i18n-chain.mjs` | Modify | `LOCALES` += both (7); `FALLBACK_CHAIN` += both → `['en']`; keep `pt-PT` out |
| `scripts/test-i18n-catalog-parity.mjs` | Modify | ALL/FULL/SHIPPED_LOCALES += both; full `974`; `es-ES` `129`/`10`; `pt-PT` labels `3`; add fr/it completeness + label cascade + legal 73 + only-two-labels diff guard; frozen 46 SHA pins unchanged |
| `scripts/test-i18n-detector.mjs` | Modify | `fr-FR→fr-FR`; `fr-CA/fr-BE/fr→fr-FR`; `it-IT→it-IT`; `it-CH/it→it-IT`; `de-DE→en` |
| `scripts/test-detector-regional.mjs` | Modify | fr/it routing; `FALLBACK_CHAIN` ends `en`; add fr/it to language-level cases |
| `scripts/test-i18n-init.mjs` | Modify | fr/it resource + `changeLanguage`; 9-value picker; label resolution + pt-PT carries fr/it |
| `scripts/test-legal-content.mjs` | Modify | 7 locales / 14 mirrors; status-consistent FINAL/DRAFT assertion; draft gate |
| `scripts/test-legal-links.mjs` | Modify | `URL_LOCALE_TAGS` += fr/it (own URLs); flip `fr-FR` fallback test to own URL; add fr/it golden settings/auth values (`Langue`/`Lingua`, `Confidentialité`/`Informativa sulla privacy`, `Conditions`/`Termini`, etc.) |
| `scripts/generate-legal-markdown.mjs` | Modify | `MIRROR_LOCALES` → 7; derive DRAFT/FINAL status from `draftNotice` |
| `docs/legal/{fr-FR,it-IT}/{privacy,terms}.md` | Create | Generated mirrors (draft banner) |
| `openspec/config.yaml` | Modify | Locale context line → eight shipped locales |

## Translation Approach

1. Translate from `en` (canonical) into `fr-FR` and `it-IT`, namespace by namespace, key-for-key — no key invention, no key omission. Reuse the existing `legal` structure (section ids/order identical; 73 leaves).
2. Legal copy is jurisdiction-specific, not a literal translation: FR uses RGPD/CNIL framing and Paris courts; IT uses Garante framing and Rome courts. Both carry `draftNotice`.
3. QA gate: native-speaker pass on every namespace + the legal deck (terminology, register — informal *tu* throughout, no formal *vous/Lei*), then human legal review. Draft banners persist until that review signs off; removal of `draftNotice` is the release switch.
4. Parity is the mechanical contract: full 974-leaf completeness, label cascade, legal 73, draft-status consistency.

## Testing Strategy

| Layer | What | Approach |
|-------|------|----------|
| Unit (detector) | `fr-FR/fr-CA/fr`→`fr-FR`; `it-IT/it-CH/it`→`it-IT`; `de-DE`/unknown→`en` | `test-i18n-detector.mjs`, `test-detector-regional.mjs` |
| Unit (fallback) | `fallbackLng.fr-FR = it-IT = ['en']`; all chains terminate `en`; regional sibling rule still Spanish-only | `test-detector-regional.mjs` |
| Integration (catalog) | Full 974 leaves ×2; only `settingsLanguage.fr-FR`/`.it-IT` added vs prior; `es-ES` `129`/`10`; `pt-PT` labels `3`; `es-AR` `75`/`{}`; 46 es-ES SHA pins frozen | `test-i18n-catalog-parity.mjs` |
| Integration (legal) | 7 locales, 73 leaves, section order; 14 mirrors; DRAFT banner iff `draftNotice`; byte-identical regen; 8-locale URL map incl. own fr/it URLs; `pt-PT`→en URL | `test-legal-content.mjs`, `test-legal-links.mjs` |
| Integration (boot) | fr/it resources load; fallback→`en`; `changeLanguage('fr-FR'/'it-IT')`; 9-option picker order; labels resolve from every active locale | `test-i18n-init.mjs` |
| Release gate | Fails while either deck still has `draftNotice` (release-only, **not** in `pnpm test`) | `scripts/test-legal-release.mjs` (new, tiny) |

Acceptance check: `pnpm test && pnpm typecheck` green; `node scripts/generate-legal-markdown.mjs` is a no-op diff; the release gate fails until legal review.

## PR Slicing Plan

`stacked-to-main`, two stacked PRs, each green at its tip (a locale cannot pass parity until its full catalog exists, so slicing must be per-locale end-to-end). Within each PR, split commits into **data** (catalog + legal + generated mirrors) and **wiring** (code + harnesses + pins) for reviewability — intermediate commits need not be green; the PR tip is the review/merge unit.

| Slice | Contents | Est. changed lines |
|-------|----------|-------------------|
| PR 1 — fr-FR | Code wiring for `fr` + fr catalogs (974) + fr legal (73) + `label fr-FR` in 5 maps + `i18n-chain`/harness `fr` updates + 2 fr mirrors | ~330 code/tests, ~1,250 data (mechanical) |
| PR 2 — it-IT | Code wiring for `it` + it catalogs (974) + it legal (73) + `label it-IT` in 5 maps + harness `it` updates + 2 it mirrors | ~330 code/tests, ~1,250 data (mechanical) |
| PR 3 — release gate (optional) | `test-legal-release.mjs` + `release:legal` wiring | ~60 |

**Review-budget forecast:** the 800-line cap is honored for *reasoning-bearing* code+tests (~330 lines/slice, well under). Locale catalogs, legal decks, and generated mirrors are high-churn mechanical data (~1,250 lines/slice) reviewed structurally (key parity, leaf counts, draft banner) rather than line-by-line — this is the same class the repo already generates/tests. If a strict 800-line **total** cap is mandated, split each locale PR into a catalog-data PR and a wiring+mirrors PR using a temporary parity allowlist; that adds harness churn, so the recommended stance is the code/data split with structural data review.

## Migration / Rollout

No data migration. Catalogs are bundled; locale is a client-only override. Existing `fr-*`/`it-*`-device users intentionally move from `en` to `fr-FR`/`it-IT` (release note). `en` remains selectable and fully functional. Legal fr/it stay draft-bannered until native + human legal review; the release gate blocks until cleared. Rollback = revert the locale commits (selection falls back to `en`); the frozen SHA pins and `ct`/`es`/`pt` behavior are untouched.

## Open Questions

- [ ] Native-speaker QA and human legal review of the FR/IT `legal` decks (draft) — **release-blocking**, not design-blocking.
- [ ] Confirm the release gate's CI wiring (new `release:legal` script vs. an existing release profile) — recommend a standalone script, kept out of `pnpm test`.
