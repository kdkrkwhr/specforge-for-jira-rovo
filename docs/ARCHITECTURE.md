# Architecture

SpecForge is a Forge app with one job: make an issue's readiness visible, then let a human
write the approved version back without hand-editing anything.

```
                     ┌──────────────────────────────────────────────┐
 Jira issue  ───────▶│ ForgeIssueGateway (asUser, REST v3)          │
 links, parent,      │  issue · issuelinks · parent · comments      │
 comments, pages     │  remote links → Confluence pages · fields    │
                     │  custom fields · issue property (audit)      │
                     └───────────────┬──────────────────────────────┘
                                     ▼
                           loadSnapshot() → IssueSnapshot (plain data)
                                     ▼
        ┌────────────────────────────────────────────────────────┐
        │ src/engine (pure TypeScript, no Forge, no network)     │
        │  buildContext → runChecks (14) → scoreOf → buildSpec   │
        └───────────────┬───────────────────────────┬────────────┘
                        ▼                           ▼
             UI Kit panel (resolver)        Rovo actions (3)
                        │                           │
                        └───────── applySpec() ─────┘
                                     ▼
             description AC section · sub-tasks · label · comment · property
```

## Why the engine is a separate, pure layer

`src/engine` imports nothing from Forge or Jira. That buys three things:

1. **Testability.** 93 tests run in milliseconds against snapshots and ADF documents built in
   memory; no site, no mocking of HTTP.
2. **Auditability.** The rules are data (`lexicon.ts`), so a reviewer can read the exact
   vocabulary that produced a finding. A model cannot offer that.
3. **Cost and privacy.** The panel opens without any model call, so it is cheap enough to run
   on every issue view and no issue text leaves Atlassian for the score.

The Rovo agent sits on top: it decides *what to ask*, calls the same actions, and writes
nothing without `confirm: true`.

## Reading an issue: what counts as context

`loadSnapshot` makes at most six Jira/Confluence calls per panel open, with three caches per warm
execution environment (site URL, custom field ids, project issue types):

| Call | Why |
| --- | --- |
| `GET /rest/api/3/issue/{key}` | description, status, labels, links, sub-tasks, comments, attachments |
| `GET /rest/api/3/issue/{key}?fields=<story points>` | only when the field id was resolved |
| `GET /rest/api/3/field` | once per environment: find the story points and AC field ids by name |
| `GET /rest/api/3/issue/{parent}` | only when the inline parent has no description |
| `GET /rest/api/3/issue/{key}/remotelinks` | Confluence pages linked to the issue |
| `GET /wiki/rest/api/content/{id}?body-format=storage` | up to 3 linked pages, truncated to 20k chars |

Confluence storage HTML is flattened to text for rule matching (`stripHtml`), and a page the user
cannot read is silently skipped — context the user cannot see is context SpecForge must not use.

## The checks

`runChecks` returns 14 `CheckOutcome` objects. Each has `id`, `status` (`pass`/`warn`/`fail`/`info`),
`summary`, `details` (the evidence quoted in the panel) and a `suggestion`.

| Area | Checks |
| --- | --- |
| description | `description-present`, `ambiguity`, `placeholders`, `scope` |
| acceptance criteria | `acceptance-criteria`, `ac-testability`, `ac-edge-cases`, `ac-duplicates` |
| summary | `summary-quality` |
| context | `context-grounding`, `context-coverage` |
| dependencies | `blocked-dependencies` |
| planning | `estimate`, `verification-plan` |

How a few of them work:

- **`ac-testability`** counts criteria with no measurable marker. Markers are numbers with units,
  comparison operators, HTTP status codes, "at most / within / exactly", a list of observable
  verbs (returns, shows, rejects, logs…), Given/When/Then shape, and their Korean equivalents
  (반환한다, 표시된다, 저장된다, 실패한다…). ≥50% unmeasurable blocks; any unmeasurable warns.
- **`ac-edge-cases`** looks for a failure/boundary vocabulary — error, invalid, empty, timeout,
  retry, 429, 403, unauthorized, duplicate, concurrent, rollback, 최대, 최소, 0건, 만료, 권한 없음…
- **`ambiguity`** is a weighted lexicon (fast, user-friendly, appropriately, etc., 기타 등등, 적절히,
  알아서, 추후…). Four hits, or one of the "decision deferred" terms (TODO/TBD/추후), blocks.
