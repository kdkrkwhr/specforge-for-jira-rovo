import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { analyzeIssue } from '../src/engine/analyze';
import type { Finding } from '../src/engine/types';
import {
  applySummary,
  bandAppearance,
  bandLabel,
  countProposed,
  defaultApplyOptions,
  groupFindings,
  summaryLine,
  verificationAge,
  type PanelPayload,
} from '../src/ui/viewModel';
import { READY_ISSUE, WEAK_ISSUE } from './fixtures/issues';

const NOW = '2026-12-14T09:00:00.000Z';

function payloadFor(issue = WEAK_ISSUE): PanelPayload {
  const analysis = analyzeIssue(issue, { now: NOW });
  return {
    issueUrl: 'https://example.atlassian.net/browse/DEMO-101',
    report: analysis.report,
    checks: analysis.checks.map((check) => ({
      id: check.id,
      title: check.title,
      status: check.status,
      area: check.area,
      summary: check.summary,
    })),
    spec: analysis.spec,
    context: {
      parent: null,
      links: [],
      documents: [],
      comments: 0,
      attachments: 0,
      subtasks: [],
      labels: [],
      storyPoints: 3,
    },
    issue: { key: 'DEMO-101', summary: issue.summary, issueType: issue.issueType, status: issue.status, projectKey: 'DEMO' },
    previousVerification: null,
  };
}

describe('view model', () => {
  it('labels every readiness band', () => {
    assert.equal(bandLabel('ready'), 'Ready');
    assert.equal(bandLabel('nearly-ready'), 'Nearly ready');
    assert.equal(bandLabel('needs-work'), 'Needs work');
    assert.equal(bandLabel('not-ready'), 'Not ready');
    assert.equal(bandAppearance('ready'), 'success');
    assert.equal(bandAppearance('not-ready'), 'danger');
  });

  it('groups findings by what the reader has to do', () => {
    const findings: Finding[] = [
      { id: 'a', title: 'A', severity: 'error', status: 'fail', summary: '', evidence: [], area: 'description' },
      { id: 'b', title: 'B', severity: 'warning', status: 'warn', summary: '', evidence: [], area: 'description' },
      { id: 'c', title: 'C', severity: 'info', status: 'info', summary: '', evidence: [], area: 'description' },
    ];
    const grouped = groupFindings(findings);
    assert.equal(grouped.blocking.length, 1);
    assert.equal(grouped.warnings.length, 1);
    assert.equal(grouped.notes.length, 1);
  });

  it('summarises the report in one line', () => {
    const payload = payloadFor();
    const line = summaryLine(payload.report);
    assert.match(line, /DEMO-101 scored/);
    assert.match(line, /blocking gap/);
  });

  it('says "nothing blocks" when there are no errors', () => {
    const payload = payloadFor(READY_ISSUE);
    assert.match(summaryLine(payload.report), /Nothing blocks implementation/);
  });

  it('counts proposed criteria', () => {
    assert.ok(countProposed(payloadFor().spec) > 0);
  });

  it('turns on sub-task creation when the missing edge cases block the issue', () => {
    const weak = payloadFor();
    const options = defaultApplyOptions(weak);
    assert.equal(options.updateAcceptanceCriteria, true);
    assert.equal(options.createSubtasks, true);
    assert.equal(options.postComment, true);
  });

  it('describes what was written in plain lines', () => {
    const lines = applySummary({
      issueKey: 'DEMO-101',
      issueUrl: 'https://example.atlassian.net/browse/DEMO-101',
      applied: ['acceptance-criteria:replaced', 'label:added', 'comment:posted'],
      subtasksCreated: [{ key: 'DEMO-201', summary: 'Implement step' }],
      warnings: ['Sub-task "x" was not created: nope'],
      fingerprint: 'deadbeef',
    });
    assert.ok(lines.includes('Acceptance Criteria section replaced.'));
    assert.ok(lines.some((line) => line.includes('DEMO-201')));
    assert.ok(lines.some((line) => line.includes('Verification comment posted.')));
    assert.ok(lines.some((line) => line.includes('not created')));
  });

  it('formats a previous verification date and ignores invalid ones', () => {
    assert.match(verificationAge({ score: 70, band: 'needs-work', verifiedAt: '2026-12-01T10:20:00.000Z' }) ?? '', /2026-12-01 10:20/);
    assert.equal(verificationAge({ score: 70, band: 'needs-work', verifiedAt: 'not a date' }), null);
    assert.equal(verificationAge(null), null);
  });
});
