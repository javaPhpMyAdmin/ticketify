# Legal Content Specification

> **Archived 2026-09-19** from change `legal-compliance`. All 4 requirements (REQ-1..REQ-4: in-app screens, localized parity, hosted Markdown mirror, no runtime fetch) and the 3 acceptance gates are implemented and verified. See `openspec/changes/archive/2026-09-19-legal-compliance/archive-report.md` for the merge history (PR #118 U1 DB+config → PR #119 U2 in-app content → PR #121 U3 mirror → PR #122 U4 consent → PR #123 U5 gate → PR #120 U6 URLs) and the open follow-ups (legal copy still DRAFT pending legal review; live PostgREST client→definer check noted).

## Purpose

Bundled in-app Privacy Policy and Terms screens in all five locales (`es-419` Spanish source of truth; `en` and `pt-BR` full catalogs; `es-AR` and `es-ES` sparse regional overrides resolved through the `es-419` fallback chain), rendered as static, scrollable React Native text — no webview, no runtime fetch. The same text is mirrored to GitHub Pages Markdown so the store-required hosted URLs and the in-app document share one source of truth. Text updates ship with app releases.

## Requirements

### Requirement: In-App Legal Screens

The system MUST provide two in-app routes, `/legal/privacy` and `/legal/terms`, rendering the document for the active locale as scrollable text under a document-title header, with back navigation to the originating screen. The routes MUST be reachable without a session and without consent acceptance (pre-auth sign-up links, the consent gate, and profile rows all open them) and MUST be deep-linkable.

#### Scenario: Open from sign-up without a session

- GIVEN an unauthenticated user on the sign-up screen
- WHEN the user taps the Privacy Policy footer link
- THEN the app routes to `/legal/privacy` in the active locale
- AND no session or consent acceptance is required

#### Scenario: Open from the consent gate

- GIVEN a gated user with no current-version acceptance rows
- WHEN the user taps Terms on the gate
- THEN `/legal/terms` opens in the active locale
- AND back returns to the gate without recording acceptance

#### Scenario: Long document scrolls

- GIVEN a document longer than the viewport
- WHEN the user scrolls
- THEN the content scrolls and the header remains visible

### Requirement: Localized Content Parity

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

### Requirement: Hosted Markdown Mirror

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

### Requirement: No Runtime Fetch

The app MUST bundle legal content and MUST NOT fetch or render legal documents from the network at runtime.

#### Scenario: Offline document access

- GIVEN the app is offline
- WHEN the user opens `/legal/terms`
- THEN the bundled text renders normally

### Requirement: France and Italy jurisdiction decks with a draft gate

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


## Acceptance Gates

1. `/legal/privacy` and `/legal/terms` render scrollable localized content pre-auth and while gated.
2. `legal` namespace parity passes for all five catalogs, with regional overrides subset to `es-419`.
3. Ten non-empty Markdown mirrors exist and each matches the resolved in-app text.
