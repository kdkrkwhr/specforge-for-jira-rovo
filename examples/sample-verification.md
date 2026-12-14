# SpecForge report — DEMO-142 (sample output)

Produced by `analyzeIssue()` in `src/engine/analyze.ts` for the demo issue in `demo-issue.md`.
The clock is fixed to 2026-12-14T09:00:00Z so the numbers are reproducible (`npm run sample`).

**Score 60/100 · needs-work · BLOCKED** — 2 blocking, 4 warnings, 1 notes, 7 checks passed.

| Check | Status | Finding |
| --- | --- | --- |
| description-present | pass | Description has 82 words. |
| acceptance-criteria | pass | 2 acceptance criteria found in the description. |
| ac-testability | fail | 2 of 2 criteria describe an intention, not an observable outcome. |
| ac-edge-cases | pass | 1 criterion(s) cover a failure or boundary case. |
| ac-duplicates | pass | No duplicate criteria. |
| ambiguity | warn | 1 vague expression(s) leave a decision to the implementer. |
| placeholders | pass | No TODO or placeholder markers. |
| summary-quality | pass | Summary names a concrete change. |
| context-grounding | pass | Context found: 1 linked issue(s), parent DEMO-100, 1 linked document(s), 1 comment(s). |
| blocked-dependencies | fail | Blocked by 1 open issue(s): DEMO-143 (In Progress). |
| context-coverage | warn | 2 topic(s) in the linked documents are not covered by the issue. |
| estimate | warn | No story point or time estimate is set. |
| verification-plan | warn | Nothing says how the change will be verified. |
| scope | info | The issue does not say what is out of scope. |

## Findings the panel shows first

### Blocking — Testable criteria

2 of 2 criteria describe an intention, not an observable outcome.

> User can complete checkout
> Error message is shown appropriately

**Fix:** Rewrite each one as a state you can see or a number you can assert.

### Blocking — Dependencies

Blocked by 1 open issue(s): DEMO-143 (In Progress).

> DEMO-143 — Cart service: return archived flag in the cart response [In Progress]

**Fix:** Finish or unlink the blocker before an agent starts; otherwise the implementation is written against a moving contract.

### Warning — Vague wording

1 vague expression(s) leave a decision to the implementer.

> "appropriately" — - Error message is shown appropriately

**Fix:** State which behaviour is correct, so a reviewer can disagree with the requirement instead of the implementation.

### Warning — Document coverage

2 topic(s) in the linked documents are not covered by the issue.

> authentication / authorisation — raised in "Checkout resilience design"
> rate limiting — raised in "Checkout resilience design"

**Fix:** Who is allowed to do this, and what happens to everyone else? Add a criterion or an explicit out-of-scope line.

### Warning — Estimate

No story point or time estimate is set.

**Fix:** Estimate after the spec is agreed; an unestimated slice is the usual reason a sprint overruns.

### Warning — Verification plan

Nothing says how the change will be verified.

**Fix:** Add one line: which test proves the change, or who verifies it by hand.

### Note — Out of scope

The issue does not say what is out of scope.

**Fix:** One line prevents the "while you are in there" expansion that turns a two-day task into a week.

## Proposed spec (what gets written to Jira after approval)

```
*SpecForge spec — DEMO-142*

*Objective*
Deliver "Checkout fails for archived products" (Story) with the acceptance criteria below. This is one slice of DEMO-100: Checkout reliability.

*Acceptance criteria*
1. User can complete checkout
2. Error message is shown appropriately
3. Given a request with a missing or malformed required field When the endpoint is called Then it returns 400 with a field-level error and writes nothing _(proposed)_
4. Given a caller without the required permission When the endpoint is called Then it returns 403 and the body does not leak the resource _(proposed)_
5. Given the same request is sent twice with the same idempotency key Then exactly one record is created _(proposed)_
6. Given the downstream dependency is unavailable When the endpoint is called Then it returns 503 within 2 seconds and logs the dependency error _(proposed)_

*Open questions*
- What does "appropriately" mean here? State which behaviour is correct, so a reviewer can disagree with the requirement instead of the implementation.
- A linked document raises authentication / authorisation — raised in "Checkout resilience design". Decide whether it is in scope.
- A linked document raises rate limiting — raised in "Checkout resilience design". Decide whether it is in scope.
- 4 proposed criteria were generated from the issue type. Confirm which ones are true.

*Verification plan*
- unit test: #1 User can complete checkout
- unit test: #2 Error message is shown appropriately
- contract test: #3 Given a request with a missing or malformed required field When the endpoint is called Then it returns 400 wi…
- contract test: #4 Given a caller without the required permission When the endpoint is called Then it returns 403 and the body d…
- contract test: #5 Given the same request is sent twice with the same idempotency key Then exactly one record is created
- contract test: #6 Given the downstream dependency is unavailable When the endpoint is called Then it returns 503 within 2 secon…
- Run these in CI before merge; attach the failing case for each generated criterion you keep.

*Implementation split*
- Resolve 4 open question(s) in DEMO-142
- Implement: User can complete checkout
- Implement: Given a caller without the required permission When the endpoint is called Then it returns 403 and the body does not leak the resource
- Prove the acceptance criteria with tests

*Out of scope*
- Not stated in the issue — confirm before implementation.

*Context used by SpecForge*
- Issue: DEMO-142 — Checkout fails for archived products (Story, In Progress)
- Parent: DEMO-100 — Checkout reliability
- Linked: DEMO-143 (is blocked by) — Cart service: return archived flag in the cart response [In Progress]
- Document: Checkout resilience design — https://example.atlassian.net/wiki/spaces/DEMO/pages/123456/Checkout+resilience
- Comments read: 1
```
