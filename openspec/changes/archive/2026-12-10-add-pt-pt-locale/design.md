# Design: Add pt-PT Locale

## Technical Approach

Mirror the shipped Spanish base+override pattern for Portuguese. `pt-BR` stays the full 971-leaf base; `pt-PT` is a **sparse override** for 17 namespaces plus a **fully translated `legal`** namespace (Portugal / EU-GDPR, informal "tu"). Detection becomes region-aware for Portuguese only: `PT` → `pt-PT`, every other `pt-*` → `pt-BR`. Wiring (types, resources, fallback map, store, secure-store, picker) extends the existing five-locale constants; the pure detector keeps `resolveRegionCode` as the single region parser. No format-engine change: region `PT` already maps to `EUR` in `REGION_DEFAULT_CURRENCY`. Spanish/English behavior is untouched.

## Architecture Decisions

### Decision: Generalize viability helpers with explicit sets, not a family registry

| Option | Tradeoff | Decision |
|--------|----------|----------|
| A. Explicit sets: `RATIO_GATED_OVERRIDES={es-AR,es-ES}`, `UNCONDITIONALLY_SHIPPED={pt-PT}`, bases `{es-419,pt-BR}` | ~6 lines; es-AR/es-ES math byte-identical | **Chosen** |
| B. Full `BASE_OF`/family registry object | More general for a 7th locale, but more code and new indirection | Rejected (YAGNI) |

`isRegionalizable` is a plain `SUPPORTED_LOCALES` membership guard — widening the union/array makes it accept `pt-PT` for free; no Spanish coupling to remove. `meetsRegionalViability` is the only Spanish-coupled function: bases return `true`; `pt-PT` returns `true` unconditionally (see wrinkle below); ratio-gated overrides keep the two-bar test; `en`/unknown return `false`; degenerate inputs return `false` for overrides only. **Wrinkle**: because `legal` is full, pt-PT divergence ratios are meaningless — the decision already ships it, so the gate must not decide it. Returning `true` for `pt-PT` is the honest encoding of "shipped unconditionally".

### Decision: Sparse override + full `legal` (not a full pt-PT catalog)

| Option | Tradeoff | Decision |
|--------|----------|----------|
| A. Sparse 17 namespaces + full `legal` over `pt-BR` | Small bundle; inherited leaves read as pt-BR; legal is genuinely different document (jurisdiction) | **Chosen** |
| B. Full pt-PT (971 leaves) | ~2x pt-PT bytes; duplicates identical leaves; drift vs pt-BR | Rejected |
| C. Sparse everywhere incl. legal | Legal is a jurisdiction rewrite, not a diff; partial legal = legal risk | Rejected |

### Decision: `settingsLanguage` label placement follows the existing inheritance shape

Add the `pt-PT` label physically to `en`, `es-419`, `es-ES`, `pt-BR`, `pt-PT`. `es-AR/settingsLanguage.json` stays `{}` and resolves the label through the `es-419` fallback — matching its existing whole-namespace inheritance (`es-ES` is the byte-identical full-copy exception; `es-AR` is the inherited case). Parity asserts the *resolved* label per active locale rather than requiring a physical key in `es-AR`.

### Decision: Detector reuses `resolveRegionCode` unchanged

`pt` branch only adds a region comparison; `resolveRegionCode` (explicit-`regionCode`-wins, underscore-normalizing) is untouched and still shared with `detectDefaultCurrency`.

## Data Flow

**Boot (pt-PT device):**

```
getLocales()[0] {languageTag:'pt-PT', regionCode:'PT'}
  → detectLocale('pt-PT','PT') → resolveRegionCode → 'PT' → 'pt-PT'
useLocaleStore.hydrate(): getStoredOverride()→null ⇒ 'auto'
  → resolveActiveLocale('auto') → detectLocale(...) → 'pt-PT'; set activeLocale
I18nProvider → initI18n(): i18next.init({ lng:'pt-PT',
  fallbackLng:{'pt-PT':['pt-BR','en']}, resources, supportedLngs:6 })
isInitialized → render → t(key): pt-PT leaf, else pt-BR, else en
```

**Settings change while running:**

