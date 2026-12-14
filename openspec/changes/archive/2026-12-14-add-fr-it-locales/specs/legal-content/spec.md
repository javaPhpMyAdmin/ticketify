## 4. legal-content (Modified)

### MODIFIED Requirement: Localized Content Parity

The `legal` namespace SHALL define `privacy` and `terms` in all eight catalogs: `es-419` source of truth; `en`, `pt-BR`, `fr-FR`, `it-IT` full localizations; `es-AR`/`es-ES` sparse regional overrides; `pt-PT` a complete European-Portuguese deck. `fr-FR` and `it-IT` SHALL each ship **73** legal leaves and SHALL NOT introduce a leaf absent from the full-catalog legal key set. Every leaf SHALL be non-empty.
(Previously: Five catalogs; French and Italian legal did not exist.)

#### Scenario: Parity holds across eight catalogs

- GIVEN the eight legal catalogs
- WHEN the harness compares key sets
- THEN every full catalog carries the same 73 leaves and every value is non-empty

#### Scenario: fr-FR and it-IT legal are complete

- GIVEN `fr-FR/legal.json` and `it-IT/legal.json`
- WHEN counted
- THEN each has exactly 73 leaves matching the full-catalog legal tree

#### Scenario: Divergence is reported by locale and key

- GIVEN a catalog missing a legal leaf or holding an empty value
- WHEN parity runs
- THEN it fails naming the locale and key

### ADDED Requirement: France and Italy jurisdiction decks with a draft gate

The `fr-FR` legal deck SHALL carry France jurisdiction markers (RGPD framing and CNIL/Commission Nationale de l'Informatique et des Libertés reference) and the `it-IT` deck SHALL carry Italy jurisdiction markers (Garante per la protezione dei dati personali). Both decks SHALL be produced as an AI draft, pass native-speaker QA, and remain marked **draft** until a human legal review signs off. Release verification MUST be blocked while either deck still carries its draft notice; human sign-off SHALL clear the notice.

#### Scenario: France deck carries RGPD/CNIL markers

- GIVEN `fr-FR/legal.json`
- WHEN the privacy/terms bodies are read
- THEN they reference RGPD and CNIL in the French jurisdiction context

#### Scenario: Italy deck carries Garante markers

- GIVEN `it-IT/legal.json`
- WHEN the privacy/terms bodies are read
- THEN they reference the Garante per la protezione dei dati personali

#### Scenario: Draft gate blocks release

- GIVEN `fr-FR` or `it-IT` legal still carries `draftNotice`
- WHEN release verification runs
- THEN the release is blocked

#### Scenario: Human review clears the gate

- GIVEN human legal review has approved both decks
- WHEN `draftNotice` is removed and the harness re-runs
- THEN the draft gate passes

### MODIFIED Requirement: Hosted Markdown Mirror

The legal text SHALL be mirrored under `docs/legal/{locale}/{privacy,terms}.md` for the seven locales with hosted documents: `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `fr-FR`, `it-IT`. The harness SHALL assert **14** non-empty mirror files. The generator SHALL emit each locale from its RESOLVED catalog. `pt-PT` intentionally has no hosted mirror (recorded; it resolves to the `en` URL in `legal-links`). `fr-FR` and `it-IT` SHALL each ship their own two mirrors.
(Previously: Ten mirrors across five locales; French and Italian mirrors did not exist.)

#### Scenario: Fourteen mirrors exist and are non-empty

- GIVEN mirror generation ran
- WHEN `docs/legal/` is listed
- THEN 14 `{locale}/{doc}.md` files exist across the seven hosted locales and are non-empty

#### Scenario: fr-FR and it-IT mirrors are present

- GIVEN `docs/legal/fr-FR/{privacy,terms}.md` and `docs/legal/it-IT/{privacy,terms}.md`
- WHEN read
- THEN all four exist and match the resolved catalogs

#### Scenario: Sparse overrides are resolved, not raw

- GIVEN `es-AR`/`es-ES` sparse legal
- WHEN their mirrors are generated
- THEN the documents are complete via the base chain

---
