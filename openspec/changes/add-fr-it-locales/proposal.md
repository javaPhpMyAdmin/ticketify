# Proposal: Add French (fr-FR) and Italian (it-IT) Locales

## Intent

fr/it devices fall back to English. Ship `fr-FR` and `it-IT` as full locales (UI, formatting, legal), reusing `pt-PT`. Translation (~2×1045 leaves) is the main effort.

## Scope

### In Scope

- Two full catalogs: 18 namespaces, ~972 leaves; legal 73 each.
- Detection: any `fr-*`→`fr-FR`, `it-*`→`it-IT`; fallback to `en`.
- Wiring: config/resources/tags, store union, secure-store allow-list, picker, labels.
- EUR for FR/BE/LU/IT via the existing map (no formatter change).
- France (RGPD/CNIL) and Italy (Garante) legal decks, mirrors, URLs.
- Update parity/detector/init/format/legal harnesses/pins.

### Out of Scope

- `fr-CA`, `it-CH`, other languages; formal register; `types.ts`, backend, data migration; `pt-PT` mirror.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `app-i18n`: resources/detection/picker/labels.
- `locale-catalog-hierarchy`: full catalogs, uniform namespaces.
- `spanish-regional-detection`: fr/it resolution.
- `legal-content`: decks/mirrors.
- `legal-links`: URLs/parity.

## Approach

| Decision | Choice |
|----------|--------|
| Catalog shape | Two FULL locales; no base; ~2×1045 leaves |
| Detection | Language-level; no country variants |
| Register | Informal `tu` both, matching `pt-PT` |
| Currency | EUR via existing map; formatter untouched |
| Mirrors | Ship `docs/legal/{fr-FR,it-IT}` mirrors, Pages URLs, `i18n-chain` entries |
| Pins | Full 972→974; `es-ES` 127→129; `pt-PT` +2; freeze 46 `es-ES` SHA pins |
| Gates | AI draft → native-speaker QA → human legal review; legal ships draft |

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/i18n/detector.ts` | Modified | Types, detection, fallback |
| `src/i18n/config.ts` | Modified | 36 imports, tags, map |
| `stores/useLocaleStore.ts`, `storage/localeSecureStore.ts` | Modified | Override union/allow-list |
| `app/settings/language.tsx` | Modified | Two rows, label keys |
| `src/i18n/locales/{fr-FR,it-IT}/**` | New | 18 full namespaces each |
| `src/i18n/locales/*/settingsLanguage.json` | Modified | Two labels |
| `src/lib/legal-urls.ts`, `docs/legal/{fr-FR,it-IT}/**` | Modified/New | URLs plus 4 mirrors |
| `scripts/**`, `scripts/lib/i18n-chain.mjs` | Modified | Harness expectations, chain |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Translation tone drift | High | Native-speaker QA gate |
| Legal inaccuracy | Med | Human legal review gate |
| Pin cascade | Med | Update pins; freeze `es-ES` SHA pins |
| Oversized PRs | High | Auto-forecast; chained PRs under 800 lines |

## Rollback Plan

Revert the PR set. Client-only override, no migration; `fr-*`/`it-*` return to `en`.

## Dependencies

- Native-speaker QA and human legal review (gates); no new packages.

## Success Criteria

- [ ] `fr-*`/`it-*` resolve correctly; `en` fallback intact.
- [ ] Parity and legal completeness pass at pinned counts.
- [ ] Picker labels, persistence, and live re-render work.
- [ ] `pnpm test`/`pnpm typecheck` pass; no `es-ES` SHA pin changed.
