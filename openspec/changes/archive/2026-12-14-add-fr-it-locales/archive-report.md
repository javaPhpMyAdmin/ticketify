# Archive Report: add-fr-it-locales

## Change

- **Name**: `add-fr-it-locales`
- **Project**: coronatracker (`ticketify/mobile`)
- **Branch**: `feat/add-fr-it-locales` (stacked on `fix/legal-contact-email`, clean/local)
- **Archived on**: 2026-12-14
- **Execution mode**: interactive
- **Artifact store**: hybrid (OpenSpec + Engram)
- **Verification verdict**: PASS WITH WARNINGS (see verify-report)

## Completion / Gate Check

- Tasks: 24/27 checked. 3 unchecked tasks remain, all manual/release-handoff (non-code): 6.4 native QA, 6.5 human legal review/sign-off (release-blocking), 6.6 release note.
- No unchecked implementation task. Archive is intentional with warnings; no CRITICAL verification issues.
- CRITICAL verify issues: none.
- Blocking warning carried forward: `node scripts/test-legal-release.mjs` fails while `fr-FR`/`it-IT` `draftNotice` remains (expected pre-legal-review release gate).

## Specs Synced (Delta -> Main)

Source delta: `openspec/changes/add-fr-it-locales/spec.md` (+ per-domain copies under `openspec/changes/add-fr-it-locales/specs/`).

| Domain | Action | Details |
|--------|--------|---------|
| `app-i18n` | Updated | MODIFIED REQ-1 (8 locales, 18 namespaces, fr/it fallback through en), MODIFIED REQ-2 (fr-*/it-* language-level routing), MODIFIED REQ-3 (9-option picker/override union incl. fr-FR/it-IT). ADDED: fr-FR/it-IT language labels in every shipped catalog; French/Italian informal `tu` register + EUR currency note. |
| `locale-catalog-hierarchy` | Updated | MODIFIED REQ-1 (8 locales; fr-FR/it-IT full self-contained catalogs), MODIFIED REQ-3 (fallback chains include fr-FR/it-IT -> en), MODIFIED REQ-5 (uniform 18 namespaces across 8 locales). ADDED: full-catalog completeness pins 974 leaves + same key set + only-two-labels delta. |
| `spanish-regional-detection` | Updated | MODIFIED REQ-1 (detect one of 8 supported locales). MODIFIED REQ-5 (unknown/empty fallback to en; fr/it now supported). ADDED: French/Italian resolve at language level, not region level (fr-CA/it-CH collapse). |
| `legal-content` | Updated | MODIFIED Localized Content Parity (8 catalogs; fr/it full 73-leaf decks). MODIFIED Hosted Markdown Mirror (14 mirrors across 7 hosted locales incl. fr-FR/it-IT; pt-PT no mirror). ADDED: France/Italy jurisdiction decks with draft gate (RGPD/CNIL, Garante; human review clears draftNotice). |
| `legal-links` | Updated | MODIFIED REQ-2 (URL map covers 8 locales; fr-FR/it-IT own URLs; pt-PT -> en). MODIFIED REQ-7 (16 entries, Pages domain, release blocks on placeholder/stale domain). |

## Archive Contents

- `proposal.md` ✅
- `spec.md` (delta) ✅
- `specs/app-i18n/spec.md` ✅
- `specs/locale-catalog-hierarchy/spec.md` ✅
- `specs/spanish-regional-detection/spec.md` ✅
- `specs/legal-content/spec.md` ✅
- `specs/legal-links/spec.md` ✅
- `design.md` ✅
- `tasks.md` ✅ (24/27 checked; 3 manual/release-handoff unchecked)
- `apply-progress.md` ✅
- `verify-report.md` ✅ (PASS WITH WARNINGS)
- `archive-report.md` ✅ (this file)

## Source of Truth Updated

- `openspec/specs/app-i18n/spec.md`
- `openspec/specs/locale-catalog-hierarchy/spec.md`
- `openspec/specs/spanish-regional-detection/spec.md`
- `openspec/specs/legal-content/spec.md`
- `openspec/specs/legal-links/spec.md`

## Verification Evidence (summary)

- `pnpm test`: PASS (exit 0). `pnpm typecheck`: PASS. `pnpm lint`: 0 errors (64 pre-existing warnings). `git diff --check`: clean.
- Focused harnesses green: i18n-detector 25/0, detector-regional 75/0, catalog-parity 72/0, i18n-init 17/0, legal-content 26/0, legal-links 33/0, i18n-pro-keys 11/0, boot-splash-keys 5/0.
- Legal mirrors regenerated; `git diff -- docs/legal` no-op.
- Expected BLOCKED (release gate): `node scripts/test-legal-release.mjs` fails while fr-FR/it-IT draftNotice present.

## Remaining Manual / Release Gates

1. **6.4 Native QA (manual, non-CI):** device/simulator fr-FR/fr-CA and it-IT/it-CH auto-detect, picker labels, live switch, cold-start persistence, en fallback simulation, EUR default formatting for FR/IT regions. Capture evidence.
2. **6.5 Human legal review/sign-off (release-blocking, non-CI):** native-speaker + legal reviewer sign-off for FR (RGPD/CNIL) and IT (Garante/Rome). After sign-off remove `draftNotice` from `fr-FR/legal.json` and `it-IT/legal.json`, regenerate mirrors, confirm `node scripts/test-legal-release.mjs` passes.
3. **6.6 Release note (manual):** existing fr-*/it-* device users move from `en` fallback to localized `fr-FR`/`it-IT`; `en` remains selectable.

## Engram Artifact Lineage

- `sdd/add-fr-it-locales/proposal` — observation #2049
- `sdd/add-fr-it-locales/spec` — observation #2050
- `sdd/add-fr-it-locales/design` — observation #2051
- `sdd/add-fr-it-locales/tasks` — observation #2052
- `sdd/add-fr-it-locales/apply-progress` — observation #2054
- `sdd/add-fr-it-locales/verify-report` — observation #2059
- `sdd/add-fr-it-locales/archive-report` — observation TBD (this archive save)

## Notes

- Archive performed with explicit user instruction despite 3 unchecked manual/release-handoff tasks (no unchecked implementation tasks; no CRITICAL verify issues).
- No commit/push/PR performed.
- Design note: "No format-engine change" had a small documented deviation (`src/lib/format.ts` widened for 8-locale type ripple + FR/IT date data) recorded in apply-progress/verify-report; verified safe.
