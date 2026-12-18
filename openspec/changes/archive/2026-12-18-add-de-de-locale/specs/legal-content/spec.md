# Delta for Legal Content

## MODIFIED Requirements

### Requirement: Localized Content Parity

The `legal` namespace SHALL define `privacy` and `terms` in all nine catalogs: `es-419` source of truth; `en`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE` full localizations; `es-AR`/`es-ES` sparse regional overrides; `pt-PT` a complete European-Portuguese deck. `de-DE` SHALL ship **73 content leaves** matching the full-catalog legal key set, plus `draftNotice` on privacy and terms while draft (75 total expanded leaves), the same draft shape as `fr-FR`/`it-IT`. It SHALL NOT introduce a leaf absent from the full-catalog legal key set. Every leaf SHALL be non-empty.
(Previously: Eight catalogs; German legal did not exist.)

#### Scenario: Parity holds across nine catalogs

- GIVEN the nine legal catalogs
- WHEN the harness compares key sets
- THEN every full catalog carries the same legal content key set and every value is non-empty

#### Scenario: de-DE legal is complete

- GIVEN `de-DE/legal.json`
- WHEN counted
- THEN it has 73 content leaves matching the full-catalog legal key set, plus `draftNotice` on privacy and terms while draft (75 total expanded leaves)

#### Scenario: Divergence is reported by locale and key

- GIVEN a catalog missing a legal leaf or holding an empty value
- WHEN parity runs
- THEN it fails naming the locale and key

### Requirement: Hosted Markdown Mirror

The legal text SHALL be mirrored under `docs/legal/{locale}/{privacy,terms}.md` for the eight locales with hosted documents: `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `fr-FR`, `it-IT`, `de-DE`. The harness SHALL assert **16** non-empty mirror files. The generator SHALL emit each locale from its RESOLVED catalog. `pt-PT` intentionally has no hosted mirror (recorded; it resolves to the `en` URL in `legal-links`). `de-DE` SHALL ship its own two mirrors.
(Previously: Fourteen mirrors across seven locales; German mirrors did not exist.)

#### Scenario: Sixteen mirrors exist and are non-empty

- GIVEN mirror generation ran
- WHEN `docs/legal/` is listed
- THEN 16 `{locale}/{doc}.md` files exist across the eight hosted locales and are non-empty

#### Scenario: de-DE mirrors are present

- GIVEN `docs/legal/de-DE/{privacy,terms}.md`
- WHEN read
- THEN both exist and match the resolved `de-DE` catalog

#### Scenario: Sparse overrides are resolved, not raw

- GIVEN `es-AR`/`es-ES` sparse legal
- WHEN their mirrors are generated
- THEN the documents are complete via the base chain

## ADDED Requirements

### Requirement: German legal deck uses formal Sie and carries a draft gate

The `de-DE` legal deck SHALL use the formal `Sie` register consistently. The deck SHALL be produced as an AI draft and SHALL carry a `draftNotice` until a human legal review signs off. Release verification MUST be blocked while the `de-DE` deck still carries its draft notice; `pnpm test` and CI SHALL remain green because the gate is release-only. Human sign-off SHALL clear the notice.

#### Scenario: German legal copy uses Sie

- GIVEN `de-DE/legal.json` and generated `docs/legal/de-DE/*.md`
- WHEN the privacy/terms bodies are read
- THEN they use `Sie`/`Ihr`/`Ihnen` forms and do not use informal `du`

#### Scenario: Draft notice blocks release but not CI

- GIVEN `de-DE` legal still carries `draftNotice`
- WHEN release verification runs
- THEN the release is blocked
- AND `pnpm test` remains green

#### Scenario: Human review clears the gate

- GIVEN human legal review has approved the German deck
- WHEN `draftNotice` is removed and the harness re-runs
- THEN the draft gate passes
