## 3. spanish-regional-detection (Modified)

### MODIFIED Requirement: Detect one of eight supported locales from a device tag (REQ-1)

`detectLocale(languageTag, regionCode?)` SHALL return exactly one of `'en' | 'es-419' | 'es-AR' | 'es-ES' | 'pt-BR' | 'pt-PT' | 'fr-FR' | 'it-IT'`. It SHALL stay pure, exported from `src/i18n/detector.ts`, free of `Intl.*`, and unit-testable without React.
(Previously: Returned one of six locales and did not recognize French or Italian.)

#### Scenario: fr-FR tag resolves to fr-FR

- GIVEN `languageTag = 'fr-FR'`
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'`

#### Scenario: it-IT tag resolves to it-IT

- GIVEN `languageTag = 'it-IT'`
- WHEN `detectLocale` runs
- THEN it returns `'it-IT'`

#### Scenario: Existing tags keep their mapping

- GIVEN `pt-BR`, `pt-PT`, `en-US`, `es-419`, `es-AR`, or `es-ES`
- WHEN `detectLocale` runs
- THEN each returns its existing locale

### ADDED Requirement: French and Italian resolve at language level, not region level

The detector SHALL route **any** `fr-*` tag to `fr-FR` and **any** `it-*` tag to `it-IT`. Region variants SHALL NOT produce separate locales; `fr-CA`, `fr-BE`, `fr-CH`, `it-CH`, and bare `fr`/`it` all collapse to the single shipped variant. The detector MUST NOT route a French or Italian tag to `en`.

#### Scenario: fr-CA collapses to fr-FR

- GIVEN `languageTag = 'fr-CA'`
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'` (no `fr-CA` locale)

#### Scenario: it-CH collapses to it-IT

- GIVEN `languageTag = 'it-CH'`
- WHEN `detectLocale` runs
- THEN it returns `'it-IT'` (no `it-CH` locale)

#### Scenario: Explicit French regionCode is region-agnostic

- GIVEN `languageTag = 'fr'` and `regionCode = 'CA'`
- WHEN `detectLocale` runs
- THEN it returns `'fr-FR'`

### MODIFIED Requirement: Unknown and empty tags fall back to English (REQ-5)

A missing tag, empty string, tag with no language segment, or any unsupported language SHALL resolve to `en`. French and Italian are now supported and SHALL NOT be used as fallback examples.

#### Scenario: Unsupported de-DE falls back to en

- GIVEN `languageTag = 'de-DE'`
- WHEN `detectLocale` runs
- THEN it returns `'en'`

#### Scenario: Empty and undefined fall back to en

- GIVEN `languageTag = ''` or `undefined`
- WHEN `detectLocale` runs
- THEN it returns `'en'`

#### Scenario: No-language tag falls back to en

- GIVEN `languageTag = '-x-private'`
- WHEN `detectLocale` runs
- THEN it returns `'en'`

---
