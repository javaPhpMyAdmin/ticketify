# Archive Report: add-pt-pt-locale

## Status
- Status: archived (intentional-with-warnings)
- Change: `add-pt-pt-locale`
- Date archived: 2026-12-10
- Archived to: `openspec/changes/archive/2026-12-10-add-pt-pt-locale/`
- Source branch: `feat/pt-pt-locale-picker` (HEAD `302d82c` at archive time)
- Artifact store: hybrid (OpenSpec + Engram)

## Verification Verdict (carried forward)
- Verdict: **PASS WITH WARNINGS**
- Counts: 0 CRITICAL / 3 WARNING / 5 SUGGESTION
- Gates (from verify-report): `pnpm test` PASS (exit 0), `pnpm typecheck` PASS, `pnpm lint` PASS (0 errors, 64 pre-existing warnings), `git diff --check` PASS
- Strict TDD compliance: 6/6 checks passed (verify-report)

## Specs Synced

| Domain | Action | Details |
|--------|--------|---------|
| `app-i18n` | Updated | MODIFIED: REQ-1 (six locales, pt-PT fallback routing, 6 dirs), REQ-2 (region-aware Portuguese detection), REQ-3 (7-option picker, override union includes pt-PT, pt-PT label key), REQ-9 (pt-PT "tu" register / PLURAL_SECOND_PERSON). ADDED: REQ-15 (pt-PT language label in every shipped catalog), REQ-16 (locale formatting reuses existing pt-PT Intl/PT->EUR path). |
| `locale-catalog-hierarchy` | Updated | MODIFIED: REQ-1 (six locales, pt-BR Portuguese base, pt-PT no-orphan rule), REQ-2 (pt-PT sparse over pt-BR; legal full exception), REQ-3 (pt-PT -> pt-BR -> en chain), REQ-4 (Portuguese orphan + legal-completeness enforcement), REQ-5 (18 namespaces across six locales), REQ-7 (Portuguese family data, sixth-locale note). ADDED: REQ-8 (pt-PT validated as sparse override, not full catalog). |
| `spanish-regional-detection` | Updated | MODIFIED: REQ-1 (detectLocale returns six locales incl. pt-PT), REQ-2 (Portuguese becomes region-aware: PT->pt-PT, else pt-BR), REQ-3 (Spanish unchanged, no-regression restated), REQ-4 (pt_PT underscore + Portuguese regionCode honored), REQ-5 (unchanged guarantee restated), REQ-6 (pt-BR base always viable; pt-PT viability noted). ADDED: REQ-8 (non-PT Portuguese stays pt-BR). |

Source of truth updated:
- `openspec/specs/app-i18n/spec.md`
- `openspec/specs/locale-catalog-hierarchy/spec.md`
- `openspec/specs/spanish-regional-detection/spec.md`

## Archive Contents
- `proposal.md` ✅
- `design.md` ✅
- `specs/app-i18n/spec.md` ✅
- `specs/locale-catalog-hierarchy/spec.md` ✅
- `specs/spanish-regional-detection/spec.md` ✅
- `tasks.md` ✅ (Phase 1-3: 19/19 checked; Phase 4: 3 open, intentionally carried as release follow-ups)
- `apply-progress.md` ✅
- `verify-report.md` ✅
- `archive-report.md` ✅ (this file)

## Task Completion Gate
- Phase 1 (1.1–1.7): 7/7 complete.
- Phase 2 (2.1–2.6): 6/6 complete.
- Phase 3 (3.1–3.6): 6/6 complete.
- Phase 4 (4.1–4.3): 0/3 complete — **intentional open release gates / follow-ups, NOT stale checkboxes**. No archive-time reconciliation performed. Evidence: apply-progress and verify-report confirm Phases 1-3 only were implementation scope; Phase 4 contains human QA, legal review, and release-note/rollback actions.

## Decisions & Deviations (must carry forward)

1. **W1 — `es-ES/settingsLanguage.json` does NOT carry a physical `pt-PT` key.** It resolves "Portugués (Portugal)" via the `es-419` fallback (and `es-AR` inherits from `es-419` as `{}`). This is an accepted deviation to preserve the es-ES SHA/divergence pins and the sparse-override model. The delta spec text says "in every shipped locale catalog"; the implemented/verified behavior satisfies label resolution for all six locales via fallback for es-AR/es-ES. Recorded as WARNING W1 in verify-report; not a gate failure.
2. **Full-locale leaf pin is 972 (per-locale `leaves.size`, +1 per full locale)** — correct, not drift. The "×3 = 974" cross-locale sum does not match the per-locale assertion.
3. **`src/lib/legal-urls.ts` maps pt-PT to the `en` hosted URL** because no `/pt-PT/` legal mirror is generated (in-app legal renders the bundled full pt-PT catalog). Hosted pt-PT mirrors are a future enhancement. Guard honored: `scripts/lib/i18n-chain.mjs` and `docs/legal/**` untouched.
4. **Commit `5c7a50b` alone is parity-red** (label added before leaf pin bumped); fixed by `8e858bc`. Final tree green. History observation only.

## Follow-ups / Release Gates (Phase 4, open by design)
- [ ] 4.1 Gate confirmation in release context (gates already green in verify-report; checkbox left open as release bookkeeping).
- [ ] 4.2 Native-speaker QA of pt-PT divergent terms + full `legal`; **mandated human legal review of the Portugal/EU-GDPR `legal` deck** (external, release gate).
- [ ] 4.3 Release note: pt-PT devices move pt-BR → pt-PT intentionally; `pt-BR` remains selectable. Rollback = revert the PR set; no data migration.

## Risks / Notes
- Verify warnings carried forward: W1 (es-ES label via fallback, accepted), W2 (pt-PT formatting/PT->EUR not directly runtime-asserted; low risk, pre-existing path), W3 (Portuguese family data exports untested; low risk).
- Suggestions (non-blocking): S1 vacuous sparse-subset loop for divergent non-empty namespaces, S2 Intl comment match, S3 hosted pt-PT legal URL fallback to en, S4 non-atomic intermediate commit, S5 Phase 1 TDD evidence prose vs table.
- No source/tests/scripts/lib/i18n-chain/docs/legal modified by this archive step.
- No canonical spec was destructively rewritten; deltas merged into existing main specs preserving unrelated requirements.

## Traceability (Engram)
- Project: `coronatracker` (capture_prompt: false)
- Topics (source artifacts): `sdd/add-pt-pt-locale/proposal`, `sdd/add-pt-pt-locale/spec`, `sdd/add-pt-pt-locale/design`, `sdd/add-pt-pt-locale/tasks`, `sdd/add-pt-pt-locale/apply-progress`, `sdd/add-pt-pt-locale/verify-report`
- Topic (this artifact): `sdd/add-pt-pt-locale/archive-report` (to be persisted)

## Next Recommended
- Manual release gates / push + PRs, as decided by the user (Phase 4.2 legal/native-speaker QA, 4.3 release note). SDD cycle is archived; implementation was already verified.