```
tap "Português (Portugal)" → setOverride('pt-PT')
  → state {override:'pt-PT', activeLocale:'pt-PT'}
  → i18next.changeLanguage('pt-PT') (live re-render, no restart)
  → setStoredOverride('pt-PT') → SecureStore
next cold start: getStoredOverride()→'pt-PT' (ALLOWED) → active pt-PT
```

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `src/i18n/detector.ts` | Modify | `SupportedLocale`/`SUPPORTED_LOCALES` += `pt-PT`; region-aware `pt` branch; `PORTUGUESE_BASE`/`PORTUGUESE_LOCALES`; `PLURAL_SECOND_PERSON['pt-PT']=' (tu)'`; generalize `meetsRegionalViability`; `FALLBACK_CHAIN['pt-PT']=['pt-BR','en']` |
| `src/i18n/config.ts` | Modify | 18 `pt-PT` JSON imports; `SUPPORTED_LOCALE_TAGS`/`RESOURCES`/`FALLBACK_LNG` += `pt-PT` |
| `src/i18n/stores/useLocaleStore.ts` | Modify | `LocaleOverride` += `'pt-PT'` (INITIAL/`resolveActiveLocale`/`hydrate` unchanged — type widens) |
| `src/i18n/storage/localeSecureStore.ts` | Modify | `ALLOWED` += `'pt-PT'` |
| `src/app/settings/language.tsx` | Modify | `OPTIONS` += `pt-PT` after `pt-BR`; extend `labelKey` literal union |
| `src/i18n/locales/{en,es-419,es-ES,pt-BR}/settingsLanguage.json` | Modify | Add `"pt-PT"` label; `es-AR` stays `{}` (inherits) |
| `src/i18n/locales/pt-PT/**` | Create (apply) | 17 sparse + full `legal` (73 leaves) |
| `scripts/test-i18n-catalog-parity.mjs` | Modify | Add `pt-PT` (sparse subset + legal-completeness + label); keep `es-ES` SHA pins |
| `scripts/test-i18n-detector.mjs` | Modify | Flip `pt-PT`→`pt-PT`; add `pt_PT`, `pt`, `pt-AO` cases |
| `scripts/test-detector-regional.mjs` | Modify | `FALLBACK_CHAIN['pt-PT']===['pt-BR','en']`; `pt-PT` in `SUPPORTED_LOCALES`; chains end `en` |
| `scripts/test-i18n-init.mjs` | Modify | Enumerate `pt-PT` resource; `changeLanguage('pt-PT')` |

Bundle cost: 18 extra Metro JSON modules — 17 tiny sparse files + one ~73-leaf `legal`, comparable to `es-ES/legal`.

## Interfaces / Contracts

```ts
// detector.ts — only the region comparison is new; resolver is reused.
case 'pt':
  return resolveRegionCode(region, regionCode) === 'PT' ? 'pt-PT' : 'pt-BR';

export const PORTUGUESE_BASE: SupportedLocale = 'pt-BR';
export const PORTUGUESE_LOCALES: readonly SupportedLocale[] = ['pt-BR', 'pt-PT'];

const RATIO_GATED_OVERRIDES = new Set<SupportedLocale>(['es-AR', 'es-ES']);
const UNCONDITIONALLY_SHIPPED = new Set<SupportedLocale>(['pt-PT']);
// meetsRegionalViability: es-419|pt-BR→true; pt-PT→true; ratio-gated → two-bar; else→false
```

## Testing Strategy

| Layer | What | Approach |
|-------|------|----------|
| Unit (detector) | `pt-PT`/`pt_PT`/`pt`+`regionCode=PT`→`pt-PT`; `pt`/`pt-BR`/`pt-AO`→`pt-BR`; es/en unchanged | `test-i18n-detector.mjs`, `test-detector-regional.mjs` |
| Unit (viability) | bases true, `pt-PT` true, `en` false, ratio-gated preserved | new cases in `test-detector-regional.mjs` |
| Integration (catalog) | pt-PT subset of pt-BR; `legal` complete (73); labels resolve; es-ES pins unchanged | `test-i18n-catalog-parity.mjs` |
| Integration (boot) | `pt-PT` resource loads; fallback `pt-PT→pt-BR→en`; `changeLanguage('pt-PT')` | `test-i18n-init.mjs` |

## Migration / Rollout

No data migration. Catalogs are bundled; locale is a client-only override. Existing `pt-PT`-device users intentionally move from `pt-BR` to `pt-PT` (release note). `pt-BR` remains selectable. Rollback = revert commits.

## Open Questions

- [ ] Native-speaker review of the divergent-leaf set and full `legal` (Portugal/EU-GDPR, "tu") before release — non-blocking for design.
