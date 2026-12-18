# Proposal: Add German (de-DE) Locale

## Intent

German-speaking users (DE, AT, CH, LI) currently fall back to English because `de-DE` is unsupported. Ship one full `de-DE` locale with a formal `Sie` register across UI and legal copy. The fr/it rollout established a reusable single-locale pattern and all extension points are known. Outcome: German users get a coherent first-party experience; existing locales keep their pre-existing copy and formatting unchanged. Target situations: first launch on a `de-*` device (including bare `de`) and manual override in Settings.

## Scope

### In Scope

- Full 18-namespace catalog in formal `Sie`; picker label `Deutsch`.
- Detection: `de-*` and bare `de` -> `de-DE`; fallback `de-DE:['en']`.
- Wiring: config/resources/tags, store union, secure-store allow-list, picker row (appended after `it-IT`), `settingsLanguage` label cascade.
- German legal deck with `draftNotice`, `docs/legal/de-DE` mirrors, own Pages URLs.
- Harness updates: parity counts/SHA pins, chain, detector/init, legal content/links/release/generator.

### Out of Scope

- `de-AT`/`de-CH` variants; currency or format-logic changes (DACH region map already maps DE/AT -> EUR, CH/LI -> CHF).
- Changes to pre-existing leaf values in existing locales; final legal approval; new packages; migrations/backend work.

## Capabilities

### New Capabilities

- None.

### Modified Capabilities

- `app-i18n`: de-DE resources, detection, picker, labels, formal register.
- `locale-catalog-hierarchy`: full self-contained catalog, 18 namespaces, fallback chain, tags.
- `spanish-regional-detection`: de resolution; de-DE is no longer an unsupported -> en example.
- `legal-content`: German deck, draft gate, mirrors (14 -> 16 files).
- `legal-links`: 18 URL entries, de-DE own paths.

## Approach

Approach A (recommended): mirror archived `add-fr-it-locales` as a single-locale rollout, no runtime architecture change. Reviewable slices, stacked-to-main, 800-line budget; no PRs created in this phase:

- A: wiring + detection + harness contract.
- B: full de-DE catalog + legal + generated mirrors + label cascade.
- C: legal URLs/generator/release-gate/docs polish.

Edge cases: unsupported tags still fall back to `en`; DACH currency stays region-driven; long German compounds are smoke-tested on tight layouts; legal ships DRAFT and is release-blocked, not CI-blocked; sparse cascade keeps `es-AR/settingsLanguage` `{}` while `pt-PT` gains a `de-DE` label.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/i18n/detector.ts`, `config.ts` | Modified | Detection, imports, tags, fallback |
| `useLocaleStore.ts`, `localeSecureStore.ts`, `app/settings/language.tsx` | Modified | Union, allow-list, picker row |
| `src/i18n/locales/de-DE/*.json` | New | 18 namespaces, `Sie`, legal draft |
| `src/i18n/locales/*/settingsLanguage.json` | Modified | `de-DE` label; `es-AR` stays `{}` |
| `src/lib/legal-urls.ts`, `docs/legal/de-DE/**` | Modified/New | URLs, generated mirrors |
| `scripts/**`, `scripts/lib/i18n-chain.mjs` | Modified | Parity/pins, chain, legal, detector |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| `Sie`/`Ihr`/`Ihnen` register drift | High | Register glossary + consistency pass |
| German string overflow; PR #237 (head `51b1e4a`) was open and its fix was not present in the de-DE baseline (`85f8a08` original, `12f742a` final verification) | High | Visual German long-string/review-title smoke not executed; release/sign-off gate especially before PR #237 is merged; no review-title UI code changed by this change; avoid existing copy changes |
| Legal accuracy / jurisdiction | Med | `draftNotice`, release-only gate, human legal review |
| Harness/pin churn | Med | Update harnesses in slice A, satisfy with data in slice B |
| Umlaut/eszett encoding | Low | UTF-8 JSON, ASCII punctuation in code/docs, byte-stability checks |
| Scope creep to `de-AT`/`de-CH` | Low | Single tag; document region-currency sufficiency |

## Rollback Plan

Revert the stacked PR set. Client-only override, no migration; `de-*` returns to `en`.

## Dependencies

- Native-speaker QA and human legal review; no new packages.

## Success Criteria

- [ ] `de-*`/`de` resolve to `de-DE`; unsupported tags still resolve to `en`; picker persists and live-switches.
- [ ] Parity and legal harnesses pass at updated counts; no pre-existing leaf value or SHA pin changed; the only existing-locale edit is the new `de-DE` `settingsLanguage` label.
- [ ] Legal ships DRAFT with `draftNotice`; release gate blocked while `pnpm test` stays green.
- [ ] `pnpm test` and `pnpm typecheck` pass.
