# Privacy policy — SpecForge for Jira & Rovo

Last updated: 2026-12-14

SpecForge is a Forge app that runs on Atlassian's infrastructure (Runs on Atlassian) inside the
customer's own Jira and Confluence site.

## What the app reads

- The Jira issue the user opens in the panel, and the context needed to verify it: the issue's
  fields, description, comments, sub-tasks, parent, linked work items and remote links.
- The text of Confluence pages linked to that issue, when the user can already read those pages.

All reads are made **as the user** (`api.asUser()`), so the app can only see what the signed-in
user is already allowed to see.

## What the app stores

- Nothing outside Atlassian. The app has no external server, no database and no egress.
- The verification result (score, findings, criteria, timestamp, fingerprint) is written to the
  issue's own property `specforge-verification`, inside the customer's Jira site. It holds no
  personal data — no names, no email addresses, no account IDs.
- When the user confirms a write, the app updates the issue description's acceptance-criteria
  section, creates sub-tasks, adds a label and posts a comment — all inside the customer's Jira,
  under the user's own permissions.

## What the app does not do

- It does not send issue content to any third-party model or service. Every check is a
  deterministic local rule; there is no model call.
- It does not collect analytics, telemetry or usage data.
- It does not store personal data beyond the 24-hour caching rule: the only cache is the
  in-memory gateway cache of field IDs and project issue types, which lives for the lifetime of a
  warm Forge execution environment and holds no personal data.

## Contact

Questions about this policy: kdkdongki1997@gmail.com
