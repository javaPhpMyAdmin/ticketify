# Delta for Legal Links

## MODIFIED Requirements

### Requirement: Locale-aware legal URL map (REQ-2)

The URL map SHALL have exactly two documents (`privacy`, `terms`), each mapping all nine `SupportedLocale` values to one `https:` URL. `fr-FR`, `it-IT`, and `de-DE` SHALL point to their own hosted Pages paths. `pt-PT` SHALL continue to point at the `en` URL (no `pt-PT` mirror). The resolver SHALL fall back to the `en` URL for any missing or unsupported locale.

#### Scenario: de-DE resolves its own URL

- GIVEN active locale `de-DE`
- WHEN `legalUrlFor('privacy', 'de-DE')` runs
- THEN it returns `.../legal/de-DE/privacy/`

#### Scenario: de-DE terms resolves its own URL

- GIVEN active locale `de-DE`
- WHEN `legalUrlFor('terms', 'de-DE')` runs
- THEN it returns `.../legal/de-DE/terms/`

#### Scenario: pt-PT resolves the en URL

- GIVEN active locale `pt-PT`
- WHEN `legalUrlFor('terms', 'pt-PT')` runs
- THEN it returns the `en` terms URL (no `pt-PT` mirror)

#### Scenario: Unsupported locale falls back to en

- GIVEN a locale outside the supported set or no locale
- WHEN `legalUrlFor('privacy', locale)` runs
- THEN it returns the `en` privacy URL

### Requirement: Real hosted URLs and release gate (REQ-7)

Every entry in the URL map SHALL use the `https://javaPhpMyAdmin.github.io/ticketify/legal/.../` domain. The map SHALL contain 18 entries (nine locales × two documents); `fr-FR`/`it-IT`/`de-DE` point at their own paths and `pt-PT` points at `en`. The harness SHALL fail the suite on any `example.com` value or wrong domain.

#### Scenario: All entries use the Pages domain

- GIVEN the legal-links harness runs
- WHEN it asserts the URL map
- THEN all 18 values use the Pages domain

#### Scenario: Release blocks on a placeholder

- GIVEN a placeholder or stale domain value remains
- WHEN release verification runs
- THEN the harness fails and release cannot proceed
