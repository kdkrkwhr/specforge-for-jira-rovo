#!/usr/bin/env node
/**
 * Regenerates examples/sample-verification.md from the demo issue.
 *
 * Usage: npm run sample   (builds dist-test first)
 *
 * The demo issue below mirrors examples/demo-issue.md exactly; keep them in sync.
 */

import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { analyzeIssue } = await import(join(root, 'dist-test/src/engine/analyze.js'));
const { specToMarkdown } = await import(join(root, 'dist-test/src/engine/spec.js'));

const demoIssue = {
  key: 'DEMO-142',
  summary: 'Checkout fails for archived products',
  issueType: 'Story',
  status: 'In Progress',
  statusCategory: 'indeterminate',
  projectKey: 'DEMO',
  labels: [],
  storyPoints: null,
  originalEstimateSeconds: null,
  acceptanceFieldText: '',
  descriptionText: `## Context
Customers who leave a product in their cart while it gets archived cannot finish checkout.
The page shows a generic error and support gets about 10 tickets a week. Agents currently
tell customers to clear their cart, which loses the other items.

## Acceptance criteria
- User can complete checkout
- Error message is shown appropriately

## Notes
- The cart service already exposes an archived flag (DEMO-140, done).
- Design page: Checkout resilience design (Confluence, linked on this issue).`,
  comments: [{ id: 'c1', author: 'Jira Bot', body: 'Linked from the checkout reliability epic.' }],
  links: [
    {
      key: 'DEMO-143',
      summary: 'Cart service: return archived flag in the cart response',
      relationship: 'is blocked by',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      type: 'Story',
    },
  ],
  subtasks: [],
  parent: { key: 'DEMO-100', summary: 'Checkout reliability', descriptionText: 'Reduce checkout failures to under 0.5% of sessions.' },
  documents: [
    {
      title: 'Checkout resilience design',
      url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/123456/Checkout+resilience',
      text: 'The checkout API must return 409 when a cart item is archived. Rate limit: 20 requests per second per customer. Authentication uses the customer token.',
    },
  ],
  attachments: [],
  previousVerification: null,
};

const analysis = analyzeIssue(demoIssue, { now: '2026-12-14T09:00:00.000Z' });
const { report, spec, checks } = analysis;

const lines = [];
lines.push('# SpecForge report — DEMO-142 (sample output)');
lines.push('');
lines.push('Produced by `analyzeIssue()` in `src/engine/analyze.ts` for the demo issue in `demo-issue.md`.');
lines.push('The clock is fixed to 2026-12-14T09:00:00Z so the numbers are reproducible (`npm run sample`).');
lines.push('');
lines.push(
  `**Score ${report.score}/100 · ${report.band} · ${report.verdict}** — ${report.counts.errors} blocking, ${report.counts.warnings} warnings, ${report.counts.infos} notes, ${report.counts.passed} checks passed.`,
);
lines.push('');
lines.push('| Check | Status | Finding |');
lines.push('| --- | --- | --- |');
for (const check of checks) lines.push(`| ${check.id} | ${check.status} | ${check.summary.replace(/\|/g, '\\|')} |`);
lines.push('');
lines.push('## Findings the panel shows first');
lines.push('');
for (const finding of report.findings) {
  const label = finding.severity === 'error' ? 'Blocking' : finding.severity === 'warning' ? 'Warning' : 'Note';
  lines.push(`### ${label} — ${finding.title}`);
  lines.push('');
  lines.push(finding.summary);
  lines.push('');
  for (const evidence of finding.evidence) lines.push(`> ${evidence}`);
  if (finding.evidence.length > 0) lines.push('');
  if (finding.suggestion) {
    lines.push(`**Fix:** ${finding.suggestion}`);
    lines.push('');
  }
}
lines.push('## Proposed spec (what gets written to Jira after approval)');
lines.push('');
lines.push('```');
lines.push(specToMarkdown(spec, demoIssue.key));
lines.push('```');

writeFileSync(join(root, 'examples/sample-verification.md'), `${lines.join('\n')}\n`);
console.log(
  `score ${report.score} (${report.band}, ${report.verdict}) · criteria ${spec.acceptanceCriteria.length} (${spec.acceptanceCriteria.filter((criterion) => criterion.source === 'generated').length} proposed) · sub-tasks ${spec.subtasks.length}`,
);
