# Deploying SpecForge (and giving judges an install link)

The app in this repository is complete and verified offline, but it has **not** been deployed:
that needs an Atlassian developer account. This is the exact sequence.

## 0. Prerequisites

| Requirement | Why |
| --- | --- |
| Node.js **22 or newer** | `@forge/cli` 16 requires it (`node --version`) |
| An Atlassian developer account | to register the app and deploy it |
| A Jira Cloud site where you are an admin | to install the app |
| Rovo enabled on that site (optional) | only for the agent; the panel works without it |

## 1. Install the CLI and log in

```bash
npm install -g @forge/cli@latest
forge --version          # expect 16.x

forge login              # opens the browser; or set FORGE_EMAIL + FORGE_API_TOKEN
```

If you are on a headless machine, create an API token at
<https://id.atlassian.com/manage-profile/security/api-tokens> and export it:

```bash
export FORGE_EMAIL="you@example.com"
export FORGE_API_TOKEN="<token>"
```

Optionally turn off usage analytics so non-interactive commands do not prompt:

```bash
forge settings set usage-analytics false
```

## 2. Register the app (writes the real `app.id`)

The manifest ships with a placeholder id. Register the local app once:

```bash
cd projects/codegeist-2026
forge register
```

`forge register` creates the app in your account and replaces
`app.id: ari:cloud:ecosystem::app/0000…` in `manifest.yml` with the real ARI. Commit that change.

## 3. Lint and deploy

```bash
forge lint               # validates the manifest against Atlassian (needs the login above)
forge deploy             # bundles TypeScript + UI Kit and deploys to the development environment
```

`forge lint` is the only check that needs a login. Everything else runs offline:

```bash
npm run check            # manifest validator + typecheck + 93 tests
```

## 4. Install on your site

```bash
forge install --site your-site.atlassian.net --product Jira
```

After a redeploy, upgrade the installed app:

```bash
forge install --upgrade --site your-site.atlassian.net --product Jira
```

On install you will see the consent screen for these scopes:

| Scope | Used for |
| --- | --- |
| `read:jira-work` | read the issue, its links, comments, sub-tasks, fields |
| `write:jira-work` | rewrite the acceptance-criteria section, create sub-tasks, comment, store the audit property |
| `read:confluence-content.all` | read a linked Confluence page to compare it with the issue |

## 5. Try it

1. Create a Story in a Jira project and paste the description from `examples/demo-issue.md`.
2. Link it as *is blocked by* another issue and leave that one In Progress.
3. Open the issue → the **SpecForge** button appears above the Activity panel (the panel is
   visible to users who can edit the issue) → press it.
4. The panel shows the score, the blocking findings, the proposed spec and the context used.
5. Press **Review and apply**, read the modal, confirm. The acceptance criteria are rewritten
   in place, sub-tasks are created, and a comment records the score and fingerprint.

## 6. Give judges an install link

The Devpost rules require an installation link for judges. Forge's sharing flow creates one:

1. Open the app in the [Atlassian Developer Console](https://developer.atlassian.com/console/myapps/)
   → your SpecForge app.
2. **Distribution** → **Start sharing** (or *Manage distribution*).
3. Choose **Share with the public** / **Create install link**, accept the terms, and copy the
   generated `https://developer.atlassian.com/console/install/<app-id>?signature=…` URL.
4. Put that URL in the Devpost *installation instructions* field and in
   `docs/DEVPOST_SUBMISSION.md`.

Reference: <https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app>

Judges then open the link, pick their site, and approve the same three scopes — no CLI needed.

## 7. Rovo agent notes

The manifest declares `rovo:agent`, `rovo:skill`, three `action` modules and `app.rovo`
metadata.

- The agent appears in the Rovo chat side panel (Jira/Confluence) and can be added to
  Automation rules.
- `rovo:skill` is in **Preview** at Atlassian. From **2027-01-05** apps that declare a
  `rovo:skill` must also declare `app.rovo` — this manifest already does (tag `spec4j`).
- If Rovo is not enabled on the site, the panel and the actions still work; only the chat entry
  point is missing.
- Atlassian safety-screens agents at deploy time; the prompt in `resources/agent/prompt.md`
  keeps the agent inside analysis + confirmed writes.

## 8. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `Error: Not logged in` on `forge lint` | run `forge login`, or export `FORGE_EMAIL`/`FORGE_API_TOKEN` |
| `Missing required inputs for non-interactive mode: usage-analytics` | `forge settings set usage-analytics false` |
| Panel does not appear | you need *Edit issues* permission on the issue; the panel button is shown to editors |
| `Jira refused the request (403)` inside the panel | the user cannot view/edit that issue — SpecForge runs as the user |
| Sub-tasks not created (`no sub-task issue type`) | the project's issue type scheme has no sub-task type; the app reports it as a warning and still applies the rest |
| Rovo agent missing | Rovo is not enabled for the site, or the agent was not enabled after deploy |
| `forge deploy` fails on `ts-loader` types | `tsconfig.json` already sets `skipLibCheck` and includes only `src`; check that your local TypeScript is 5.x |

## 9. What is already verified without a site

| Check | Command | Result |
| --- | --- | --- |
| Manifest shape, module keys, handler exports, resources, Rovo metadata, SKILL.md rules | `npm run validate` | pass (1 expected warning: placeholder app id) |
| Whole app typecheck, UI Kit components included | `npm run typecheck` | pass |
| Engine, ADF, gateway snapshot, write path, handlers, manifest | `npm test` | 93/93 pass |
