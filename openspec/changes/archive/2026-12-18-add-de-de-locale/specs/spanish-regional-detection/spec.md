# Delta for Spanish Regional Detection

## MODIFIED Requirements

### Requirement: Detect one of nine supported locales from a device tag (REQ-1)

`detectLocale(languageTag, regionCode?)` SHALL return exactly one of `'en' | 'es-419' | 'es-AR' | 'es-ES' | 'pt-BR' | 'pt-PT' | 'fr-FR' | 'it-IT' | 'de-DE'`. It SHALL stay pure, exported from `src/i18n/detector.ts`, free of `Intl.*`, and unit-testable without React.
(Previously: Returned one of eight locales and did not recognize German.)

#### Scenario: de-DE tag resolves to de-DE

- GIVEN `languageTag = 'de-DE'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Bare de tag resolves to de-DE

- GIVEN `languageTag = 'de'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Existing tags keep their mapping

- GIVEN `pt-BR`, `pt-PT`, `en-US`, `es-419`, `es-AR`, `es-ES`, `fr-FR`, or `it-IT`
- WHEN `detectLocale` runs
- THEN each returns its existing locale

### Requirement: French and Italian resolve at language level, not region level (REQ-3)

The detector SHALL route any `fr-*` tag to `fr-FR` and any `it-*` tag to `it-IT`. Region variants SHALL NOT produce separate locales; `fr-CA`, `fr-BE`, `fr-CH`, `it-CH`, and bare `fr`/`it` all collapse to the single shipped variant. The detector MUST NOT route a French or Italian tag to `en`.
(Previously: Same behavior; restated unchanged to keep the language-level routing rule explicit alongside German.)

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

### Requirement: Unknown and empty tags fall back to English (REQ-5)

A missing tag, empty string, tag with no language segment, or any unsupported language SHALL resolve to `en`. French, Italian, and German are now supported and SHALL NOT be used as fallback examples.
(Previously: Unsupported `de-DE` was the fallback example; German is now supported.)

#### Scenario: Unsupported ja-JP falls back to en

- GIVEN `languageTag = 'ja-JP'`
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

## ADDED Requirements

### Requirement: German resolves at language level, not region level

The detector SHALL route **any** `de-*` tag and bare `de` to `de-DE`. Region variants SHALL NOT produce separate locales; `de-AT`, `de-CH`, `de-LI`, `de-LU`, `de_DE`, and bare `de` all collapse to the single shipped variant. An explicit `regionCode` of `AT`, `CH`, or `LI` with a German tag SHALL still resolve to `de-DE`. The detector MUST NOT route a German tag to `en`.

#### Scenario: de-AT collapses to de-DE

- GIVEN `languageTag = 'de-AT'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'` (no `de-AT` locale)

#### Scenario: de-CH collapses to de-DE

- GIVEN `languageTag = 'de-CH'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'` (no `de-CH` locale)

#### Scenario: de-LI collapses to de-DE

- GIVEN `languageTag = 'de-LI'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Apple underscore German tag resolves to de-DE

- GIVEN `languageTag = 'de_DE'` (or `de_AT`)
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`

#### Scenario: Explicit German regionCode is region-agnostic

- GIVEN `languageTag = 'de'` and `regionCode = 'CH'`
- WHEN `detectLocale` runs
- THEN it returns `'de-DE'`
