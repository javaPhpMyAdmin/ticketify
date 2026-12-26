# Archive Report: month-run-rate-recent-median

## Change

- **Name**: `month-run-rate-recent-median`
- **Project**: coronatracker (`ticketify/mobile`)
- **Base**: `main@83d327d`
- **Archived on**: 2026-12-24
- **Execution mode**: interactive
- **Artifact store**: hybrid (OpenSpec + Engram; `openspec/config.yaml` declares `persistence: hybrid`, OpenSpec file canonical, Engram working record)
- **Verification verdict**: PASS (`verify-report.md`, Engram #2104; 23/23 scenarios COMPLIANT, 0 CRITICAL, 0 WARNING, 4 SUGGESTION)
- **Delivery decision**: single PR with `size:exception` approved (no commit, push, or PR performed in this archive phase)

## Completion / Gate Check

- Canonical `tasks.md`: **47/47 checked** (`1.1`–`7.7`), **0 unchecked** implementation or manual tasks.
- `apply-progress.md` and `verify-report.md` confirm the same 47/47 completion, including Phase 7 remediation.
- CRITICAL verify issues: **none**. No override or stale-checkbox reconciliation was needed.
- Known Engram divergence (carried forward as SUGGESTION #3 in verify-report): observations #2101 (`tasks`) and #2102 (`apply-progress`) predate Phase 7 remediation and remain stale. Per `openspec/config.yaml`, the OpenSpec file is canonical and Engram is the working record, so the gate was evaluated against `openspec/changes/month-run-rate-recent-median/tasks.md` (now archived), which is fully checked. The archived audit trail contains no stale unchecked tasks.

## Specs Synced (Delta -> Main)

Source delta: `openspec/changes/archive/2026-12-24-month-run-rate-recent-median/specs/monthly-run-rate/spec.md` (Engram #2099).

| Domain | Action | Details |
|--------|--------|---------|
| `monthly-run-rate` | Updated | 4 MODIFIED requirements (REQ-4/5/6/7), 2 REMOVED requirements (REQ-2, REQ-3 with Reason/Migration), 1 RENAMED requirement (REQ-4 "End-of-month projection" -> "End-of-month projection (recent 14-day median)"), 4 NFRs updated (NFR-1..NFR-4). REQ-1 and REQ-8 preserved unchanged. |

### Exact canonical changes (`openspec/specs/monthly-run-rate/spec.md`)

1. **REQ-2: Same-calendar-days MoM baseline** — REMOVED (Reason: projection uses a recent 14-day median window in the current month; Migration: drop baseline window computation and `source: 'mom'` dependency, projection uses REQ-4).
2. **REQ-3: Historical-average fallback baseline** — REMOVED (Reason: no historical-average fallback; Migration: drop fallback baseline computation, prior-month reads used only for baseline, and `source: 'fallback'` dependency; visibility no longer depends on baseline availability).
3. **REQ-4: End-of-month projection** -> **REQ-4: End-of-month projection (recent 14-day median)** — REPLACED in full by the delta block: `projection = MTD + medianDailySpendLast14 * daysRemaining`, `daysRemaining = daysInCurrentMonth - dayOfMonth`, window `max(1, dayOfMonth - 13)..dayOfMonth` clamped to the current month, zero-filled missing days, pure median with no outlier trimming, `~` marker + explicit 14-day framing. 6 scenarios.
4. **REQ-5: Visibility gate** — REPLACED in full: current month + current-month row + `>=3` non-zero spend days on/before reference date + initial read succeeded; no baseline requirement; hidden state never renders an empty placeholder. 5 scenarios.
5. **REQ-6: Data source, cache-miss and read failure** — REPLACED in full: personal `monthly_user_totals` only, current-month row only (no previous-month baseline rows), viewer-currency filtering, no mixed-currency blending, cache-miss recalc once, initial error hides / background refetch error keeps last-good, no fabricated numbers, household data excluded. 4 scenarios.
6. **REQ-7: Card content and interaction** -> **REQ-7: Card content, copy, and interaction** — REPLACED in full: MTD + explicit 14-day recent-pace projection ("Si seguís como estos últimos 14 días, cerrarías en ~{{projection}}"), whole-unit currency, press -> Analytics, a11y label matching visible 14-day framing with no baseline delta, 9-locale parity. 4 scenarios.
7. **NFR-1..NFR-4** — REPLACED in full by the delta blocks (single-month read / pure synchronous computation; device-local 14-day window clamped to current month; a11y label summarizes month, MTD, recent 14-day projection; whole-unit locale-aware currency with `~`, no percent-delta requirement).
8. **Purpose** — Drift reconciliation (not a delta section): removed the stale "% vs. the previous month's same-calendar-day window" and "«al ritmo actual, ¿cuánto vas a gastar?»" description; now describes MTD + explicit recent 14-day median estimate, no baseline comparison, and no fabricated numbers.
9. **Acceptance Gates** — Drift reconciliation (not a delta section): gate 2 replaced "% vs. same-days last month" with hand-check of MTD and `~` 14-day median projection; gate 3 replaced "no baseline" hidden state with the actual hidden states and added the positive no-baseline visible check; gate 4 replaced the Feb-vs-31d baseline denominator check with the current-month window clamp / zero-fill / pure-median / all-zero-window check; gate 5 extended with last-good-on-refetch-error; added gate 7 for 9-locale copy parity. Gates 1 and 6 unchanged.

Preserved unchanged: REQ-1 (Month-to-date aggregation), REQ-8 (Card placement), document heading and section structure. The delta's `## Out of Scope` recap was not appended because no canonical spec in this repo carries an Out of Scope section (scope boundaries remain in Purpose and proposal.md). Repo convention of keeping `(Previously: ...)` annotations on MODIFIED requirement/NFR blocks was followed.

### Zero-drift containment check

- 4/4 MODIFIED requirement blocks and 4/4 NFR blocks match the delta exactly (normalized heading prefix).
- 19/19 delta `#### Scenario` headings present in canonical (19 canonical scenarios total; REQ-1/REQ-8 retain their original Given/When/Then numbered lists).
- 2/2 REMOVED requirements absent from canonical; REQ-1 and REQ-8 present.
- No stale MoM/baseline/"al ritmo actual" requirements remain outside historical `(Previously: ...)` annotations and explicit negative statements ("no baseline", "no baseline delta", "no previous-month baseline").

## Archive Contents

`openspec/changes/archive/2026-12-24-month-run-rate-recent-median/`

- `proposal.md` ✅
- `exploration.md` ✅
- `specs/monthly-run-rate/spec.md` ✅
- `design.md` ✅
- `tasks.md` ✅ (47/47 checked)
- `apply-progress.md` ✅
- `verify-report.md` ✅ (PASS)
- `archive-report.md` ✅ (this file)

Active `openspec/changes/` no longer contains `month-run-rate-recent-median`.

## Source of Truth Updated

- `openspec/specs/monthly-run-rate/spec.md`

## Verification Evidence (summary)

- `pnpm test` EXIT=0 (2423 `ok`, 0 `FAIL`), `pnpm typecheck` EXIT=0, `pnpm lint` 0 errors (64 repo-wide warnings; 0 in changed files).
- Targeted harnesses: `test:run-rate` 11/0, `test:run-rate-hook` 11/0, `test:run-rate-home` 3/0, `test:charts` 268/0, `test:i18n-catalog-parity` 82/0, `test:home` 59/0.
- 23/23 delta-spec scenarios COMPLIANT; 0 CRITICAL, 0 WARNING, 4 SUGGESTION.

## Engram Artifact Lineage

- `sdd/month-run-rate-recent-median/explore` — observation #2097
- `sdd/month-run-rate-recent-median/proposal` — observation #2098
- `sdd/month-run-rate-recent-median/spec` — observation #2099
- `sdd/month-run-rate-recent-median/design` — observation #2100
- `sdd/month-run-rate-recent-median/tasks` — observation #2101 (stale vs archived `tasks.md`)
- `sdd/month-run-rate-recent-median/apply-progress` — observation #2102 (stale vs archived `apply-progress.md`)
- `sdd/month-run-rate-recent-median/verify-report` — observation #2104
- `sdd/month-run-rate-recent-median/archive-report` — observation #2106

## Notes

- Archive is an audit trail: existing archived artifacts were not deleted or modified; only the canonical spec was merged, the change folder was moved, and this report was added.
- No commit, push, or PR created. Unrelated working-tree modifications and untracked files were preserved untouched.
