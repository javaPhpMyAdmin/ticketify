## 5. legal-links (Modified)

### MODIFIED Requirement: Locale-aware legal URL map (REQ-2)

The URL map SHALL have exactly two documents (`privacy`, `terms`), each mapping all eight `SupportedLocale` values to one `https:` URL. `fr-FR` and `it-IT` SHALL point to their own hosted Pages paths. `pt-PT` SHALL continue to point at the `en` URL (no `pt-PT` mirror). The resolver SHALL fall back to the `en` URL for any missing or unsupported locale.

#### Scenario: fr-FR resolves its own URL

- GIVEN active locale `fr-FR`
- WHEN `legalUrlFor('privacy', 'fr-FR')` runs
- THEN it returns `.../legal/fr-FR/privacy/`

#### Scenario: it-IT resolves its own URL

- GIVEN active locale `it-IT`
- WHEN `legalUrlFor('terms', 'it-IT')` runs
- THEN it returns `.../legal/it-IT/terms/`

#### Scenario: pt-PT resolves the en URL

- GIVEN active locale `pt-PT`
- WHEN `legalUrlFor('terms', 'pt-PT')` runs
- THEN it returns the `en` terms URL (no `pt-PT` mirror)

#### Scenario: Unsupported locale falls back to en

- GIVEN a locale outside the supported set or no locale
- WHEN `legalUrlFor('privacy', locale)` runs
- THEN it returns the `en` privacy URL

### MODIFIED Requirement: Real hosted URLs and release gate (REQ-7)

Every entry in the URL map SHALL use the `https://javaPhpMyAdmin.github.io/ticketify/legal/.../` domain. The map SHALL contain 16 entries (eight locales × two documents); `fr-FR`/`it-IT` point at their own paths and `pt-PT` points at `en`. The harness SHALL fail the suite on any `example.com` value or wrong domain.

#### Scenario: All entries use the Pages domain

- GIVEN the legal-links harness runs
- WHEN it asserts the URL map
- THEN all 16 values use the Pages domain

#### Scenario: Release blocks on a placeholder

- GIVEN a placeholder or stale domain value remains
- WHEN release verification runs
- THEN the harness fails and release cannot proceed

---
