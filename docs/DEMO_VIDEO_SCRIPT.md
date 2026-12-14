# Demo video script — SpecForge for Jira & Rovo

Target length **4:20** (limit: 5:00). Public on YouTube. 1080p, browser at 100% zoom, Jira in
light theme, notifications muted.

**Before recording**

- Deploy the app and install it on a clean Jira site (see `docs/FORGE_SETUP.md`).
- Create `DEMO-142 "Checkout fails for archived products"` with the description from
  `examples/demo-issue.md`; leave story points empty.
- Create `DEMO-143 "Cart service: return archived flag in the cart response"`, status *In
  Progress*, and link DEMO-142 → **is blocked by** DEMO-143.
- Create a Confluence page **Checkout resilience design** with two lines: "The checkout API must
  return 409 when a cart item is archived. Rate limit: 20 requests per second per customer." and
  add it as a *web link* on DEMO-142.
- Pre-open three tabs: the Jira issue, the Confluence page, and the Rovo chat panel with the
  SpecForge agent enabled.
- Record with a visible cursor; zoom the panel to fill ~60% of the frame when you point at
  findings.

---

## 0:00–0:25 — The problem (talking head or title card over a vague Jira issue)

**Screen:** DEMO-142 open. Two acceptance criteria visible: *"User can complete checkout"*,
*"Error message is shown appropriately"*.

**Narration:**
> "This is a real shape of ticket: two acceptance criteria, both of which sound reasonable and
> neither of which anyone can build. What does 'appropriately' mean? What happens on a timeout?
> A person will guess. A coding agent will guess faster and with more confidence. SpecForge's job
> is to stop the guessing before the work starts — and then write the answer back into the issue."

## 0:25–0:50 — What it is (one sentence + architecture flash)

**Screen:** Cut to the issue panel button, then the panel opening. Overlay text:
"Deterministic · runs as you · no model call".

**Narration:**
> "SpecForge is a Forge app for Jira and Rovo. It reads the issue and everything connected to it
> — the parent epic, the linked blocker, the comments, and the linked design page — scores how
> ready it is to be built, and proposes the missing spec. It writes nothing until a human
> approves."

## 0:50–1:45 — The panel: score, blocking findings, evidence

**Screen:** Press **SpecForge** above the Activity panel. Panel appears:
**60/100 · Needs work · BLOCKED**, two blocking findings, four warnings.

Scroll slowly; pause on each card.

**Narration:**
> "Sixty out of one hundred, blocked. The score is deterministic — fourteen rules, no model call —
> so the same issue always produces the same number and the same evidence.
>
> First blocking finding: both acceptance criteria describe an intention, not an observable
> outcome. It quotes them.
>
> Second: this issue is blocked by DEMO-143, which is still in progress. That's not a wording
> problem, it's a readiness problem — a perfect spec on top of a moving contract is not ready.
>
> And here's the part a description-only linter cannot do: the linked design page mentions a rate
> limit of twenty requests per second, and the issue never does. SpecForge warns about the gap
> between the document and the ticket."

## 1:45–2:30 — The proposed spec

**Screen:** Scroll to **6 acceptance criteria · 4 proposed**. Highlight the *(proposed)* lozenge.
Then the open questions, then the four sub-tasks.

**Narration:**
> "The panel doesn't just complain. It proposes the criteria the issue is missing — each marked
> 'proposed', because these are suggestions, not facts. They come from the issue type and from the
> topics the issue never covers: invalid input, permission, a duplicate request, and a dependency
> that fails.
>
> It keeps the human decisions visible: 'what does appropriately mean here?' is a question for the
> author, not for the tool.
>
> And it splits the work: resolve the open questions, two implementation steps, and the tests that
> prove them."

## 2:30–3:15 — The write path (the part that has to be safe)

**Screen:** Press **Review and apply**. Modal lists: replace Acceptance Criteria with 6 criteria;
create 4 sub-tasks; add label; post comment. Hover over the disabled-until-confirmed button.
Confirm. Then show the issue: description section rewritten, rest intact.

**Narration:**
> "This is a real issue that other people read, so the write is explicit: a modal lists every
> change before the button is enabled.
>
> On confirm, SpecForge re-reads the issue, replaces only the acceptance-criteria section — the
> context above it and the notes below it are preserved node for node — creates the sub-tasks,
> adds a label, and posts a comment with the score, the findings, and a fingerprint of the run.
>
> The audit record is stored on the issue itself, so the panel can tell you when it was last
> verified."

**Screen:** Scroll the new comment; then re-open the panel to show the updated score and
"Last verification".

## 3:15–4:00 — Rovo agent and project scan

**Screen:** Rovo chat: type *"Is DEMO-142 ready to build?"*. Answer appears with the same numbers.
Then type *"apply the spec to DEMO-142"*. The agent shows the changes and asks for confirmation;
answer *"no"*. Then *"which issues in DEMO are not ready?"* → scan summary.

**Narration:**
> "The same verification is available as a Rovo agent, for the people who live in the chat panel
> rather than the issue view.
>
> It answers with the same numbers and quotes the evidence. When it is asked to write, it shows
> the changes and waits — and if a prompt ever got it to skip that step, the action itself refuses
> to write without explicit confirmation. The guard is in the code, not in the prompt.
>
> The third action scans a project read-only, so a lead can see which requirements would stall
> the sprint."

## 4:00–4:20 — Why it matters / close

**Screen:** Cut back to the issue, then a title card: "SpecForge — verify requirements, then write
the spec back" + repository URL.

**Narration:**
> "Requirements quality is the bottleneck now, not typing speed. SpecForge makes an issue's
> readiness visible, keeps the human decision where it belongs, and removes the copy-paste step
> between the review and the ticket. Deterministic on the way in, permissioned and audited on the
> way out. Thank you."

---

## Shooting checklist

- [ ] Browser zoom 100%, panel wide enough that findings are readable at 1080p
- [ ] Cursor visible; no OS notifications
- [ ] Numbers on screen match `examples/sample-verification.md` (score 60, 6 criteria, 4 proposed)
- [ ] Modal shown before confirming (this is the trust beat — do not cut it)
- [ ] Rovo refusal shown explicitly
- [ ] Captions for the five finding titles (accessibility + judges skim muted)
- [ ] Under 5:00 after trimming; export 1080p30; upload as **Public**, not unlisted
- [ ] Paste the YouTube URL into `docs/DEVPOST_SUBMISSION.md` and the Devpost form

## If something fails on camera

| Problem | Recovery line |
| --- | --- |
| Panel shows 403 | "SpecForge runs with my permissions — this account can't edit that issue, so it refuses rather than escalating." Then switch to the admin account. |
| No sub-tasks created | "This project has no sub-task issue type; it reported that as a warning and still applied the acceptance criteria." |
| Rovo agent not available | Skip scene 3:15–3:45, keep the scan, and add 5 seconds to the close. |
| Score differs from 60 | Keep it: "the score moves with the issue; this is what the rules say today." |