- **`context-coverage`** compares nine topics (auth, rate limiting, performance, accessibility,
  i18n, observability, migration, retention, concurrency) raised in linked pages with what the
  issue and its comments actually say. This is the check that only exists because the issue has
  linked context — it is the reason SpecForge reads the graph around the issue instead of the
  description alone.
- **`blocked-dependencies`** fails when an issue linked as *is blocked by* is not in a done
  status category: a perfect spec on top of a moving contract is not ready.

## Scoring

```
score = clamp(100 − 12 × errors − 4 × warnings, 0, 100)
if errors > 0: score = min(score, 89)      # a blocked issue is never "ready"
band  = errors > 0 ? (score ≥ 60 ? needs-work : not-ready)
                   : (score ≥ 85 ? ready : ≥70 nearly-ready : ≥50 needs-work : not-ready)
```

`info` findings (for example a missing out-of-scope line) are shown but never scored.

## What gets written, and how it is kept safe

`applySpec` runs these steps independently and reports each one:

| Step | Operation | Guarantee |
| --- | --- | --- |
| Re-read | `GET issue` | edits made while the panel was open are not overwritten |
| Acceptance criteria | `PUT issue {fields.description}` | only the AC section is replaced; every other node is preserved; a plain-text description is converted, not dropped; the merge is idempotent |
| Label | `PUT issue {fields.labels}` | existing labels kept, `specforge-verified` added once |
| Sub-tasks | `POST issue` × ≤4 | each carries the `specforge-verified` label and the criteria it satisfies; a missing sub-task type becomes a warning, not a failure |
| Comment | `POST comment` | score, findings, the criteria, created sub-tasks, open questions, and a fingerprint of the run |
| Audit | `PUT issue/properties/specforge-verification` | score, fingerprint, applied options, actor, timestamp — the panel shows "last verification" from here |

The section-replacement algorithm lives in `mergeAcceptanceCriteria` (`src/engine/adf.ts`):

1. find the first heading matching the AC title patterns (English, Korean, "Definition of done");
2. find the next heading of the same or higher level — that is the section end;
3. replace only the nodes between them with a single bullet list of criteria;
4. if no section exists, append a heading and the list.

`tests/engine.adf.test.ts` pins the behaviours that matter: unrelated sections and media nodes
survive, the original document is not mutated, and merging twice produces the same document.

## Permissions, privacy, failure

- **`api.asUser()` everywhere.** The app has no privileged path; Jira's permissions decide what
  SpecForge can read or write. A 401/403 becomes a sentence in the panel, not a retry.
- **No egress.** The app calls only Atlassian APIs through the Forge bridge; there is no
  `remotes` entry, no external provider and no model call. All computation runs in the Forge
  function.
- **Input validation at the boundary.** Issue keys and project keys are validated against strict
  patterns before they reach a URL or a JQL string (`assertIssueKey`, `assertProjectKey`), and
  the scan's JQL is built from the validated key only.
- **Concurrency and repeats.** Verification is read-only; applying twice is safe because the
  section merge is idempotent and the label is deduplicated. Each apply appends a new comment
  with a new fingerprint instead of editing history.

## Test inventory (93 tests)

| File | Covers |
| --- | --- |
| `tests/engine.analyze.test.ts` | scoring, bands, every check, Korean criteria, proposals, determinism |
| `tests/engine.adf.test.ts` | ADF flattening, section replacement, idempotency, markdown round-trip |
| `tests/jira.snapshot.test.ts` | link direction, parent fallback, custom fields, Confluence pages, audit property |
| `tests/jira.apply.test.ts` | write payloads, label dedupe, sub-task cap, partial failure, comment content |
| `tests/handlers.test.ts` | resolver contract, Rovo action refusals, scan limits, key validation |
| `tests/manifest.test.ts` | offline manifest validation, including negative cases |
| `tests/ui.viewmodel.test.ts` | panel view model (bands, grouping, apply summary) |

## Known limits

- Lexicon-based checks catch missing and unmeasurable requirements, not wrong ones.
- Proposed criteria are templates keyed on issue type and uncovered topics; they are labelled
  and must be confirmed.
- `rovo:skill` is Preview; the agent also works with actions only.
- A project without a sub-task issue type cannot receive the split — reported as a warning.
