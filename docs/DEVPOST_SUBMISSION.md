# Devpost submission — SpecForge for Jira & Rovo

**Submission status:** deployed to production, installed on a demo site, install link issued.
Public demo video: https://youtu.be/m2Kp2cr0Sus (2:57).

| Field | Value |
| --- | --- |
| Project name | SpecForge for Jira & Rovo |
| Elevator pitch | Verifies a Jira issue against its linked context, shows what would stall the person building it, then writes the approved spec back into the issue. |
| Category | **Apps for Software Teams** |
| Bonus prizes | **Best Agents — Rovo/Assignable agents** (`rovo:agent` + `rovo:skill` + 3 `rovo:action` modules) |
| Install link (judges) | https://developer.atlassian.com/console/install/2133fb8e-5a83-42ed-85a0-85d4a6f1e9c1?signature=AYABeHnibFsALcIdFJlBSeq363IAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBClMAmkR2XTTixmaDNOhQgwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKWp1L1pwUmNJWXE1wIBEIA7deh6jmwG1Bpnw%2FW0FoqN335yhaeojh74uyUfAEw%2BnhBx9oMAW66f7CUVNDNuy0Ojcy%2FQ2Rkqf%2FNEGj4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEOs%2FYNpIBoiH%2BWaOMnUn%2FpAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMXK4%2BN2I%2BybPba10fAgEQgDufvjbo0ooAvm0ubfLEAQ2gV%2FtWjqhfXyTk5T7idDcc555ab0K0fIs777jeEJgQRmRamu6LL0yhJTxewQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAcFzClltWnoX5ZsaYb%2FPiAMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtU3lnYDqd%2F0y8X94CARCAO7Df5DeZajecrPIhoaI3wETedIy6HX%2FTgdQZsYivLTvI7D6TWhTtUqprzPZP7Bq4%2Fn1GfQi0kuhLSYXRAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAXH3klhk44VuAkF%2BYp5kof%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJW57SKBUDyFUuqwLQfI7SLz8mHz9x8f4ukpVhseZVII%2FDf2b6%2BuyYsewJnyHvCa%2F%2BzkIvbj7BdIhONffEIS3ECoCM%3D&product=jira |
| Video | https://youtu.be/m2Kp2cr0Sus (public, 2:57) |
| Repository | https://github.com/kdkrkwhr/specforge-for-jira-rovo (MIT) |

---

## Inspiration

Every engineering team has the same argument twice. First when the issue is written — "what do
you mean by 'handle it properly'?" — and again in review, when the person who built it chose
something the author never meant.

That argument got more expensive in the last two years. Hand a vague issue to a coding agent and
it does not ask. It picks the first reasonable interpretation, writes 400 lines, and the ambiguity
turns into rework. The bottleneck moved from *writing code* to *knowing what to build*, and the
artefact that is supposed to carry that knowledge — the issue — is still two bullets and a
screenshot.

We already had a tool in this space for repository specs (`SpecForge`, an open skill that
compiles codebase context into a task brief with `verify_spec.py`). The gap was where the work
actually starts: the tracker. So this hackathon entry ports that idea to Jira as a Forge app, and
adds the part a repository tool cannot do — reading the issue's *connections*: the parent epic,
the linked blocker, the comments where the decision was made, the Confluence page that says
"rate limit 20 rps".

## What it does

**1. Scores readiness, deterministically.**
Open any issue → the SpecForge panel reads the issue, its fields, linked work items, parent epic,
comments and up to three linked Confluence pages, then runs 14 checks and produces a 0–100 score
with a band (*ready / nearly ready / needs work / not ready*) and a list of findings that quote
the text they are judging.

The checks are the ones reviews keep missing:

- acceptance criteria that describe an intention instead of an observable outcome
  ("error message is shown **appropriately**"),
- no criterion covering a failure, boundary or empty case,
- vague vocabulary (English and Korean: *fast*, *user-friendly*, *적절히*, *알아서*, *추후*),
- unresolved TODO/TBD markers,
- **no linked context at all** — a requirement decided in a chat,
- **a linked document raising a topic the issue ignores** (auth, rate limits, accessibility,
  migration, retention, concurrency…),
- **an open blocker** — a perfect spec on top of a moving contract is not ready,
- no estimate, no verification plan, no out-of-scope line.

Because it is rules and not a model call, the same issue always scores the same. A team can argue
with the result, and a reviewer can read the exact vocabulary that produced a finding.

