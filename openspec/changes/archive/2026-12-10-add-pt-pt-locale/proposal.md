# Proposal: Add pt-PT Locale

## Intent

Add European Portuguese (`pt-PT`) as a sixth shipped locale so Portugal users see a natural, Portugal-register UI (informal "tu") instead of Brazilian copy. The detector currently routes every `pt-*` tag to `pt-BR`; this change makes detection region-aware for Portuguese while preserving `pt-BR` as the default for all other Portuguese tags.

## Scope

### In Scope
- Ship `pt-PT` as a sparse override over `pt-BR` for 17 namespaces; `legal` is a full pt-PT (Portugal / EU-GDPR) translation.
- Region-aware Portuguese detection (`pt-PT`/`pt_PT` -> `pt-PT`; any other `pt-*` -> `pt-BR`) and fallback chain `pt-PT -> pt-BR -> en`.
- Register/update i18n wiring, secure-store override union, and Settings > Language picker (`settingsLanguage` labels in all catalogs).
- Generalize Spanish-only viability helpers to a Portuguese-aware model; add `pt-PT` to parity/detector/init harnesses as a sparse override (not full 971-leaf).
- Locale formatting/currency: reuse existing `pt-PT` Intl path and `PT -> EUR` region mapping (no format engine change).

### Out of Scope
- French (`fr`) or any other new language.
- European Spanish (`es-ES`) changes; do not touch `es-ES` SHA pins.
- Creating `pt-PT` catalog files in this proposal step (design/specs/tasks drive them).
- Backend, locale-column, or legal-publishing workflow changes.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `app-i18n`: add `pt-PT` to supported locales, resources, fallback map, override/picker, and locale label keys.
- `locale-catalog-hierarchy`: extend hierarchy with `pt-PT` as a sparse override of `pt-BR`; `legal` fully owned by `pt-PT`; enforce subset/parity rules.
- `spanish-regional-detection`: rename/generalize detection contract to cover Portuguese region resolution (pt-PT vs other pt-*) while keeping Spanish/English behavior unchanged.

## Approach

Mirror the existing Spanish base+override pattern for Portuguese: `pt-BR` remains the full base; `pt-PT` carries only divergent leaves plus a full `legal` namespace. Update the pure detector to branch on Portuguese region, extend `FALLBACK_LNG`/`RESOURCES`/`SUPPORTED_*`/store override types, and add the picker option. Rework viability helpers from Spanish-specific to locale-family-aware so Portuguese overrides are validated consistently. Update harnesses to enumerate `pt-PT` and assert sparse-subset + legal completeness/value coverage.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/i18n/detector.ts` | Modified | Add `pt-PT` type/constant; region-aware `pt` branch; generalize viability/fallback helpers for Portuguese. |
| `src/i18n/config.ts` | Modified | Import/register 18 `pt-PT` namespaces; extend `SUPPORTED_LOCALE_TAGS`, `RESOURCES`, `FALLBACK_LNG`. |
| `src/i18n/stores/useLocaleStore.ts` | Modified | Extend `LocaleOverride` union and resolve/initialization to accept `pt-PT`. |
| `src/i18n/storage/localeSecureStore.ts` | Modified | Allow persisted `pt-PT` override value. |
| `src/app/settings/language.tsx` | Modified | Add `pt-PT` option/label key in fixed picker order; localize label via `settingsLanguage`. |
| `src/i18n/locales/pt-PT/**` | New (later) | 18 namespace JSON files (17 sparse overrides + full `legal`). Not created in this proposal. |
| `src/i18n/locales/*/settingsLanguage.json` | Modified | Add `pt-PT` language-name label in every existing catalog. |
| `scripts/test-i18n-catalog-parity.mjs` | Modified | Include `pt-PT` as sparse override; pin full `legal` completeness for `pt-PT`; keep full-locale counts for en/es-419/pt-BR. |
| `scripts/test-i18n-detector.mjs` | Modified | Assert `pt-PT`/`pt_PT` routing and `pt`/`pt-BR`/`pt-AO` -> `pt-BR`. |
| `scripts/test-i18n-init.mjs`, `scripts/test-detector-regional.mjs` | Modified | Enumerate `pt-PT` in supported/fallback/resource expectations. |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Legal copy is wrong for Portugal/EU-GDPR register | Med | Ship full `pt-PT` `legal` namespace; flag mandatory human legal review before release. |
| Mixed pt-PT/pt-BR strings confuse users | Med | Sparse-override + `pt-PT -> pt-BR -> en` fallback; parity subset checks; manual QA on pt-PT device. |
| Existing pt-PT-device users see behavior change (now `pt-PT`, not `pt-BR`) | Med | Intentional; cover with detector tests and release note; `pt-BR` remains selectable override. |
| Spanish-only viability helpers regress Spanish handling | Low | Generalize with explicit per-family config; keep existing es-AR/es-ES assertions green. |

## Rollback Plan

Revert the change set (detector/config/store/storage/picker/catalog/parity commits) to restore `pt-* -> pt-BR` routing and five-locale wiring. Because catalogs are bundled and locale is a client-only override, rollback is a standard app release with no data migration.

## Dependencies

- Existing `pt-BR` catalog as the inheritance base (source of truth for non-divergent leaves).
- Human legal review for the `pt-PT` `legal` namespace (Portugal/EU-GDPR).
- No new packages; uses current i18next/expo-localization/Intl stack.

## Success Criteria

- [ ] On a `pt-PT` device (or `pt-PT` override), UI resolves `pt-PT -> pt-BR -> en` and shows Portugal-register copy.
- [ ] On `pt`/`pt-BR`/`pt-AO` devices, behavior remains `pt-BR`.
- [ ] `pt-PT` legal namespace is fully translated and passes parity; other `pt-PT` namespaces are valid sparse subsets of `pt-BR`.
- [ ] Settings > Language offers `pt-PT`; label renders correctly in all existing catalogs.
- [ ] `pnpm test` passes, including updated detector/init/parity harnesses; no `es-ES` SHA pins changed.
