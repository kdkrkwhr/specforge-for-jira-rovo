# SpecForge for Jira & Rovo

**Turn vague Jira issues into implementation-ready specs — then write the approved spec back into Jira.**

SpecForge reads an issue *and its context* (linked work items, parent epic, comments, linked
Confluence pages), scores how ready it is to be built by someone who was not in the
conversation, and proposes the missing acceptance criteria, edge cases, open questions, test
plan and sub-task split. After a human approves, it rewrites only the acceptance-criteria
section of the issue, creates the sub-tasks, and leaves an auditable comment.

**Live:** [install link](https://developer.atlassian.com/console/install/2133fb8e-5a83-42ed-85a0-85d4a6f1e9c1?signature=AYABeHnibFsALcIdFJlBSeq363IAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBClMAmkR2XTTixmaDNOhQgwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKWp1L1pwUmNJWXE1wIBEIA7deh6jmwG1Bpnw%2FW0FoqN335yhaeojh74uyUfAEw%2BnhBx9oMAW66f7CUVNDNuy0Ojcy%2FQ2Rkqf%2FNEGj4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEOs%2FYNpIBoiH%2BWaOMnUn%2FpAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMXK4%2BN2I%2BybPba10fAgEQgDufvjbo0ooAvm0ubfLEAQ2gV%2FtWjqhfXyTk5T7idDcc555ab0K0fIs777jeEJgQRmRamu6LL0yhJTxewQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAcFzClltWnoX5ZsaYb%2FPiAMAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxtU3lnYDqd%2F0y8X94CARCAO7Df5DeZajecrPIhoaI3wETedIy6HX%2FTgdQZsYivLTvI7D6TWhTtUqprzPZP7Bq4%2Fn1GfQi0kuhLSYXRAgAAAAAMAAAQAAAAAAAAAAAAAAAAAAXH3klhk44VuAkF%2BYp5kof%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJW57SKBUDyFUuqwLQfI7SLz8mHz9x8f4ukpVhseZVII%2FDf2b6%2BuyYsewJnyHvCa%2F%2BzkIvbj7BdIhONffEIS3ECoCM%3D&product=jira) · [demo video](https://youtu.be/m2Kp2cr0Sus) · [demo site](https://specforge-demo.atlassian.net/browse/KAN-4)

Built for **Codegeist 2026** — category *Apps for Software Teams*, bonus track *Best Agents
(Rovo)*.

```
Jira issue + linked context ──▶ 14 deterministic checks ──▶ readiness score + findings
                                                     │
                                            human approves in the panel
                                                     ▼
                    issue description (AC section only) · sub-tasks · label · comment
```

## Why

A coding agent — or a contractor, or the new teammate — cannot ask the author what "handle it
properly" meant. Every vague requirement becomes a decision made silently by whoever
implements it, and that decision is discovered in review. SpecForge makes the decision visible
*before* work starts, and then removes the copy-paste step between "the review" and "the issue".

## What it does

| Surface | What the person gets |
| --- | --- |
| **Issue panel** (`jira:issuePanel`, UI Kit) | Readiness score and band, blocking findings with the quoted evidence, warnings, the proposed spec, the context that was read, and a confirmation modal that lists every change before writing |
| **Rovo agent** (`rovo:agent` + `rovo:skill` + 3 `action` modules) | "Is PROJ-142 ready to build?" answered with the same numbers; "apply it" only after an explicit yes |
| **Project scan** (Rovo action, read-only) | Which open issues in a project would stall someone, grouped by readiness band and the most common gaps |

### The fourteen checks

Every check is deterministic — no model call, no randomness. The same issue always produces the
same score, so a team can argue with the result.

| Check | Blocks when | What it catches |
| --- | --- | --- |
| `description-present` | no description / under 25 words | tickets that are a title and nothing else |
| `acceptance-criteria` | no AC section or field | "we all know what it means" |
| `ac-testability` | half or more of the AC have no observable outcome | "should work correctly" |
| `ac-edge-cases` | no AC covers a failure, boundary or empty case | the missing error path |
| `ac-duplicates` | repeated criteria | two sources of truth |
| `ambiguity` | ≥4 vague terms or a blocking term (TODO/TBD) | "fast", "user-friendly", "적절히" |
| `placeholders` | TODO / TBD / `{{...}}` / `<PLACEHOLDER>` | decisions deferred to the implementer |
| `summary-quality` | summary is "Bug" / "작업" / too short | issues nobody can find |
| `context-grounding` | no links, parent, comments or documents | requirements decided in chat |
| `blocked-dependencies` | linked blocker is not Done | work that cannot start |
| `context-coverage` | a linked document raises a topic the issue ignores | rate limits, auth, a11y, migration… |
| `estimate` | no story points or time estimate | the sprint surprise |
| `verification-plan` | nothing says how it is verified | "works on my machine" |
| `scope` | no out-of-scope line (note only) | "while you are in there" |

Score = `100 − 12 × blocking − 4 × warning`, capped at 89 while anything blocks. Bands:
**ready** (85+), **nearly ready** (70–84), **needs work**, **not ready** — a blocked issue is
never labelled ready.

### It proposes criteria, it does not invent them silently

Criteria that the issue did not contain are marked **(proposed)** in the panel and in the
comment, and the open questions list what a human still has to decide ("What does
'appropriately' mean here?"). See `examples/sample-verification.md` for a real report on the
demo issue: 60/100, 2 blocking findings, 6 criteria (4 proposed), 4 sub-tasks.

## Architecture

```
manifest.yml
├─ jira:issuePanel ─ src/ui/index.tsx (UI Kit, resolver: panel-resolver)
├─ function ×4      panel/resolver + 3 Rovo action handlers
├─ action ×3        specforge-analyze-issue · specforge-apply-spec · specforge-scan-project
├─ rovo:skill       skills/specforge-verification (playbook + tool dependencies)
└─ rovo:agent       SpecForge (prompt, actions, skill)
```

```
src/engine/          pure TypeScript, no Forge imports — the whole product logic is testable
  analyze.ts         14 checks, scoring, bands
  adf.ts             Atlassian Document Format read/write (section replacement, comments)
  lexicon.ts         vague wording, edge-case and context topics, proposed-criteria templates
  spec.ts            spec synthesis: criteria, open questions, test plan, sub-task split
src/jira/            Jira REST v3 through Forge `asUser()` — permissions stay Jira's job
  forgeGateway.ts    the only file that talks to Atlassian
  snapshot.ts        issue + links + parent + comments + Confluence pages + audit property
  apply.ts           the write path (re-read, replace section, sub-tasks, comment, property)
src/handlers/        panel resolver and Rovo actions, both injected with a gateway
src/ui/              UI Kit panel, view-model helpers kept pure for tests
tests/               93 tests: engine, ADF, gateway snapshot, write path, handlers, manifest
tools/               offline manifest validator + sample report renderer
skills/              the Rovo skill (SKILL.md) shipped with the app
```

Design decisions worth knowing:

- **No LLM in the verification path.** Deterministic rules mean no data leaves Atlassian for
  the score, results are reproducible in review, and the app is eligible for the *Runs on
  Atlassian* model. The Rovo agent adds conversation, not judgement.
- **The user's permissions, never the app's.** Every write is `api.asUser()`; if the person
  cannot edit the issue, SpecForge cannot either. Reads are also `asUser()`, with one exception:
  if Forge's per-user consent has not settled on the site (`NEEDS_AUTHENTICATION_ERR`), the read
  is retried as the app so the panel still shows the analysis of an issue the user has open.
  Writes are never retried that way.
- **Writes are surgical.** The description is re-read immediately before writing, only the
  acceptance-criteria section is replaced, and a plain-text description is converted rather
  than dropped. Everything else is preserved node for node (see `tests/engine.adf.test.ts`).
- **Partial success is reported.** A project without a sub-task type still gets its AC and its
  comment; the failure becomes a warning in the panel and in the Rovo answer.
- **An audit trail on the issue itself.** Score, fingerprint, applied options and timestamp are
  stored in the issue property `specforge-verification`, and the comment carries the same
  fingerprint.

## Run it locally

```bash
npm install
npm run check        # manifest validation + typecheck + 93 tests
```

- `npm run validate` — offline manifest validation (module keys, handler exports, resources,
  Rovo metadata, SKILL.md frontmatter rules)
- `npm run typecheck` — `tsc --noEmit` over the whole app, UI Kit components included
- `npm test` — compiles with `tsc -p tsconfig.test.json` and runs `node --test`
- `npm run sample` — regenerates `examples/sample-verification.md` from the demo issue

Deploying needs an Atlassian developer account; see **[docs/FORGE_SETUP.md](docs/FORGE_SETUP.md)**
for the exact `forge login → forge register → forge deploy → forge install` sequence and the
install link for judges.

## Repository layout

| Path | Purpose |
| --- | --- |
| `manifest.yml` | Forge manifest (panel, 4 functions, 3 actions, skill, agent, scopes) |
| `src/` | app code (see architecture above) |
| `skills/specforge-verification/SKILL.md` | the Rovo skill shipped to the agent |
| `resources/agent/prompt.md` | the Rovo agent prompt |
| `examples/demo-issue.md` | demo issue + linked items to reproduce the screenshots |
| `examples/sample-verification.md` | generated report for that issue |
| `docs/DEVPOST_SUBMISSION.md` | Devpost write-up |
| `docs/DEMO_VIDEO_SCRIPT.md` | under-5-minute demo script (screen + narration) |
| `docs/ARCHITECTURE.md` | deeper design notes and the check catalogue |

## Limits, stated honestly

- The checks are lexicons and structural rules, not semantic understanding. They catch the
  gaps that reviews keep missing; they cannot tell you the requirement is *wrong*.
- Generated criteria are proposals derived from the issue type and the uncovered topics; a
  human confirms them. That is why they are labelled and why the open questions exist.
- `rovo:skill` is in Preview at Atlassian; the app also works with the agent's actions alone.
- The app is not published to the Marketplace in this repository state.

## License

MIT — see `LICENSE`.