**2. Proposes the missing spec — labelled as a proposal.**
The panel shows the criteria the issue already has, plus generated edge cases for the topics it
does not cover (marked **(proposed)**), the open questions a human still has to answer ("What
does 'appropriately' mean here?"), a test plan and an implementation split of up to four
sub-tasks.

**3. Writes the approved spec back into Jira.**
One button, one confirmation modal that lists exactly what will change. On confirm:

- the acceptance-criteria section of the description is rewritten — **only** that section, the
  rest is preserved node for node, and the description is re-read immediately before writing so
  concurrent edits are not lost;
- up to four sub-tasks are created, each labelled and carrying the criteria it satisfies;
- a comment records the score, the findings, the criteria and a fingerprint of the run;
- the issue property `specforge-verification` stores the audit record the panel reads next time.

**4. Rovo agent — the same verification in conversation.**
Ask *"Is <KEY> ready to build?"* and the agent calls `specforge-analyze-issue` and answers with
the same numbers, quoting evidence. Ask it to apply the spec and it must show the changes and get
an explicit yes; the action itself refuses to write without `confirm: true`. A third action,
`specforge-scan-project`, scores the open issues of a project (read-only, capped at 25) so a lead
can see which requirements would stall the sprint.

## How we built it

**Platform:** Atlassian Forge. Node runtime, TypeScript backend, UI Kit panel (`render: native`),
one resolver, four functions, three Rovo `action` modules, a `rovo:skill` playbook and a
`rovo:agent` entry point.

**Layers, deliberately separated:**

- `src/engine` — pure TypeScript, no Forge import. Lexicons, 14 checks, scoring, spec synthesis
  and an ADF reader/writer. All of the product logic is unit-testable without a Jira site.
- `src/jira` — the only code that talks to Atlassian. `ForgeIssueGateway` wraps Jira REST v3 via
  `api.asUser()`; `snapshot.ts` builds the plain-data issue (including Confluence page text);
  `apply.ts` is the write path.
- `src/handlers` — the panel resolver and the Rovo actions, both injected with a gateway so tests
  run them against a fake.
- `src/ui` — the UI Kit panel; its formatting logic is a pure view-model module so it is tested
  without rendering.

**ADF is the hard part, and it is handled explicitly.** Issue descriptions are Atlassian Document
Format: a tree. We flatten it to light markdown for rule matching, and when writing back we find
the acceptance-criteria heading, find the next heading of the same level, and replace only the
nodes in between with a bullet list. Unrelated sections, tables and media nodes survive; merging
twice produces the same document; a plain-text description is converted rather than dropped.

**Verification without a deploy.** `forge lint` needs a login, so we wrote an offline manifest
validator (`tools/manifest-validator.mjs`) that checks what Forge checks at deploy time: module
key uniqueness, that every `handler: index.x` (relative to `src/`) really exports `x`, that every resource path
exists, that a UI Kit resource calls `ForgeReconciler.render`, that action inputs are typed, that
`rovo:agent` references declared actions and skills, that `app.rovo` obeys the length limits, and
that each `SKILL.md` frontmatter name matches its directory and its `allowed-tools` cover its
dependencies. It also runs negative tests against deliberately broken manifests.

## Challenges

1. **Keeping the write path safe.** The first version replaced the whole description. Losing a
   support team's screenshots because a plugin wanted to add acceptance criteria is unacceptable,
   so the writer became section-scoped, idempotent, and re-reads the issue right before writing.
   `tests/engine.adf.test.ts` exists to keep it that way.
2. **Korean and English in one rule set.** The users write in both. Word-boundary regexes work for
   English and break for Korean, where there are no spaces between particles; the lexicon carries
   both, and the acceptance-criteria and measurable-outcome patterns were tested against real
   Korean tickets (반환한다 / 표시된다 / 403 / 만료).
3. **Proposing without inventing.** An AI that silently rewrites requirements is worse than no
   tool. Everything generated is marked *(proposed)*, the open questions say what a human must
   decide, and the apply step is opt-in per item.
4. **Making a Rovo agent that cannot vandalise a tracker.** The prompt tells the agent to show the
   diff and wait for a yes, but prompts are not enforcement. The action itself refuses unless
   `confirm: true`, applies only the options the user agreed to, and caps sub-task creation at
   four.
5. **A UI Kit panel with no DOM and no shortcuts.** Everything is composed from `@forge/react`
   primitives, which is fine once you accept that "just tweak the CSS" is not available and the
   modal must state the change in words.

## Accomplishments

- A complete Forge app: manifest, four functions, three Rovo actions, a skill, an agent, a UI Kit
  panel, 93 tests, and an offline validator that mirrors `forge lint`.
- A deterministic scoring model that a team can audit, with the evidence quoted from the issue.
- A write path that is section-scoped, idempotent, permission-respecting and partial-failure
  aware — the difference between a demo and something you would install.
- Bilingual detection: the same checks work on English and Korean issues.
- The context check (`context-coverage`) that only works because the app reads around the issue:
  a linked design page says "20 rps" and the issue never mentions rate limits, and SpecForge says
  so.

## What we learned

- The context around an issue is where readiness actually lives. Description-only linters produce
  advice everyone already knows; the parent epic, the blocker and the design page produce
  findings a team did not see.
- Determinism is a feature in a review tool. "Why did it say 60?" has an answer a person can
  check.
- Prompting an agent to be careful is not a permission model. The refusal has to live in the
  action.
- ADF round-tripping is where Forge apps break quietly. Tests that pin preserved nodes are worth
  more than tests that pin strings.

## What's next

- Map the site's own acceptance-criteria custom field in both directions (read is implemented;
  write-back currently targets the description section).
