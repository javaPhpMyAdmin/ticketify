# Legal Links Specification

## Purpose

Google Play and App Store Connect require a hosted privacy-policy URL at submission, and both stores expect Terms accessible at account creation. Privacy Policy and Terms & Conditions are reachable from the app: an injectable external-link opener that never throws, a locale-aware legal URL map with `en` fallback, a Legal group in Settings between the main list and the danger zone, legal links on the sign-up footer usable pre-auth, legal i18n keys across the nine catalogs, and a parity + contract test harness wired into `pnpm test`. Legal text and hosting stay user-owned: URLs are the pinned `https://javaPhpMyAdmin.github.io/ticketify/legal/.../` pages (REQ-7); `example.com` placeholders are rejected by the harness.

## Requirements

### REQ-1: External-link opener contract

The system SHALL expose an external-link opener `openExternalUrl(url, opener?)` returning `Promise<boolean>` that opens `url` in the platform browser. The opener SHALL return `true` when the underlying open resolves and `false` when it rejects; it MUST NOT throw and MUST NOT surface user-facing errors. The `opener` argument SHALL be injectable — defaulting to the platform `WebBrowser.openBrowserAsync` — so contract tests can substitute a stub without touching the SDK.

#### Scenario: Open succeeds

- GIVEN a valid https URL and a stub opener that resolves
- WHEN `openExternalUrl(url, stub)` runs
- THEN it returns `true`

#### Scenario: Open rejected / browser unavailable

- GIVEN a stub opener that rejects (browser closed, unavailable, or platform error)
- WHEN `openExternalUrl(url, stub)` runs
- THEN it returns `false` and no exception escapes

#### Scenario: Default opener used

- GIVEN no explicit opener argument
- WHEN `openExternalUrl(url)` runs
- THEN the platform browser opener (`WebBrowser.openBrowserAsync`) is invoked with `url`

### REQ-2: Locale-aware legal URL map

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

### REQ-3: Settings Legal group

The system SHALL render a Legal section on the authenticated profile screen between the main settings list and the danger zone, built from a row set defined separately from the main `settings[]` array so the existing list/danger split is unaffected. The section SHALL show exactly two rows labelled with the `settings` keys `privacyPolicy` and `termsConditions`, under the section title `settings:legalSectionTitle`. Tapping a row SHALL navigate in-app to the matching legal-content route (`/legal/privacy` for Privacy, `/legal/terms` for Terms) for the active locale and SHALL NOT invoke the external opener (REQ-1).
(Previously: tapping a row invoked the external opener with `legalUrlFor(document, activeLocale)` and did not navigate in-app.)

> Source: change `legal-compliance` (archived 2026-09-19). Merged from delta `openspec/changes/archive/2026-09-19-legal-compliance/specs/legal-links/spec.md`.

#### Scenario: Legal group renders in place

- GIVEN an authenticated user on the profile tab
- WHEN the screen renders
- THEN the Legal section appears between the main settings list and the delete-account danger row
- AND it shows exactly two rows labelled via `settings:privacyPolicy` / `settings:termsConditions` in the active locale

#### Scenario: Row opens the in-app document

- GIVEN locale `en` on the profile tab
- WHEN the user taps the Privacy Policy row
- THEN the app routes to `/legal/privacy`
- AND the external opener is not invoked

### REQ-4: Sign-up footer legal links

The system SHALL render Privacy Policy and Terms & Conditions links on the sign-up screen below the existing footer, combining the `auth` keys `signUpLegalPrefix` and `signUpLegalAnd` with the `settings` labels `privacyPolicy` and `termsConditions`. The links SHALL navigate in-app to the legal-content routes (`/legal/privacy`, `/legal/terms`) for the active locale, SHALL NOT depend on an authenticated session, and SHALL be tappable before the consent checkbox is accepted (legal-consent).
(Previously: links invoked the external opener with the active-locale URL and required no session.)

> Source: change `legal-compliance` (archived 2026-09-19). Merged from delta `openspec/changes/archive/2026-09-19-legal-compliance/specs/legal-links/spec.md`.

#### Scenario: Links visible pre-auth

- GIVEN an unauthenticated user on the sign-up screen with no session
- WHEN the footer renders
- THEN both links are visible, built from the `auth` connectors and the `settings` labels in the active locale

#### Scenario: Tap opens the document in-app

- GIVEN active locale `es-AR` with the consent checkbox unchecked
- WHEN the user taps Terms & Conditions
- THEN the app routes to `/legal/terms`
- AND back returns to the sign-up screen with the form state preserved

### REQ-5: i18n catalog parity

The system SHALL add to the `settings` namespace the keys `legalSectionTitle`, `privacyPolicy`, `termsConditions` and to the `auth` namespace the keys `signUpLegalPrefix`, `signUpLegalAnd`, in all nine catalogs (`es-419` Spanish source of truth; `en`, `pt-BR`, `fr-FR`, `it-IT`, and `de-DE` full; `es-AR` and `es-ES` sparse regional overrides; `pt-PT` complete, with non-legal namespaces inherited from `pt-BR`). Every legal key SHALL exist and resolve in all nine catalogs and SHALL hold a non-empty string value.

#### Scenario: Full parity across catalogs

- GIVEN the nine locale catalogs
- WHEN the legal key sets are compared
- THEN the sets are identical across `en`, `es-419`, `es-AR`, `es-ES`, `pt-BR`, `pt-PT`, `fr-FR`, `it-IT`, and `de-DE`
- AND every value is non-empty

#### Scenario: Divergence is detected

- GIVEN a catalog missing a legal key or holding an empty value
- WHEN the parity assertion runs
- THEN the harness reports a failure naming the locale and key

### REQ-6: Test harness

The system SHALL ship `scripts/test-legal-links.mjs` asserting: (a) nine-catalog parity and non-empty legal values (REQ-5); (b) `LEGAL_URLS` holds exactly two documents × nine locales with every URL `https:` (REQ-2); (c) the opener returns `true` on a resolving stub and `false` on a rejecting stub without throwing (REQ-1). The harness SHALL be wired as `test:legal-links` in the `pnpm test` chain.

#### Scenario: Suite runs green

- GIVEN all REQ-1 / REQ-2 / REQ-5 invariants hold
- WHEN `pnpm test` runs
- THEN `test:legal-links` executes and passes within the chain

#### Scenario: Rejecting stub verified

- GIVEN a stub opener that rejects
- WHEN the harness invokes `openExternalUrl(url, rejectingStub)`
- THEN the harness asserts the result is `false` and no exception escapes

### REQ-7: Real hosted URLs and release gate

Every entry in the URL map SHALL use the `https://javaPhpMyAdmin.github.io/ticketify/legal/.../` domain. The map SHALL contain 18 entries (nine locales × two documents); `fr-FR`/`it-IT`/`de-DE` point at their own paths and `pt-PT` points at `en`. The harness SHALL fail the suite on any `example.com` value or wrong domain.

#### Scenario: All entries use the Pages domain

- GIVEN the legal-links harness runs
- WHEN it asserts the URL map
- THEN all 18 values use the Pages domain

#### Scenario: Release blocks on a placeholder

- GIVEN a placeholder or stale domain value remains
- WHEN release verification runs
- THEN the harness fails and release cannot proceed

---

