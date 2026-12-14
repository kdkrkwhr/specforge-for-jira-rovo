---
name: specforge-verification
description: Verify Jira requirements for implementation readiness, then write the approved spec back into Jira. Use when a user asks whether an issue is ready to build, what is missing from its acceptance criteria, how to split it into sub-tasks, or which issues in a project are too vague for an autonomous agent or a new teammate.
allowed-tools: specforge-analyze-issue specforge-apply-spec specforge-scan-project
---

# SpecForge verification playbook

Use this skill when a user asks about the quality of Jira requirements rather than about the
state of the work itself. The three tools form one pipeline: **scan → analyze → apply**.

## 1. Pick the entry point

| The user asked | Tool |
| --- | --- |
| "Is PROJ-123 ready?", "what is missing here?" | `specforge-analyze-issue` |
| "Which issues in this sprint/project are too vague?" | `specforge-scan-project` |
| "Write the spec into the issue", after seeing the proposal | `specforge-apply-spec` |

Never analyse more than the issue or project the user named. If the issue key is missing,
ask for it instead of scanning.

## 2. Reading `specforge-analyze-issue` output

The action returns JSON with:

- `report.score` – 0–100 readiness score.
- `report.band` – `ready` (85+), `nearly-ready` (70–84), `needs-work` (50–69), `not-ready` (<50).
- `report.findings[]` – each with `id`, `severity` (`error`, `warning`, `info`), `title`,
  `summary`, `evidence[]` and `suggestion`.
- `spec.acceptanceCriteria[]` – the verified, rewritten criteria, including generated edge cases.
- `spec.subtasks[]` – the implementation steps that would become sub-tasks.
- `context` – what was read: linked issues, parent, comments, linked documents.
- `hasErrors` – true when at least one finding is an error.

Report in this order: score and band, errors that block implementation, then the one or two
warnings that matter for this issue. Quote at most three pieces of evidence in total.

An `error` finding means a developer would have to invent a requirement. A `warning` means a
requirement is weak but usable. Do not present warnings as blockers.

## 3. Turning findings into acceptance criteria

When the user wants the fix, propose criteria in Given/When/Then form:

```
Given a project with an archived workflow
When the user opens the issue
Then the panel shows "Archived" and the build action is disabled
```

Generated criteria (`source: "generated"`) are proposals, not facts. Say so in one sentence:
"These four edge cases are generated from the issue type; keep only the ones that are true."

## 4. Writing with `specforge-apply-spec`

`specforge-apply-spec` edits a real Jira issue. Follow this sequence exactly:

1. Show the exact acceptance criteria list that will replace the current section, the sub-task
   titles that will be created, and the label that will be added.
2. Ask a direct question: "Apply this to PROJ-123?"
3. Wait for an explicit yes.
4. Call the action with `issueKey`, `confirm: true`, and only the options the user agreed to
   (`updateAcceptanceCriteria`, `createSubtasks`). Both default to false, so pass them
   explicitly.
5. Report what was written and what failed. The action returns `applied[]`, `subtasksCreated[]`,
   `warnings[]` and `issueUrl`. Partial success is normal: some projects have no sub-task
   issue type, or the user may lack the Edit issues permission.

Never call the action with `confirm: true` in the same turn as the analysis when the user has
not seen the proposal. Never apply to an issue the user did not name.

## 5. Scanning a project

`specforge-scan-project` is read-only and capped at 25 issues. Summarise:

- how many issues are `not-ready` / `needs-work` (these are the ones that stall work),
- the two most common check ids across those issues,
- one example issue key per pattern.

Do not list every issue. Offer a next step: analyse one issue in full, or apply the spec to the
two worst ones after the user picks them.

## Failure handling

| Result | What to say |
| --- | --- |
| `403` from Jira | "You don't have permission to edit PROJ-123, so I can only show the analysis." |
| `404` for an issue key | Confirm the key; do not retry with a guess. |
| `subtasksCreated` empty with a warning | The project has no sub-task issue type; offer the acceptance criteria only. |
| Confluence page unreadable | Continue with Jira context only and note that the linked page was skipped. |

## Quality bar

A good answer lets a developer start work without asking a question. If your answer still
leaves a decision to the reader, say which decision it is.