- Learn team-specific rules from how findings are dismissed, and keep the deterministic core.
- Extend the scan into a sprint report (readiness trend per team) and into Automation rules:
  "when an issue enters In Progress with readiness < 60, comment and assign the spec review".
- Repo-aware proposals: link Bitbucket repositories to ground the split in real files.

## Built with

`Atlassian Forge` · `Jira Cloud REST API v3` · `Confluence REST API` · `UI Kit (@forge/react)` ·
`Rovo agent / skill / actions` · `TypeScript` · `Node.js 22` · `Atlassian Document Format` ·
`node:test`

---

## Testing instructions for judges (about 4 minutes)

No CLI needed — the install link handles everything.

1. Open the **install link** above and choose a Jira Cloud site where you are an admin. Approve
   the three scopes (`read:jira-work`, `write:jira-work`, `read:confluence-content.all`).
2. In a Jira project, create a Story titled **`Checkout fails for archived products`**.
3. Paste the description from `examples/demo-issue.md` (the section under "Description").
4. Optional but recommended: create a second Story and link it as **is blocked by** from the
   first, leaving it *In Progress*. Optionally add a Confluence page remote link mentioning a
   rate limit.
5. Open the first issue → press **SpecForge** above the Activity panel.
   You should see a score around **60/100 · Needs work · BLOCKED**, with these findings:
   - *Testable criteria* — "2 of 2 criteria describe an intention, not an observable outcome"
   - *Dependencies* — "Blocked by … (In Progress)"
   - warnings for vague wording, an uncovered topic in the linked page, no estimate, no
     verification plan
6. Scroll to the proposed spec: 6 criteria (4 marked *(proposed)*), open questions, 4 sub-tasks.
7. Press **Review and apply**, read the modal (it lists every change), then **Confirm and write**.
8. Check the issue: the Acceptance Criteria section is rewritten in place, the rest of the
   description is untouched, up to four sub-tasks exist, the label `specforge-verified` was added,
   and a comment records the score and a fingerprint. Re-open the panel: it shows the new score
   and "Last verification".
9. If Rovo is enabled on the site: ask the agent **"Is `<KEY>` ready to build?"** — same numbers,
   quoted evidence. Ask it to apply the spec without confirming and it refuses.

Reference output for step 5–6 is in `examples/sample-verification.md`, so you can compare without
creating anything.

### What is verified in the repository

| Check | Command | Result |
| --- | --- | --- |
| Manifest, handler exports, resources, Rovo metadata, SKILL.md rules | `npm run validate` | pass |
| Typecheck of the whole app including UI Kit | `npm run typecheck` | pass |
| Engine, ADF, snapshot, write path, handlers, manifest, view model | `npm test` | 93/93 pass |

### Bonus prize note (Best Agents — Rovo)

The app declares `rovo:agent` (SpecForge), a `rovo:skill` (`specforge-verification`, with tool
dependencies), and three `rovo:action` modules (`specforge-analyze-issue`,
`specforge-apply-spec`, `specforge-scan-project`) that are also reusable as tools by other
agents. The agent's refusal to write without confirmation is implemented in the action, not only
in the prompt.
